// The folders of a data folder (spec §4 "Layout"). `.backups/` and `.quarantine/` are made by the
// steps that fill them; this list matches examples/jane-doe.
import type { DataFolder } from '../platform/platform';

export const LAYOUT_DIRS = [
  'profile',
  'cv/themes',
  'cv/templates',
  'cv/variants',
  'letters',
  'companies',
  'jobs',
  'applications',
  'documents',
  'searches/runs',
  'skills',
  'usage',
] as const;

/** The layout folders that are missing, in layout order. */
export async function missingLayout(folder: DataFolder): Promise<string[]> {
  const kinds = await Promise.all(LAYOUT_DIRS.map((dir) => folder.kindOf(dir)));
  return LAYOUT_DIRS.filter((_, i) => kinds[i] !== 'directory');
}

/** Create the layout folders that are missing and return them (validation step 3). */
export async function ensureLayout(folder: DataFolder): Promise<string[]> {
  const missing = await missingLayout(folder);
  for (const dir of missing) await folder.mkdir(dir);
  return missing;
}

/** Spec §4 step 1: a folder with `profile/` or `jobs/` is recognisably a data folder. */
export async function hasLayout(folder: DataFolder): Promise<boolean> {
  const kinds = await Promise.all(['profile', 'jobs'].map((dir) => folder.kindOf(dir)));
  return kinds.includes('directory');
}
