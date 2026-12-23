// Bring an older data folder up to this app's format (spec §4 "Validation on open" step 2,
// decision 0034): back up first, then run the migrations in order, raising `schemaVersion` after
// each one. A newer folder is left alone and opens read-only.
import type { Backups } from '../backup/backups';
import type { History } from '../history/history';
import type { GitCommit } from '../platform/git';
import type { NewerSchemaReason } from '../platform/lock';
import type { DataFolder } from '../platform/platform';
import { readManifestHead } from '../repository/manifest-head';
import { dataKindOf, pathFor } from '../repository/paths';
import { RepositoryError, createRepository, readText } from '../repository/repository';
import { DATA_FILES, formatOf } from '../schema/files';
import { SCHEMA_VERSION } from '../schema/manifest';
import { isRecord, jsonText } from '../json';
import { parseYaml, updateYaml } from '../yaml';
import {
  MIGRATIONS,
  type MigratedKind,
  type Migration,
  MigrationError,
  type Transform,
  migrationsFor,
} from './migration';

export interface MigrateOptions {
  history: History;
  backups: Backups;
  /** Default: the migrations the app ships. */
  migrations?: readonly Migration[];
  /** Default: `SCHEMA_VERSION`. */
  target?: number;
}

/** The backup made before the first migration. */
export type MigrationBackup = { kind: 'commit'; commit: GitCommit } | { kind: 'zip'; name: string };

export interface StepResult {
  /** The version this step produced. */
  to: number;
  /** Files the step rewrote, sorted; the manifest last. */
  changed: string[];
  /**
   * Files that didn't parse and were left as they are, for validation on open to quarantine with
   * the version they are at. A JSON Lines file is listed when some of its lines didn't parse; the
   * others were migrated, so it can be in `changed` too.
   */
  unreadable: string[];
}

export type MigrationResult =
  | { outcome: 'current'; version: number }
  /** Nothing was written. Open the folder with `readOnlyFolder` and show the reason. */
  | { outcome: 'newer'; reason: NewerSchemaReason }
  | {
      outcome: 'migrated';
      from: number;
      to: number;
      backup: MigrationBackup;
      steps: StepResult[];
      /** With history on, the commit of the migrated files. */
      after: GitCommit | null;
      /**
       * Why that commit failed (git's own error, such as a stale `index.lock`); log its class only.
       * The data is migrated; the next commit takes the changes.
       */
      commitError?: unknown;
    };

/**
 * Check the folder's version and migrate it if it is older. Pass the folder the lock returned
 * (decision 0030): a read-only folder fails at the backup, before anything changes. If the backup
 * fails, nothing is migrated and its error is thrown.
 */
export async function migrateFolder(
  folder: DataFolder,
  { history, backups, migrations = MIGRATIONS, target = SCHEMA_VERSION }: MigrateOptions,
): Promise<MigrationResult> {
  const from = await readVersion(folder);
  if (from === target) return { outcome: 'current', version: from };
  if (from > target) {
    return { outcome: 'newer', reason: { kind: 'newer-schema', found: from, supported: target } };
  }
  const steps = migrationsFor(migrations, from, target);

  // A backup always comes first (spec §4 "Backups"): a commit with history on, else a zip.
  const status = await history.open();
  const backup: MigrationBackup =
    status.state === 'on'
      ? { kind: 'commit', commit: await history.backupBefore('before-migration') }
      : { kind: 'zip', name: (await backups.backupNow('before-migration')).backup.name };

  const results: StepResult[] = [];
  for (const step of steps) results.push(await runStep(folder, step));
  const migrated = { outcome: 'migrated', from, to: target, backup, steps: results } as const;
  if (status.state !== 'on') return { ...migrated, after: null };
  try {
    return { ...migrated, after: await history.afterMigration(from, target) };
  } catch (commitError) {
    // The files are migrated: a failed commit must not report the migration as failed.
    return { ...migrated, after: null, commitError };
  }
}

async function readVersion(folder: DataFolder): Promise<number> {
  try {
    return (await readManifestHead(folder)).schemaVersion;
  } catch (error) {
    if (error instanceof RepositoryError) throw new MigrationError('invalid-manifest', error.code);
    throw error;
  }
}

async function runStep(folder: DataFolder, step: Migration): Promise<StepResult> {
  const repository = createRepository(folder);
  const kinds = Object.entries(step.files ?? {}) as [MigratedKind, Transform][];
  // Files are independent: 500 job folders mean 500 reads and writes, so they run in parallel.
  const outcomes = await Promise.all(
    kinds.map(async ([kind, transform]) => {
      const keys = await repository.list(kind);
      return Promise.all(
        keys.map(async (key) => {
          const path = pathFor(kind, key);
          return { path, ...(await migrateFile(folder, path, checked(step, path, transform))) };
        }),
      );
    }),
  );
  const files = outcomes.flat();
  const result: StepResult = {
    to: step.to,
    changed: files
      .filter((f) => f.changed)
      .map((f) => f.path)
      .sort(),
    unreadable: files
      .filter((f) => f.unreadable)
      .map((f) => f.path)
      .sort(),
  };

  // The manifest last: its version says the step is done. A crash before this runs the step
  // again on the next open, which idempotent transforms allow.
  const path = DATA_FILES.manifest.path;
  const { raw } = await readManifestHead(folder);
  const migrated = step.manifest ? step.manifest(raw) : raw;
  if (!isRecord(migrated)) throw new Error(`Migration to ${String(step.to)} broke the manifest`);
  await folder.writeAtomic(path, jsonText({ ...migrated, schemaVersion: step.to }));
  result.changed.push(path);
  return result;
}

/**
 * One file's text, read at data format `from`, brought to `target` with the migrations' transforms
 * for its kind: a quarantined file put back from the Repair Center (decision 0043). Text that
 * doesn't parse, or that no step changes, comes back as it is; validation then reports it.
 */
export function migrateText(
  path: string,
  text: string,
  { migrations = MIGRATIONS, from, target = SCHEMA_VERSION }: MigrateTextOptions,
): string {
  const kind = dataKindOf(path);
  if (kind === null || kind === 'manifest') return text;
  let next = text;
  for (const step of migrationsFor(migrations, from, target)) {
    const transform = step.files?.[kind];
    if (transform) next = rewrite(path, next, checked(step, path, transform)).next;
  }
  return next;
}

export interface MigrateTextOptions {
  migrations?: readonly Migration[];
  /** The data format the text was written at. */
  from: number;
  target?: number;
}

/** `transform`, refusing `undefined`: a JSON Lines line would read "undefined", JSON nothing. */
function checked(step: Migration, path: string, transform: Transform): Transform {
  return (value) => {
    const next = transform(value);
    if (next === undefined && value !== undefined) {
      throw new Error(`Migration to ${String(step.to)} returned nothing for ${path}`);
    }
    return next;
  };
}

interface FileOutcome {
  changed: boolean;
  /** The file, or some lines of a JSON Lines file, didn't parse and were left as they are. */
  unreadable: boolean;
}

async function migrateFile(
  folder: DataFolder,
  path: string,
  migrate: Transform,
): Promise<FileOutcome> {
  let text: string | null;
  try {
    text = await readText(folder, path);
  } catch (error) {
    // Not UTF-8.
    if (error instanceof RepositoryError) return { changed: false, unreadable: true };
    throw error;
  }
  if (text === null) return { changed: false, unreadable: false };
  const { next, unreadable } = rewrite(path, text, migrate);
  if (next === text) return { changed: false, unreadable };
  await folder.writeAtomic(path, next);
  return { changed: true, unreadable };
}

interface Rewritten {
  /** The new text; the same text if nothing changed or nothing parsed. */
  next: string;
  unreadable: boolean;
}

function rewrite(path: string, text: string, migrate: Transform): Rewritten {
  switch (formatOf(path)) {
    case 'yaml':
      return rewriteOne(text, migrate, parseYaml, (next) => updateYaml(text, next));
    case 'json':
      return rewriteOne(text, migrate, JSON.parse, jsonText);
    case 'jsonl': {
      // Line by line: a half-written last line must not keep the others in the old shape.
      const original = text.split('\n').filter((line) => line.trim() !== '');
      const lines = original.map((line) => rewriteOne(line, migrate, JSON.parse, JSON.stringify));
      const changed = lines.some((l, i) => l.next !== original[i]);
      return {
        next: changed ? lines.map((l) => `${l.next}\n`).join('') : text,
        unreadable: lines.some((l) => l.unreadable),
      };
    }
  }
}

/** Parse, migrate, and serialise only if the data changed, so unchanged text keeps its bytes. */
function rewriteOne(
  text: string,
  migrate: Transform,
  parse: (text: string) => unknown,
  serialise: (value: unknown) => string,
): Rewritten {
  let value: unknown;
  try {
    value = parse(text);
  } catch {
    return { next: text, unreadable: true };
  }
  const next = migrate(value);
  if (deepEqual(value, next)) return { next: text, unreadable: false };
  try {
    return { next: serialise(next), unreadable: false };
  } catch (error) {
    // updateYaml's parser refuses what js-yaml took: leave the file for validation.
    if (error instanceof Error && error.name === 'YAMLParseError')
      return { next: text, unreadable: true };
    throw error;
  }
}

/** Equal as data: same lists in the same order, same keys with equal values in any order. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((v, i) => deepEqual(v, b[i]))
    );
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a).filter((k) => a[k] !== undefined);
  const other = Object.keys(b).filter((k) => b[k] !== undefined);
  return keys.length === other.length && keys.every((k) => deepEqual(a[k], b[k]));
}
