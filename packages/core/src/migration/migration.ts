// What a migration is (spec §4 "Validation on open" step 2, decision 0034): pure functions that
// turn one file's parsed data from the version before into this version. They get any value a
// file may hold and must give back the same result when run twice, so a migration cut short by a
// crash can run again.
import type { DataFileKindName } from '../schema/files';

/** Old parsed data in, new parsed data out. Total, pure and idempotent: `f(f(x))` equals `f(x)`. */
export type Transform = (value: unknown) => unknown;

/** Every kind but the manifest, whose version the framework sets. */
export type MigratedKind = Exclude<DataFileKindName, 'manifest'>;

export interface Migration {
  /** The version this migration produces; it reads folders at `to - 1`. */
  readonly to: number;
  /** What changes, in English, for the log and the PR that adds it. */
  readonly description: string;
  /** The manifest; the framework then sets `schemaVersion` to `to`. */
  readonly manifest?: Transform;
  /** Per file kind; a JSON Lines file is transformed line by line. */
  readonly files?: Partial<Record<MigratedKind, Transform>>;
}

/** The migrations this app ships, in order. Empty while the data format is version 1. */
export const MIGRATIONS: readonly Migration[] = [];

export type MigrationErrorCode =
  /** `career-aid.json` is missing, unreadable, or has no whole-number `schemaVersion`. */
  | 'invalid-manifest'
  /** No migration, or more than one, leads to a version between the folder's and the app's. */
  | 'missing-migration';

export class MigrationError extends Error {
  override readonly name = 'MigrationError';

  constructor(
    readonly code: MigrationErrorCode,
    readonly detail: string,
  ) {
    super(`${code}: ${detail}`);
  }
}

/** The migrations from `from` to `target`, one per version, in order; throws on a gap. */
export function migrationsFor(
  migrations: readonly Migration[],
  from: number,
  target: number,
): Migration[] {
  const steps: Migration[] = [];
  for (let to = from + 1; to <= target; to++) {
    const found = migrations.filter((m) => m.to === to);
    const [step] = found;
    if (found.length !== 1 || !step) throw new MigrationError('missing-migration', String(to));
    steps.push(step);
  }
  return steps;
}
