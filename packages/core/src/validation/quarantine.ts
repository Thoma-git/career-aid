// Quarantine (spec §4 "Validation on open" step 4, decision 0036): a data file that fails to parse
// or doesn't fit its schema is moved to `.quarantine/<time>/`, under its own path, and never
// deleted. `reason.json` beside it says why: the path, the error and the field paths, never the
// file's content.
import { z } from 'zod';

import { utcStamp } from '../backup/names';
import { jsonText } from '../json';
import { type DataFolder, FileError, type Platform, QUARANTINE_DIR } from '../platform/platform';
import type { RepositoryError } from '../repository/repository';
import { ISODateTime, RelativePath } from '../schema/shared';

/** `reason.json` in a quarantine folder. App-written, so not in `DATA_FILES`. */
export const FailureIssue = z.strictObject({
  /** The field, as keys and list positions. */
  path: z.array(z.union([z.string(), z.int()])),
  code: z.string(),
  message: z.string(),
});

/** Why a file failed, without its content: shown in the app and written to `reason.json`. */
export interface Failure {
  /** `parse`: not UTF-8, or not valid YAML or JSON. `schema`: valid, but the wrong shape. */
  code: 'parse' | 'schema';
  /** 1-based line of a parse error, or of the bad entry in a JSON Lines file. */
  line?: number;
  issues: z.infer<typeof FailureIssue>[];
}

/** The failure a `parse` or `schema` RepositoryError describes. */
export function describeFailure(error: RepositoryError): Failure {
  return {
    code: error.code === 'schema' ? 'schema' : 'parse',
    ...(error.line !== undefined && { line: error.line }),
    issues: failureIssues(error.issues),
  };
}

/** Schema issues (Zod's or a RepositoryError's) as a {@link Failure} lists them. */
export function failureIssues(
  issues: readonly { path: readonly PropertyKey[]; code: string; message: string }[],
): Failure['issues'] {
  return issues.map(({ path, code, message }) => ({
    path: path.map((key) => (typeof key === 'number' ? key : String(key))),
    code,
    message,
  }));
}

export const QuarantineReason = z.strictObject({
  app: z.literal('career-aid'),
  quarantinedAt: ISODateTime,
  files: z.array(
    z.strictObject({
      /** Where the file was, relative to the data folder; it is now at the same path in here. */
      path: RelativePath,
      /** `parse`: not UTF-8, or not valid YAML or JSON. `schema`: valid, but the wrong shape. */
      error: z.enum(['parse', 'schema']),
      /** 1-based line of a parse error, or of the bad entry in a JSON Lines file. */
      line: z.int().positive().optional(),
      issues: z.array(FailureIssue),
      /** The data format the file was checked against: a restore migrates it from there. */
      schemaVersion: z.int().min(1),
    }),
  ),
});
export type QuarantineReason = z.infer<typeof QuarantineReason>;

const REASON_FILE = 'reason.json';

/** A quarantine folder's `reason.json`, or null if it is missing or doesn't fit its schema. */
export async function readQuarantineReason(
  folder: DataFolder,
  dir: string,
): Promise<QuarantineReason | null> {
  try {
    const reason = QuarantineReason.safeParse(
      JSON.parse(await folder.readText(`${dir}/${REASON_FILE}`)),
    );
    return reason.success ? reason.data : null;
  } catch {
    return null;
  }
}

export interface QuarantineEntry {
  /** Why the file failed: a `parse` or `schema` RepositoryError naming it. */
  error: RepositoryError;
  schemaVersion: number;
}

export interface QuarantineResult {
  /** The quarantine folder of this run, e.g. `.quarantine/2026-12-19T101503Z`. */
  dir: string;
  /** The files moved there, in the order given. */
  moved: string[];
}

/**
 * Move the files to a new quarantine folder and write its `reason.json`, which lists the files
 * moved. A file that can't be moved (gone by now, held open by another program, a `.quarantine`
 * file in the way) stays where it is and is left out; the caller reports it in place. Null when
 * nothing was moved. Pass the folder the write lock returned.
 */
export async function quarantineFiles(
  platform: Pick<Platform, 'now'>,
  folder: DataFolder,
  entries: readonly QuarantineEntry[],
): Promise<QuarantineResult | null> {
  if (entries.length === 0) return null;
  const top = await folder.kindOf(QUARANTINE_DIR);
  if (top !== null && top !== 'directory') return null;
  const at = platform.now();
  const dir = await freeQuarantineDir(folder, at);
  const moved: QuarantineEntry[] = [];
  for (const entry of entries) {
    if (await moveIntoQuarantine(folder, entry.error.path, `${dir}/${entry.error.path}`)) {
      moved.push(entry);
    }
  }
  if (moved.length === 0) return null;
  const reason: QuarantineReason = {
    app: 'career-aid',
    quarantinedAt: at.toISOString(),
    files: moved.map(({ error, schemaVersion }) => {
      const { code, ...rest } = describeFailure(error);
      return { path: error.path, error: code, ...rest, schemaVersion };
    }),
  };
  await folder.writeAtomic(`${dir}/${REASON_FILE}`, jsonText(reason));
  return { dir, moved: moved.map((entry) => entry.error.path) };
}

/**
 * Move one file to a new quarantine folder of its own, under its own path, without a
 * `reason.json` (the app config, decision 0039). Returns where it now is, or null if it stayed.
 */
export async function quarantineOne(
  folder: DataFolder,
  path: string,
  at: Date,
): Promise<string | null> {
  const dest = `${await freeQuarantineDir(folder, at)}/${path}`;
  return (await moveIntoQuarantine(folder, path, dest)) ? dest : null;
}

/**
 * Move one file; false if it stayed. A move can fail after the rename (a folder sync error), so
 * on failure the file counts as moved if it is now at `dest` and gone from `path`.
 */
async function moveIntoQuarantine(
  folder: DataFolder,
  path: string,
  dest: string,
): Promise<boolean> {
  try {
    await folder.moveToQuarantine(path, dest);
    return true;
  } catch (error) {
    if (!(error instanceof FileError)) throw error;
    const [at, left] = await Promise.all([folder.kindOf(dest), folder.kindOf(path)]).catch(
      () => [null, 'file'] as const,
    );
    return at === 'file' && left === null;
  }
}

/**
 * `.quarantine/<stamp>` for a run at `at`, or `<stamp>-2`, `-3` … if a run in the same second made
 * one already.
 */
async function freeQuarantineDir(folder: DataFolder, at: Date): Promise<string> {
  const stamp = utcStamp(at);
  for (let n = 1; ; n++) {
    const dir = `${QUARANTINE_DIR}/${stamp}${n > 1 ? `-${String(n)}` : ''}`;
    if ((await folder.kindOf(dir)) === null) return dir;
  }
}
