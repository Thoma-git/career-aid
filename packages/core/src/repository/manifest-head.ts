// The part of `career-aid.json` that every version of the data format shares (decision 0034):
// enough to tell the version and whether history is on, before migrations bring the rest up to
// today's schema.
import { z } from 'zod';

import { type DataFolder, FileError, readTextIfExists } from '../platform/platform';
import { DATA_FILES } from '../schema/files';
import { RepositoryError } from './repository';

const ManifestHead = z.looseObject({
  app: z.literal('career-aid'),
  schemaVersion: z.int().min(1),
});

export interface ManifestHead {
  schemaVersion: number;
  /** The whole manifest as parsed, unchecked beyond `app` and `schemaVersion`. */
  raw: Record<string, unknown>;
}

/** Read `app` and `schemaVersion` loosely; throws a RepositoryError like a typed read would. */
export async function readManifestHead(folder: DataFolder): Promise<ManifestHead> {
  const path = DATA_FILES.manifest.path;
  let text: string | null;
  try {
    text = await readTextIfExists(folder, path);
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-utf8')
      throw new RepositoryError('parse', path);
    throw error;
  }
  if (text === null) throw new RepositoryError('not-found', path);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // The parser's message can quote the file.
    throw new RepositoryError('parse', path);
  }
  const result = ManifestHead.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues.map(({ path, code, message }) => ({ path, code, message }));
    throw new RepositoryError('schema', path, { issues });
  }
  return { schemaVersion: result.data.schemaVersion, raw: result.data };
}
