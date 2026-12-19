// The demo's temporary copy of the example data (spec §4 "First run", decision 0041). Only a
// folder made here is ever deleted: a direct child of the temp folder with the demo prefix.
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

export const DEMO_PREFIX = 'career-aid-demo-';

/** Copy `source` (the example folder) into a new folder in `tempDir`; returns its path. */
export async function createDemoCopy(source: string, tempDir: string): Promise<string> {
  const root = await mkdtemp(join(tempDir, DEMO_PREFIX));
  try {
    // Into the new, empty folder. No dereference: a link in the example stays a link.
    await cp(source, root, { recursive: true });
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
  return root;
}

/** Whether `root` is a folder `createDemoCopy` could have made in `tempDir`. */
export function isDemoCopy(root: string, tempDir: string): boolean {
  const resolved = resolve(root);
  const name = basename(resolved);
  return (
    dirname(resolved) === resolve(tempDir) &&
    name.startsWith(DEMO_PREFIX) &&
    name.length > DEMO_PREFIX.length
  );
}

/** Delete a demo copy; anything else is refused with a TypeError and left alone. */
export async function discardDemoCopy(root: string, tempDir: string): Promise<void> {
  if (!isDemoCopy(root, tempDir)) throw new TypeError('Not a demo copy');
  await rm(root, { recursive: true, force: true });
}
