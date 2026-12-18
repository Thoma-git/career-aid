// Bring an older data folder up to this app's format (spec §4 "Validation on open" step 2,
// decision 0034): back up first, then run the migrations in order, raising `schemaVersion` after
// each one. A newer folder is left alone and opens read-only.
import type { Backups } from '../backup/backups';
import type { History } from '../history/history';
import type { GitCommit } from '../platform/git';
import type { NewerSchemaReason } from '../platform/lock';
import { type DataFolder, FileError, readTextIfExists } from '../platform/platform';
import { readManifestHead } from '../repository/manifest-head';
import { pathFor } from '../repository/paths';
import { RepositoryError, createRepository } from '../repository/repository';
import { DATA_FILES, formatOf } from '../schema/files';
import { SCHEMA_VERSION } from '../schema/manifest';
import { jsonText } from '../json';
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
  /** Files that didn't parse and were left as they are, for validation on open to quarantine. */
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
  const after = status.state === 'on' ? await history.afterMigration(from, target) : null;
  return { outcome: 'migrated', from, to: target, backup, steps: results, after };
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
  const result: StepResult = { to: step.to, changed: [], unreadable: [] };
  for (const [kind, transform] of Object.entries(step.files ?? {}) as [MigratedKind, Transform][]) {
    for (const key of await repository.list(kind)) {
      const path = pathFor(kind, key);
      const outcome = await migrateFile(folder, path, transform);
      if (outcome === 'changed') result.changed.push(path);
      if (outcome === 'unreadable') result.unreadable.push(path);
    }
  }
  result.changed.sort();
  result.unreadable.sort();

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

async function migrateFile(
  folder: DataFolder,
  path: string,
  transform: Transform,
): Promise<'changed' | 'unchanged' | 'unreadable'> {
  let text: string | null;
  try {
    text = await readTextIfExists(folder, path);
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-utf8') return 'unreadable';
    throw error;
  }
  if (text === null) return 'unchanged';
  const next = rewrite(path, text, transform);
  if (next === null) return 'unreadable';
  if (next === text) return 'unchanged';
  await folder.writeAtomic(path, next);
  return 'changed';
}

/** The file's new text (the same text if nothing changed), or null if it doesn't parse. */
function rewrite(path: string, text: string, transform: Transform): string | null {
  const format = formatOf(path);
  const values = parseFile(format, text);
  if (values === null) return null;
  const next = values.map(transform);
  // Unchanged data keeps its text byte for byte, comments and all.
  if (values.every((v, i) => deepEqual(v, next[i]))) return text;
  switch (format) {
    case 'yaml':
      return updateYaml(text, next[0]);
    case 'json':
      return jsonText(next[0]);
    case 'jsonl':
      return next.map((v) => `${JSON.stringify(v)}\n`).join('');
  }
}

/** One value, or one per line for JSON Lines; null if the text doesn't parse. */
function parseFile(format: ReturnType<typeof formatOf>, text: string): unknown[] | null {
  try {
    if (format === 'yaml') return [parseYaml(text)];
    if (format === 'json') return [JSON.parse(text) as unknown];
    return text
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as unknown);
  } catch {
    return null;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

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
