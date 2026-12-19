// Sync-folder detection (spec §4 "Sync clients", decision 0039): whether a data folder lies inside
// a folder that iCloud Drive, Dropbox, OneDrive or Google Drive keeps in sync, judged from the
// folder names on its path, so it works the same on every OS and reads no sync client's settings.
// OneDrive roots that Windows names in its environment are checked by the Platform, which knows
// the OS's rules for comparing paths. A miss only means the one-time note isn't shown.

export const SYNC_SERVICES = ['icloud', 'dropbox', 'onedrive', 'google-drive'] as const;
export type SyncService = (typeof SYNC_SERVICES)[number];

type Table = readonly (readonly [RegExp, SyncService])[];

/** Folder names the services use for their own root, compared without case. */
const ROOT_NAMES: Table = [
  [/^icloud ?drive$/i, 'icloud'],
  [/^dropbox(?: \(.+\))?$/i, 'dropbox'],
  [/^onedrive(?: - .+)?$/i, 'onedrive'],
  // Google Drive for desktop mounts a drive whose root is "My Drive" (German: "Meine Ablage").
  [/^(?:my drive|meine ablage|google drive)$/i, 'google-drive'],
];

/** macOS File Provider folders: ~/Library/CloudStorage/<Service>-<account>. */
const CLOUD_STORAGE: Table = [
  [/^icloud/i, 'icloud'],
  [/^dropbox/i, 'dropbox'],
  [/^onedrive/i, 'onedrive'],
  [/^googledrive/i, 'google-drive'],
];

const serviceIn = (table: Table, name: string) =>
  table.find(([pattern]) => pattern.test(name))?.[1];
const same = (a: string | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();

/**
 * The sync service whose folder holds `path` (an absolute, resolved path, with `/` or `\`), going
 * by the names of the folders on it; null if none is recognised.
 */
export function syncServiceOf(path: string): SyncService | null {
  const segments = path.split(/[\\/]+/).filter(Boolean);
  for (const [i, segment] of segments.entries()) {
    const before = segments[i - 1];
    if (same(segments[i - 2], 'Library') && same(before, 'CloudStorage')) {
      const service = serviceIn(CLOUD_STORAGE, segment);
      if (service) return service;
    }
    if (same(before, 'Library') && same(segment, 'Mobile Documents')) return 'icloud';
    const named = serviceIn(ROOT_NAMES, segment);
    if (named) return named;
  }
  return null;
}
