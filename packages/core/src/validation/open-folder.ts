// Validation on open (spec §4, decision 0036): every time a data folder opens, check the manifest,
// take the lock (clearing a stale one), bring the version up to date, recreate missing folders,
// check every data file and quarantine those that fail, and build the index from the rest.
import { type Backups, createBackups } from '../backup/backups';
import { DEFAULT_RETENTION, type RetentionPolicy } from '../backup/retention';
import { type DataIndex, INDEXED_KINDS } from '../data-index/data-index';
import { loadIndex } from '../data-index/load';
import { type History, type HistoryOptions, createHistory } from '../history/history';
import { type MigrationResult, migrateFolder } from '../migration/migrate';
import { MIGRATIONS, type Migration } from '../migration/migration';
import {
  type LockResult,
  type NewerSchemaReason,
  acquireLock,
  readOnlyFolder,
} from '../platform/lock';
import { type DataFolder, FileError, type Platform, compareCodeUnits } from '../platform/platform';
import { LAYOUT_DIRS, ensureLayout } from '../repository/layout';
import { readManifestHead } from '../repository/manifest-head';
import { matchPath } from '../repository/paths';
import {
  type Repository,
  RepositoryError,
  type SchemaIssue,
  createRepository,
} from '../repository/repository';
import { DATA_FILES, type DataFileKindName } from '../schema/files';
import { type Manifest, SCHEMA_VERSION } from '../schema/manifest';
import { type QuarantineResult, quarantineFiles } from './quarantine';

export interface OpenOptions {
  history?: HistoryOptions;
  retention?: RetentionPolicy;
  /** Default: the migrations the app ships (tests pass the sample). */
  migrations?: readonly Migration[];
  /** Default: `SCHEMA_VERSION`. */
  target?: number;
}

/** A file that failed step 4: not UTF-8, not valid YAML or JSON, or the wrong shape. */
export interface FileIssue {
  kind: 'invalid-file';
  path: string;
  code: 'parse' | 'schema';
  /** 1-based line of a parse error, or of the bad entry in a JSON Lines file. */
  line?: number;
  issues: SchemaIssue[];
  /**
   * Where the file now is. Null when it stayed in place: the folder is read-only, it isn't a data
   * file (a posting text that isn't UTF-8, which the spec's quarantine doesn't cover), or the move
   * failed (another program holds the file open).
   */
  quarantinedTo: string | null;
}

type ReadOnlyLock = Extract<LockResult, { mode: 'read-only' }>;

export interface OpenedFolder {
  outcome: 'opened';
  /** Write through `lock.folder`; a cleared stale lock is in `lock.cleared` (step 7), for the log. */
  lock: LockResult;
  manifest: Manifest;
  repository: Repository;
  index: DataIndex;
  migration: Extract<MigrationResult, { outcome: 'current' | 'migrated' }>;
  /** Layout folders that were missing and were created (step 3). */
  createdDirs: string[];
  /** Layout folders that are missing and weren't created, because the folder is read-only. */
  missingDirs: string[];
  /** Sorted by path. */
  issues: FileIssue[];
  quarantine: QuarantineResult | null;
  /** For the caller to `open()` once the folder is shown, and for the daily backup. */
  history: History;
  backups: Backups;
}

export type OpenResult =
  /** Neither a manifest nor the layout: offer to pick another folder. */
  | { outcome: 'not-a-data-folder' }
  /** No manifest, but `profile/` or `jobs/` is there: offer to recreate it. Nothing was written. */
  | { outcome: 'manifest-missing' }
  /** A manifest that can't be read or doesn't fit: offer to recreate it. The lock is released. */
  | { outcome: 'manifest-invalid'; error: RepositoryError }
  /** The format is newer than this app's: read-only, "update the app". No lock was taken. */
  | { outcome: 'newer'; reason: NewerSchemaReason; folder: DataFolder }
  /**
   * The folder needs a migration, but another process holds the lock: nothing can be read with
   * today's schemas until it is migrated. `lock.takeOver()` and open again.
   */
  | { outcome: 'locked-needs-migration'; lock: ReadOnlyLock; found: number; supported: number }
  | OpenedFolder;

const MANIFEST_PATH = DATA_FILES.manifest.path;
const KINDS = Object.keys(DATA_FILES) as DataFileKindName[];
/** Checked in step 4 but not indexed: read by the cost log and the watchlist check. */
const NOT_INDEXED = KINDS.filter(
  (kind) => kind !== 'manifest' && !(INDEXED_KINDS as readonly string[]).includes(kind),
) as Exclude<DataFileKindName, 'manifest' | (typeof INDEXED_KINDS)[number]>[];

/**
 * Open the data folder at `root`, an absolute path, and run the checks of spec §4 in order. The
 * lock is taken after the manifest check, so a folder that isn't ours never gets a `.lock`, and
 * before anything is written. With an `opened` result the caller holds the lock (or a read-only
 * one) and releases it on close; on every other result and on a thrown error it is released.
 */
export async function openDataFolder(
  platform: Platform,
  root: string,
  {
    history: historyOptions,
    retention = DEFAULT_RETENTION,
    migrations = MIGRATIONS,
    target = SCHEMA_VERSION,
  }: OpenOptions = {},
): Promise<OpenResult> {
  const folder = platform.folder(root);
  if ((await folder.kindOf('')) !== 'directory') return { outcome: 'not-a-data-folder' };

  // Step 1: the manifest, read loosely, since an older one may not fit today's schema.
  let version: number;
  try {
    version = (await readManifestHead(folder)).schemaVersion;
  } catch (error) {
    const failure = asManifestError(error);
    if (!(await hasLayout(folder))) return { outcome: 'not-a-data-folder' };
    return failure.code === 'not-found'
      ? { outcome: 'manifest-missing' }
      : { outcome: 'manifest-invalid', error: failure };
  }
  // Step 2, the newer case: nothing to write, so no lock.
  if (version > target) {
    return {
      outcome: 'newer',
      reason: { kind: 'newer-schema', found: version, supported: target },
      folder: readOnlyFolder(folder),
    };
  }
  if (version === target) {
    const failure = await manifestFailure(createRepository(folder));
    if (failure) return { outcome: 'manifest-invalid', error: failure };
  }

  // Step 7 moved up: the lock clears a stale one, and must be held before anything is written.
  const lock = await acquireLock(platform, folder);
  if (lock.mode === 'read-only' && version < target) {
    return { outcome: 'locked-needs-migration', lock, found: version, supported: target };
  }
  try {
    return await validate(platform, lock, version, {
      historyOptions,
      retention,
      migrations,
      target,
    });
  } catch (error) {
    await release(lock);
    throw error;
  }
}

async function validate(
  platform: Platform,
  lock: LockResult,
  version: number,
  options: {
    historyOptions: HistoryOptions | undefined;
    retention: RetentionPolicy;
    migrations: readonly Migration[];
    target: number;
  },
): Promise<OpenResult> {
  const { folder } = lock;
  const repository = createRepository(folder);
  const history = createHistory(platform, folder, options.historyOptions);
  const backups = createBackups(platform, folder, options.retention);

  // Step 2: migrate an older folder (backup first). A read-only lock never gets here with one.
  let migration: OpenedFolder['migration'] = { outcome: 'current', version };
  const unreadableAt = new Map<string, number>();
  if (version < options.target) {
    const migrated = await migrateFolder(folder, {
      history,
      backups,
      migrations: options.migrations,
      target: options.target,
    });
    // The version was checked above, under the same lock.
    if (migrated.outcome === 'newer') throw new Error('The folder became newer while locked');
    migration = migrated;
    if (migrated.outcome === 'migrated') {
      migrated.steps.forEach((step, i) => {
        const before = i === 0 ? migrated.from : (migrated.steps[i - 1]?.to ?? migrated.from);
        for (const path of step.unreadable)
          if (!unreadableAt.has(path)) unreadableAt.set(path, before);
      });
    }
    const failure = await manifestFailure(repository);
    if (failure) {
      await release(lock);
      return { outcome: 'manifest-invalid', error: failure };
    }
  }
  const manifest = await repository.read('manifest', {});

  // Step 3: structure.
  const writable = lock.mode === 'write';
  const createdDirs = writable ? await ensureLayout(folder) : [];
  const missingDirs = writable ? [] : await missingLayoutDirs(folder);

  // Steps 4 and 6: one read of every file builds the index from those that pass; the rest are
  // quarantined. Step 5 (references) is M1.9b.
  const [{ index, skipped }, notIndexed] = await Promise.all([
    loadIndex(repository),
    checkNotIndexed(repository),
  ]);
  // A file removed between listing and reading is simply gone, not broken.
  const failed = [...skipped, ...notIndexed]
    .filter((error) => error.code !== 'not-found')
    .sort((a, b) => compareCodeUnits(a.path, b.path));
  const toQuarantine = writable ? failed.filter((error) => isDataFile(error.path)) : [];
  const quarantine = await quarantineFiles(
    platform,
    folder,
    toQuarantine.map((error) => ({
      error,
      schemaVersion: unreadableAt.get(error.path) ?? manifest.schemaVersion,
    })),
  );
  const movedTo = new Map(quarantine?.moved.map((path) => [path, `${quarantine.dir}/${path}`]));
  const issues = failed.map((error): FileIssue => ({
    kind: 'invalid-file',
    path: error.path,
    code: error.code === 'schema' ? 'schema' : 'parse',
    ...(error.line !== undefined && { line: error.line }),
    issues: error.issues,
    quarantinedTo: movedTo.get(error.path) ?? null,
  }));

  return {
    outcome: 'opened',
    lock,
    manifest,
    repository,
    index,
    migration,
    createdDirs,
    missingDirs,
    issues,
    quarantine,
    history,
    backups,
  };
}

/** A manifest read failure as a RepositoryError; a folder in its place counts as unreadable. */
function asManifestError(error: unknown): RepositoryError {
  if (error instanceof RepositoryError) return error;
  if (error instanceof FileError && error.code === 'not-a-file') {
    return new RepositoryError('parse', MANIFEST_PATH);
  }
  throw error;
}

/** Why the manifest doesn't fit today's schema, or null if it does. */
async function manifestFailure(repository: Repository): Promise<RepositoryError | null> {
  try {
    await repository.read('manifest', {});
    return null;
  } catch (error) {
    return asManifestError(error);
  }
}

/** Spec §4 step 1: a folder with `profile/` or `jobs/` is recognisably a data folder. */
async function hasLayout(folder: DataFolder): Promise<boolean> {
  const kinds = await Promise.all(['profile', 'jobs'].map((dir) => folder.kindOf(dir)));
  return kinds.includes('directory');
}

async function missingLayoutDirs(folder: DataFolder): Promise<string[]> {
  const kinds = await Promise.all(LAYOUT_DIRS.map((dir) => folder.kindOf(dir)));
  return LAYOUT_DIRS.filter((_, i) => kinds[i] !== 'directory');
}

/** The data files of the kinds the index doesn't read, checked the same way. */
async function checkNotIndexed(repository: Repository): Promise<RepositoryError[]> {
  const failed: RepositoryError[] = [];
  await Promise.all(
    NOT_INDEXED.map(async (kind) => {
      for (const key of await repository.list(kind)) {
        try {
          await repository.read(kind, key);
        } catch (error) {
          if (!(error instanceof RepositoryError)) throw error;
          failed.push(error);
        }
      }
    }),
  );
  return failed;
}

/** A path one of the data-file kinds names: YAML, JSON or JSON Lines, never a posting text. */
const isDataFile = (path: string): boolean => KINDS.some((kind) => matchPath(kind, path) !== null);

async function release(lock: LockResult): Promise<void> {
  if (lock.mode === 'write') await lock.release().catch(() => undefined);
}
