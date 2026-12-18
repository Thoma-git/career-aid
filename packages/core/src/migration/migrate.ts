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
  const result: StepResult = { to: step.to, changed: [], unreadable: [] };
  for (const [kind, transform] of Object.entries(step.files ?? {}) as [MigratedKind, Transform][]) {
    for (const key of await repository.list(kind)) {
      const path = pathFor(kind, key);
      const outcome = await migrateFile(folder, path, (value) => {
        const next = transform(value);
        // `undefined` has no text: a JSON Lines line would read "undefined", a JSON file nothing.
        if (next === undefined && value !== undefined) {
          throw new Error(`Migration to ${String(step.to)} returned nothing for ${path}`);
        }
        return next;
      });
      if (outcome.changed) result.changed.push(path);
      if (outcome.unreadable) result.unreadable.push(path);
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

interface FileOutcome {
  changed: boolean;
  /** The file, or some lines of a JSON Lines file, didn't parse and were left as they are. */
  unreadable: boolean;
}

async function migrateFile(
  folder: DataFolder,
  path: string,
  migrate: (value: unknown) => unknown,
): Promise<FileOutcome> {
  let text: string | null;
  try {
    text = await readTextIfExists(folder, path);
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-utf8') {
      return { changed: false, unreadable: true };
    }
    throw error;
  }
  if (text === null) return { changed: false, unreadable: false };
  const { next, unreadable } = rewrite(path, text, migrate);
  if (next === text) return { changed: false, unreadable };
  await folder.writeAtomic(path, next);
  return { changed: true, unreadable };
}

/** The file's new text (the same text if nothing changed or nothing parsed). */
function rewrite(
  path: string,
  text: string,
  migrate: (value: unknown) => unknown,
): { next: string; unreadable: boolean } {
  const unread = { next: text, unreadable: true };
  switch (formatOf(path)) {
    case 'yaml': {
      const value = tryParse(() => parseYaml(text));
      if (!value.ok) return unread;
      const next = migrate(value.value);
      // Unchanged data keeps its text byte for byte, comments and all.
      if (deepEqual(value.value, next)) return { next: text, unreadable: false };
      try {
        return { next: updateYaml(text, next), unreadable: false };
      } catch (error) {
        // The writer's parser refuses what the reader took: leave the file for validation.
        if (error instanceof Error && error.name === 'YAMLParseError') return unread;
        throw error;
      }
    }
    case 'json': {
      const value = tryParse(() => JSON.parse(text) as unknown);
      if (!value.ok) return unread;
      const next = migrate(value.value);
      return { next: deepEqual(value.value, next) ? text : jsonText(next), unreadable: false };
    }
    case 'jsonl': {
      // Line by line: a half-written last line must not keep the others in the old shape.
      const lines = text
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line) => {
          const value = tryParse(() => JSON.parse(line) as unknown);
          if (!value.ok) return { line, unreadable: true, changed: false };
          const next = migrate(value.value);
          if (deepEqual(value.value, next)) return { line, unreadable: false, changed: false };
          return { line: JSON.stringify(next), unreadable: false, changed: true };
        });
      const unreadable = lines.some((l) => l.unreadable);
      if (!lines.some((l) => l.changed)) return { next: text, unreadable };
      return { next: lines.map((l) => `${l.line}\n`).join(''), unreadable };
    }
  }
}

function tryParse(parse: () => unknown): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: parse() };
  } catch {
    return { ok: false };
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
