// The part of `career-aid.json` that every version of the data format shares (decision 0034):
// enough to tell the version and whether history is on, before migrations bring the rest up to
// today's schema.
import { z } from 'zod';

import type { DataFolder } from '../platform/platform';
import { DATA_FILES } from '../schema/files';
import type { Manifest } from '../schema/manifest';
import { type Repository, RepositoryError, readWith } from './repository';

export const MANIFEST_PATH = DATA_FILES.manifest.path;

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
  const raw = (await readWith(folder, MANIFEST_PATH, ManifestHead)) as z.infer<typeof ManifestHead>;
  return { schemaVersion: raw.schemaVersion, raw };
}

/** The manifest checked in full against today's schema, or why it doesn't read or fit. */
export async function checkManifest(repository: Repository): Promise<Manifest | RepositoryError> {
  try {
    return await repository.read('manifest', {});
  } catch (error) {
    if (error instanceof RepositoryError) return error;
    throw error;
  }
}
