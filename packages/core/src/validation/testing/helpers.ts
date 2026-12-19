// Test helpers for validation on open.
import { InMemoryPlatform } from '../../platform/in-memory-platform';
import { acquireLock } from '../../platform/lock';
import type { DataFolder } from '../../platform/platform';
import { QuarantineReason } from '../quarantine';

/** Another live process on this computer, sharing `platform`'s files, takes the lock of `root`. */
export async function lockByOther(platform: InMemoryPlatform, root: string): Promise<void> {
  const other = new InMemoryPlatform({ pid: 4242 });
  other.shareFilesWith(platform);
  platform.setAlive(4242, true);
  const lock = await acquireLock(other, other.folder(root));
  if (lock.mode !== 'write') throw new Error('The other process did not get the lock');
}

/** The `reason.json` of a quarantine folder, checked against its schema. */
export async function readReason(folder: DataFolder, dir: string): Promise<QuarantineReason> {
  return QuarantineReason.parse(JSON.parse(await folder.readText(`${dir}/reason.json`)));
}
