// The part of `career-aid.json` that every version of the data format shares (decision 0034):
// enough to tell the version and whether history is on, before migrations bring the rest up to
// today's schema.
import { z } from 'zod';

import type { DataFolder } from '../platform/platform';
import { DATA_FILES } from '../schema/files';
import { readWith } from './repository';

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
  const raw = (await readWith(folder, DATA_FILES.manifest.path, ManifestHead)) as z.infer<
    typeof ManifestHead
  >;
  return { schemaVersion: raw.schemaVersion, raw };
}
