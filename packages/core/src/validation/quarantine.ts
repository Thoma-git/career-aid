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
      issues: z.array(
        z.strictObject({
          path: z.array(z.union([z.string(), z.int()])),
          code: z.string(),
          message: z.string(),
        }),
      ),
      /** The data format the file was checked against: a restore migrates it from there. */
      schemaVersion: z.int().min(1),
    }),
  ),
});
export type QuarantineReason = z.infer<typeof QuarantineReason>;

const REASON_FILE = 'reason.json';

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
 * Move the files to a new quarantine folder and write its `reason.json`. A file that is gone by
 * now is skipped. If a move fails, `reason.json` still lists the files moved before it, and the
 * error is thrown. Null when there is nothing to move. Pass the folder the write lock returned.
 */
export async function quarantineFiles(
  platform: Pick<Platform, 'now'>,
  folder: DataFolder,
  entries: readonly QuarantineEntry[],
): Promise<QuarantineResult | null> {
  if (entries.length === 0) return null;
  const at = platform.now();
  const dir = await freeDir(folder, utcStamp(at));
  const moved: QuarantineEntry[] = [];
  try {
    for (const entry of entries) {
      const { path } = entry.error;
      try {
        await folder.moveToQuarantine(path, `${dir}/${path}`);
        moved.push(entry);
      } catch (error) {
        if (!(error instanceof FileError && error.code === 'not-found')) throw error;
      }
    }
  } finally {
    if (moved.length > 0) {
      const reason: QuarantineReason = {
        app: 'career-aid',
        quarantinedAt: at.toISOString(),
        files: moved.map(({ error, schemaVersion }) => ({
          path: error.path,
          error: error.code === 'schema' ? 'schema' : 'parse',
          ...(error.line !== undefined && { line: error.line }),
          issues: error.issues.map(({ path, code, message }) => ({
            path: path.map((key) => (typeof key === 'number' ? key : String(key))),
            code,
            message,
          })),
          schemaVersion,
        })),
      };
      await folder.writeAtomic(`${dir}/${REASON_FILE}`, jsonText(reason));
    }
  }
  return moved.length === 0 ? null : { dir, moved: moved.map((entry) => entry.error.path) };
}

/** `.quarantine/<stamp>`, or `<stamp>-2`, `-3` … if a run in the same second made one already. */
async function freeDir(folder: DataFolder, stamp: string): Promise<string> {
  for (let n = 1; ; n++) {
    const dir = `${QUARANTINE_DIR}/${stamp}${n > 1 ? `-${String(n)}` : ''}`;
    if ((await folder.kindOf(dir)) === null) return dir;
  }
}
