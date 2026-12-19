// Recreate a missing or unreadable manifest (spec §4 "Validation on open" step 1, decision 0036).
// An existing manifest is moved to quarantine first, never overwritten.
import { type LockHeldReason, acquireLock } from '../platform/lock';
import { type DataFolder, FileError, type Platform } from '../platform/platform';
import type { ManifestFields } from '../repository/create';
import { readManifestHead } from '../repository/manifest-head';
import { RepositoryError, createRepository } from '../repository/repository';
import { DATA_FILES } from '../schema/files';
import { Manifest, SCHEMA_VERSION } from '../schema/manifest';
import { quarantineFiles } from './quarantine';

export type RecreateResult =
  /** `quarantinedTo`: where the old manifest went, or null if there was none. */
  | { outcome: 'recreated'; quarantinedTo: string | null }
  /** The manifest fits today's schema: nothing was changed. */
  | { outcome: 'not-needed' }
  | { outcome: 'locked'; reason: LockHeldReason };

const MANIFEST_PATH = DATA_FILES.manifest.path;

/**
 * Write a new manifest for the folder at `root` from `fields`, under the lock, and release it.
 * Only a manifest that is missing, unreadable, or at this app's version but the wrong shape is
 * replaced. One that reads at another version is left alone: an older one is migrated on open,
 * and the result checked then. Open the folder again after.
 */
export async function recreateManifest(
  platform: Platform,
  root: string,
  fields: ManifestFields,
  { target = SCHEMA_VERSION }: { target?: number } = {},
): Promise<RecreateResult> {
  const manifest = Manifest.parse({
    app: 'career-aid',
    schemaVersion: target,
    createdAt: platform.now().toISOString(),
    ...fields,
  });

  const lock = await acquireLock(platform, platform.folder(root));
  if (lock.mode === 'read-only') return { outcome: 'locked', reason: lock.reason };
  try {
    const failure = await whyReplace(lock.folder, target);
    if (failure === null) return { outcome: 'not-needed' };
    let quarantinedTo: string | null = null;
    if (failure.code !== 'not-found') {
      const moved = await quarantineFiles(platform, lock.folder, [
        { error: failure, schemaVersion: target },
      ]);
      // A manifest that can't be moved is never overwritten.
      if (!moved) throw new FileError('io', MANIFEST_PATH);
      quarantinedTo = `${moved.dir}/${MANIFEST_PATH}`;
    }
    await createRepository(lock.folder).write('manifest', {}, manifest);
    return { outcome: 'recreated', quarantinedTo };
  } finally {
    await lock.release();
  }
}

/** Why the manifest must be replaced, or null if it reads (at `target`, in full). */
async function whyReplace(folder: DataFolder, target: number): Promise<RepositoryError | null> {
  try {
    if ((await readManifestHead(folder)).schemaVersion !== target) return null;
    await createRepository(folder).read('manifest', {});
    return null;
  } catch (error) {
    if (error instanceof RepositoryError) return error;
    if (error instanceof FileError && error.code === 'not-a-file') {
      return new RepositoryError('parse', MANIFEST_PATH);
    }
    throw error;
  }
}
