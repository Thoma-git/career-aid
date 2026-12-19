// Validation on open (spec §4, decision 0036): every time a data folder opens, check the manifest,
// take the lock (clearing a stale one), bring the version up to date, recreate missing folders,
// check every data file and quarantine those that fail, build the index from the rest, and find
// the references that point nowhere and the conflict copies sync clients left.
import { type Backups, createBackups } from '../backup/backups';
import { DEFAULT_RETENTION, type RetentionPolicy } from '../backup/retention';
import { type DataIndex, NOT_INDEXED_KINDS } from '../data-index/data-index';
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
import { type DataFolder, type Platform, compareCodeUnits } from '../platform/platform';
import { ensureLayout, hasLayout, missingLayout } from '../repository/layout';
import { checkManifest, readManifestHead } from '../repository/manifest-head';
import { dataKindOf } from '../repository/paths';
import { type Repository, RepositoryError, createRepository } from '../repository/repository';
import { type Manifest, SCHEMA_VERSION } from '../schema/manifest';
import {
  type Failure,
  type QuarantineResult,
  describeFailure,
  quarantineFiles,
} from './quarantine';
import { type ConflictCopy, findConflictCopies } from './conflict-copies';
import { type ReferenceIssue, checkReferences } from './references';

export interface OpenOptions {
  history?: HistoryOptions;
  retention?: RetentionPolicy;
  /** Default: the migrations the app ships (tests pass the sample). */
  migrations?: readonly Migration[];
  /** Default: `SCHEMA_VERSION`. */
  target?: number;
  /**
   * A write lock the caller already holds on this folder: just created, or taken over (decision
   * 0041). It is used instead of taking one, and released like one on any outcome but `opened`.
   */
  lock?: Extract<LockResult, { mode: 'write' }>;
}

/** A file that failed step 4: not UTF-8, not valid YAML or JSON, or the wrong shape. */
export interface FileIssue extends Failure {
  kind: 'invalid-file';
  path: string;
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
  /** Step 5: dangling references with a suggested fix each, sorted by path (decision 0037). */
  references: ReferenceIssue[];
  /** Sync clients' conflict copies, sorted by path and left in place (decision 0039). */
  conflicts: ConflictCopy[];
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
  /** The format is newer than this app's: read-only, "update the app". The lock is released. */
  | { outcome: 'newer'; reason: NewerSchemaReason; folder: DataFolder }
  /**
   * The folder needs a migration, but another process holds the lock: nothing can be read with
   * today's schemas until it is migrated. `lock.takeOver()` and open again.
   */
  | { outcome: 'locked-needs-migration'; lock: ReadOnlyLock; found: number; supported: number }
  | OpenedFolder;

type Settings = Required<Omit<OpenOptions, 'history' | 'lock'>> & Pick<OpenOptions, 'history'>;

/**
 * Open the data folder at `root`, an absolute path, and run the checks of spec §4 in order. The
 * lock is taken after the manifest check, so a folder that isn't ours never gets a `.lock`, and
 * before anything is written. With an `opened` result the caller holds the lock (or a read-only
 * one) and releases it on close; on every other result and on a thrown error it is released.
 */
export async function openDataFolder(
  platform: Platform,
  root: string,
  { lock: given, ...options }: OpenOptions = {},
): Promise<OpenResult> {
  const settings: Settings = {
    retention: DEFAULT_RETENTION,
    migrations: MIGRATIONS,
    target: SCHEMA_VERSION,
    ...options,
  };
  if (!given) return openUnlocked(platform, root, settings);
  try {
    const result = await openUnlocked(platform, root, settings, given);
    if (result.outcome !== 'opened') await release(given);
    return result;
  } catch (error) {
    await release(given);
    throw error;
  }
}

async function openUnlocked(
  platform: Platform,
  root: string,
  settings: Settings,
  given?: Extract<LockResult, { mode: 'write' }>,
): Promise<OpenResult> {
  const folder = given?.folder ?? platform.folder(root);
  if ((await folder.kindOf('')) !== 'directory') return { outcome: 'not-a-data-folder' };

  // Step 1: the manifest, read loosely, since an older one may not fit today's schema.
  let version: number;
  try {
    version = (await readManifestHead(folder)).schemaVersion;
  } catch (error) {
    if (!(error instanceof RepositoryError)) throw error;
    if (!(await hasLayout(folder))) return { outcome: 'not-a-data-folder' };
    return error.code === 'not-found'
      ? { outcome: 'manifest-missing' }
      : { outcome: 'manifest-invalid', error };
  }
  // Step 2, the newer case: nothing to write, so no lock.
  if (version > settings.target) return newer(folder, version, settings.target);

  // Step 7 moved up: the lock clears a stale one, and must be held before anything is written.
  const lock = given ?? (await acquireLock(platform, folder));
  if (lock.mode === 'read-only' && version < settings.target) {
    return { outcome: 'locked-needs-migration', lock, found: version, supported: settings.target };
  }
  try {
    const result = await validate(platform, lock, version, settings);
    if (result.outcome !== 'opened') await release(lock);
    return result;
  } catch (error) {
    await release(lock);
    throw error;
  }
}

async function validate(
  platform: Platform,
  lock: LockResult,
  version: number,
  settings: Settings,
): Promise<OpenResult> {
  const { folder } = lock;
  const repository = createRepository(folder);
  const history = createHistory(platform, folder, settings.history);
  const backups = createBackups(platform, folder, settings.retention);

  // Step 2: migrate an older folder (backup first). A read-only lock never gets here with one.
  let migration: OpenedFolder['migration'] = { outcome: 'current', version };
  const unreadableAt = new Map<string, number>();
  if (version < settings.target) {
    const migrated = await migrateFolder(folder, {
      history,
      backups,
      migrations: settings.migrations,
      target: settings.target,
    });
    // Edited between the check and the lock: treat it as found now.
    if (migrated.outcome === 'newer') {
      return newer(folder, migrated.reason.found, migrated.reason.supported);
    }
    migration = migrated;
    if (migrated.outcome === 'migrated') {
      let before = migrated.from;
      for (const step of migrated.steps) {
        for (const path of step.unreadable)
          if (!unreadableAt.has(path)) unreadableAt.set(path, before);
        before = step.to;
      }
    }
  }
  // Checked in full under the lock, after any migration.
  const manifest = await checkManifest(repository);
  if (manifest instanceof RepositoryError) return { outcome: 'manifest-invalid', error: manifest };

  // Step 3: structure.
  const writable = lock.mode === 'write';
  const createdDirs = writable ? await ensureLayout(folder) : [];
  const missingDirs = writable ? [] : await missingLayout(folder);

  // Steps 4 and 6: one read of every file builds the index from those that pass; the rest are
  // quarantined.
  const [{ index, skipped }, notIndexed] = await Promise.all([
    loadIndex(repository),
    checkNotIndexed(repository),
  ]);
  const failed = [...skipped, ...notIndexed].sort((a, b) => compareCodeUnits(a.path, b.path));
  // Step 5 needs the parsed values, so it runs on the index (decision 0036); it reads only
  // snapshot files, which the quarantine never moves, so the two run side by side.
  const [quarantine, references, conflicts] = await Promise.all([
    writable
      ? quarantineFiles(
          platform,
          folder,
          failed
            .filter((error) => isDataFile(error.path))
            .map((error) => ({
              error,
              schemaVersion: unreadableAt.get(error.path) ?? manifest.schemaVersion,
            })),
        )
      : null,
    checkReferences(index, folder),
    // Conflict copies have no data-file path, so the quarantine never moves them.
    findConflictCopies(folder),
  ]);
  const moved = new Set(quarantine?.moved);
  const issues = failed.map((error): FileIssue => ({
    kind: 'invalid-file',
    path: error.path,
    ...describeFailure(error),
    quarantinedTo: quarantine && moved.has(error.path) ? `${quarantine.dir}/${error.path}` : null,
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
    references,
    conflicts,
    quarantine,
    history,
    backups,
  };
}

function newer(folder: DataFolder, found: number, supported: number): OpenResult {
  return {
    outcome: 'newer',
    reason: { kind: 'newer-schema', found, supported },
    folder: readOnlyFolder(folder),
  };
}

/** The data files of the kinds the index doesn't read, checked the same way. */
async function checkNotIndexed(repository: Repository): Promise<RepositoryError[]> {
  const perKind = await Promise.all(
    NOT_INDEXED_KINDS.map(async (kind) => {
      const keys = await repository.list(kind);
      const errors = await Promise.all(
        keys.map((key) =>
          repository.read(kind, key).then(
            () => null,
            (error: unknown) => {
              if (!(error instanceof RepositoryError)) throw error;
              // A file removed between listing and reading is gone, not broken.
              return error.code === 'not-found' ? null : error;
            },
          ),
        ),
      );
      return errors.filter((error) => error !== null);
    }),
  );
  return perKind.flat();
}

/** A path one of the data-file kinds names: YAML, JSON or JSON Lines, never a posting text. */
const isDataFile = (path: string): boolean => dataKindOf(path) !== null;

async function release(lock: LockResult): Promise<void> {
  if (lock.mode === 'write') await lock.release().catch(() => undefined);
}
