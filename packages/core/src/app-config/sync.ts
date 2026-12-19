// Sync-folder detection (spec §4 "Sync clients", decision 0039): whether a data folder lies inside
// a folder that iCloud Drive, Dropbox, OneDrive or Google Drive keeps in sync. Judged from the
// path alone, so it works the same on every OS and reads no sync client's settings. A miss only
// means the one-time note isn't shown.

export const SYNC_SERVICES = ['icloud', 'dropbox', 'onedrive', 'google-drive'] as const;
export type SyncService = (typeof SYNC_SERVICES)[number];

/** Folder names the services use for their own root, compared without case. */
const ROOT_NAMES: readonly [RegExp, SyncService][] = [
  [/^icloud ?drive$/i, 'icloud'],
  [/^dropbox(?: \(.+\))?$/i, 'dropbox'],
  [/^onedrive(?: - .+)?$/i, 'onedrive'],
  // Google Drive for desktop mounts a drive whose root is "My Drive" (German: "Meine Ablage").
  [/^(?:my drive|meine ablage|google drive)$/i, 'google-drive'],
];

/** macOS File Provider folders: ~/Library/CloudStorage/<Service>-<account>. */
const CLOUD_STORAGE: readonly [RegExp, SyncService][] = [
  [/^icloud/i, 'icloud'],
  [/^dropbox/i, 'dropbox'],
  [/^onedrive/i, 'onedrive'],
  [/^googledrive/i, 'google-drive'],
];

const segmentsOf = (path: string) => path.split(/[\\/]+/).filter(Boolean);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The sync service whose folder holds `path` (an absolute, resolved path in this OS's spelling),
 * or null. `oneDriveRoots` are the OneDrive folders Windows names in its environment
 * (`OneDrive`, `OneDriveCommercial`, `OneDriveConsumer`), which may have any name.
 */
export function syncServiceOf(
  path: string,
  oneDriveRoots: readonly string[] = [],
): SyncService | null {
  const segments = segmentsOf(path);
  for (const root of oneDriveRoots) {
    const rootSegments = segmentsOf(root);
    if (
      rootSegments.length > 0 &&
      rootSegments.length <= segments.length &&
      rootSegments.every((segment, i) => same(segment, segments[i] ?? ''))
    ) {
      return 'onedrive';
    }
  }
  for (const [i, segment] of segments.entries()) {
    const before = segments[i - 1] ?? '';
    const twoBefore = segments[i - 2] ?? '';
    if (same(twoBefore, 'Library') && same(before, 'CloudStorage')) {
      const service = CLOUD_STORAGE.find(([pattern]) => pattern.test(segment));
      if (service) return service[1];
    }
    if (same(before, 'Library') && same(segment, 'Mobile Documents')) return 'icloud';
    const named = ROOT_NAMES.find(([pattern]) => pattern.test(segment));
    if (named) return named[1];
  }
  return null;
}
