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

/** Create the layout folders that are missing and return them; validation step 3 (M1.9) uses it. */
export async function ensureLayout(folder: DataFolder): Promise<string[]> {
  const created: string[] = [];
  for (const dir of LAYOUT_DIRS) {
    if ((await folder.kindOf(dir)) === 'directory') continue;
    await folder.mkdir(dir);
    created.push(dir);
  }
  return created;
}
