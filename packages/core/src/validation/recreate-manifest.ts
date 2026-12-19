// Recreate a missing or unreadable manifest (spec §4 "Validation on open" step 1, decision 0036).
// An existing manifest is moved to quarantine first, never overwritten.
import { type LockHeldReason, acquireLock } from '../platform/lock';
import type { Platform } from '../platform/platform';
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
 * A manifest whose `app` and `schemaVersion` still read keeps that version, so the migrations
 * from it run on the next open; otherwise it gets `SCHEMA_VERSION`. Open the folder again after.
 */
export async function recreateManifest(
  platform: Platform,
  root: string,
  fields: ManifestFields,
): Promise<RecreateResult> {
  const fresh = (schemaVersion: number) =>
    Manifest.parse({
      app: 'career-aid',
      schemaVersion,
      createdAt: platform.now().toISOString(),
      ...fields,
    });
  fresh(SCHEMA_VERSION); // the fields are checked before anything is touched

  const lock = await acquireLock(platform, platform.folder(root));
  if (lock.mode === 'read-only') return { outcome: 'locked', reason: lock.reason };
  try {
    const repository = createRepository(lock.folder);
    let failure: RepositoryError;
    try {
      await repository.read('manifest', {});
      return { outcome: 'not-needed' };
    } catch (error) {
      if (!(error instanceof RepositoryError)) throw error;
      failure = error;
    }
    const version = await readManifestHead(lock.folder).then(
      (head) => head.schemaVersion,
      () => SCHEMA_VERSION,
    );
    let quarantinedTo: string | null = null;
    if (failure.code !== 'not-found') {
      const moved = await quarantineFiles(platform, lock.folder, [
        { error: failure, schemaVersion: version },
      ]);
      quarantinedTo = moved ? `${moved.dir}/${MANIFEST_PATH}` : null;
    }
    await repository.write('manifest', {}, fresh(version));
    return { outcome: 'recreated', quarantinedTo };
  } finally {
    await lock.release();
  }
}
