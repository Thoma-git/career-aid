// The app's own config (spec §4 "First run" step 5, decision 0039): the data folders it knows,
// each with its display name, when it was last opened and whether the sync note was shown. It
// lives in `app-config.json` in the OS's app-config folder (`Platform.appConfigDir`), never in a
// data folder. A broken file is moved to that folder's `.quarantine/`, never written over; a file
// from a newer app is read as far as it fits and never written.
import { z } from 'zod';

import { jsonText } from '../json';
import { type DataFolder, FileError, type Platform } from '../platform/platform';
import { createSerial } from '../platform/serial';
import { ISODateTime, Text } from '../schema/shared';
import { type Failure, freeQuarantineDir, moveIntoQuarantine } from '../validation/quarantine';
import { type SyncService } from './sync';

export const APP_CONFIG_FILE = 'app-config.json';

/** The config format this app writes, independent of the data folders' `schemaVersion`. */
export const APP_CONFIG_VERSION = 1;

/** POSIX (`/…`), a Windows drive (`C:\…`) or a UNC share (`\\server\…`). */
const AbsolutePath = z
  .string()
  .regex(/^(?:\/|[A-Za-z]:[\\/]|\\\\[^\\])/, 'Expected an absolute path');

export const KnownFolder = z.strictObject({
  /** The data folder's absolute path, as it was opened; compared exactly. */
  path: AbsolutePath,
  /** The manifest's `profileName` when it was last opened. */
  displayName: Text,
  lastOpenedAt: ISODateTime,
  /** When the one-time sync-folder note was shown (spec §4 "Sync clients"). */
  syncNoteShownAt: ISODateTime.optional(),
});
export type KnownFolder = z.infer<typeof KnownFolder>;

export const AppConfig = z.strictObject({
  app: z.literal('career-aid'),
  schemaVersion: z.literal(APP_CONFIG_VERSION),
  folders: z.array(KnownFolder),
});
export type AppConfig = z.infer<typeof AppConfig>;

/** What a newer app's config is read for: its version, then each folder as far as it fits. */
const NewerHead = z.looseObject({ app: z.literal('career-aid'), schemaVersion: z.int() });
const NewerFolder = z
  .looseObject(KnownFolder.shape)
  .transform(({ path, displayName, lastOpenedAt, syncNoteShownAt }) => ({
    path,
    displayName,
    lastOpenedAt,
    ...(syncNoteShownAt !== undefined && { syncNoteShownAt }),
  }));

export type AppConfigIssue =
  /**
   * The file didn't parse or fit, and the list starts empty. `quarantinedTo` is its new path in
   * the config folder, or null if it couldn't be moved; then nothing is saved this run.
   */
  | { kind: 'config-quarantined'; quarantinedTo: string | null; failure: Failure }
  /** Written by a newer app: read as far as it fits, never saved ("update the app"). */
  | { kind: 'config-newer'; found: number; supported: number };

export interface AppConfigStore {
  /** What was wrong with the file on load, for the log and a notice; null if nothing. */
  readonly issue: AppConfigIssue | null;
  /** False when changes only hold for this run: a newer config, or a broken one left in place. */
  readonly saves: boolean;
  /** The known data folders, the most recently opened first. */
  folders(): KnownFolder[];
  /** The folder opened last, to offer again at start; null if none is known. */
  lastOpened(): KnownFolder | null;
  /** Remember that the folder at `path` was opened now, under this display name. */
  recordOpen(path: string, displayName: string): Promise<void>;
  /** Forget a folder; its files are never touched. False if it wasn't listed. */
  remove(path: string): Promise<boolean>;
  /** The sync service to warn about once, or null: outside a sync folder, or already shown. */
  syncNote(path: string): Promise<SyncService | null>;
  /** Record that the sync note for a listed folder was shown. */
  markSyncNoteShown(path: string): Promise<void>;
}

export interface LoadAppConfigOptions {
  /** Wraps the config folder (tests make writes or moves fail). */
  folder?: (folder: DataFolder) => DataFolder;
}

type Loaded = { folders: KnownFolder[]; issue: AppConfigIssue | null; saves: boolean };

/** Read the app's config from `platform.appConfigDir()`; a missing file is an empty list. */
export async function loadAppConfig(
  platform: Pick<Platform, 'appConfigDir' | 'folder' | 'now' | 'inspectLocation'>,
  { folder: wrap = (f) => f }: LoadAppConfigOptions = {},
): Promise<AppConfigStore> {
  const folder = wrap(platform.folder(platform.appConfigDir()));
  const loaded = await read(platform, folder);
  let folders = loaded.folders;
  const serial = createSerial();

  /** Apply a change and save it; on a failed save the list stays as it was. */
  const change = (next: (current: KnownFolder[]) => KnownFolder[]) =>
    serial(async () => {
      const updated = next(folders);
      if (loaded.saves) {
        const config: AppConfig = {
          app: 'career-aid',
          schemaVersion: APP_CONFIG_VERSION,
          folders: updated,
        };
        await folder.mkdir('');
        await folder.writeAtomic(APP_CONFIG_FILE, jsonText(AppConfig.parse(config)));
      }
      folders = updated;
    });

  const sorted = () =>
    [...folders].sort((a, b) => Date.parse(b.lastOpenedAt) - Date.parse(a.lastOpenedAt));

  return {
    issue: loaded.issue,
    saves: loaded.saves,
    folders: sorted,
    lastOpened: () => sorted()[0] ?? null,
    recordOpen: async (path, displayName) => {
      const entry = KnownFolder.parse({
        path,
        displayName,
        lastOpenedAt: platform.now().toISOString(),
      });
      await change((current) => {
        const old = current.find((f) => f.path === path);
        const kept = old?.syncNoteShownAt;
        return [
          ...current.filter((f) => f.path !== path),
          { ...entry, ...(kept !== undefined && { syncNoteShownAt: kept }) },
        ];
      });
    },
    remove: async (path) => {
      let found = false;
      await change((current) => {
        found = current.some((f) => f.path === path);
        return current.filter((f) => f.path !== path);
      });
      return found;
    },
    syncNote: async (path) => {
      if (folders.find((f) => f.path === path)?.syncNoteShownAt !== undefined) return null;
      return (await platform.inspectLocation(path)).sync;
    },
    markSyncNoteShown: (path) => {
      const at = platform.now().toISOString();
      return change((current) =>
        current.map((f) => (f.path === path ? { ...f, syncNoteShownAt: at } : f)),
      );
    },
  };
}

async function read(platform: Pick<Platform, 'now'>, folder: DataFolder): Promise<Loaded> {
  let text: string;
  try {
    text = await folder.readText(APP_CONFIG_FILE);
  } catch (error) {
    // No folder or no file yet: the first run.
    if (error instanceof FileError && error.code === 'not-found') {
      return { folders: [], issue: null, saves: true };
    }
    if (!(error instanceof FileError) || error.code !== 'not-utf8') throw error;
    return quarantine(platform, folder, { code: 'parse', issues: [] });
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return quarantine(platform, folder, { code: 'parse', issues: [] });
  }

  const head = NewerHead.safeParse(value);
  if (head.success && head.data.schemaVersion > APP_CONFIG_VERSION) {
    const list = (head.data as { folders?: unknown }).folders;
    const folders = Array.isArray(list)
      ? list.flatMap((item) => {
          const parsed = NewerFolder.safeParse(item);
          return parsed.success ? [parsed.data] : [];
        })
      : [];
    return {
      folders,
      issue: {
        kind: 'config-newer',
        found: head.data.schemaVersion,
        supported: APP_CONFIG_VERSION,
      },
      saves: false,
    };
  }

  const config = AppConfig.safeParse(value);
  if (config.success) return { folders: config.data.folders, issue: null, saves: true };
  return quarantine(platform, folder, {
    code: 'schema',
    issues: config.error.issues.map(({ path, code, message }) => ({
      path: path.map((key) => (typeof key === 'number' ? key : String(key))),
      code,
      message,
    })),
  });
}

/** Move the broken file aside; if it can't be moved, keep it and save nothing this run. */
async function quarantine(
  platform: Pick<Platform, 'now'>,
  folder: DataFolder,
  failure: Failure,
): Promise<Loaded> {
  const dest = `${await freeQuarantineDir(folder, platform.now())}/${APP_CONFIG_FILE}`;
  const moved = await moveIntoQuarantine(folder, APP_CONFIG_FILE, dest);
  return {
    folders: [],
    issue: { kind: 'config-quarantined', quarantinedTo: moved ? dest : null, failure },
    saves: moved,
  };
}
