// The app's own config (spec §4 "First run" step 5, decision 0039): the data folders it knows,
// each with its display name, when it was last opened and whether the sync note was shown. It
// lives in `app-config.json` in the OS's app-config folder (`Platform.appConfigDir`), never in a
// data folder. A broken file is moved to that folder's `.quarantine/`, never written over; a file
// from a newer app is read as far as it fits and never written. No config problem stops the app.
import { z } from 'zod';

import { jsonText } from '../json';
import {
  type DataFolder,
  FileError,
  type FileErrorCode,
  type Platform,
} from '../platform/platform';
import { createSerial } from '../platform/serial';
import type { SyncService } from '../platform/sync';
import { RepositoryError, readWith } from '../repository/repository';
import { ISODateTime, Text } from '../schema/shared';
import {
  type Failure,
  describeFailure,
  failureIssues,
  quarantineOne,
} from '../validation/quarantine';

export const APP_CONFIG_FILE = 'app-config.json';

/** The config format this app writes, independent of the data folders' `schemaVersion`. */
export const APP_CONFIG_VERSION = 1;

/** POSIX (`/…`), a Windows drive (`C:\…`) or a UNC share (`\\server\…`). */
const AbsolutePath = z
  .string()
  .regex(/^(?:\/|[A-Za-z]:[\\/]|\\\\[^\\])/, 'Expected an absolute path');

/**
 * The workspace accent stripe's colours (design tokens `workspace.*`, decision 0044), in the order
 * a new folder gets them: indigo, the app's own accent, first.
 */
export const WORKSPACE_ACCENTS = [
  'indigo',
  'teal',
  'graphite',
  'plum',
  'ochre',
  'rose',
  'sky',
  'olive',
] as const;
export const WorkspaceAccent = z.enum(WORKSPACE_ACCENTS);
export type WorkspaceAccent = z.infer<typeof WorkspaceAccent>;

export const KnownFolder = z.strictObject({
  /** The data folder's absolute path, as it was opened; compared exactly. */
  path: AbsolutePath,
  /** The manifest's `profileName` when it was last opened. */
  displayName: Text,
  lastOpenedAt: ISODateTime,
  /** When the one-time sync-folder note was shown (spec §4 "Sync clients"). */
  syncNoteShownAt: ISODateTime.optional(),
  /** Its accent stripe colour, given on its first open; absent in entries saved before M1.16a. */
  accent: WorkspaceAccent.optional(),
});
export type KnownFolder = z.infer<typeof KnownFolder>;

export const AppConfig = z.strictObject({
  app: z.literal('career-aid'),
  schemaVersion: z.literal(APP_CONFIG_VERSION),
  folders: z.array(KnownFolder),
});
export type AppConfig = z.infer<typeof AppConfig>;

/** What a newer app's config is read for: its version, then each folder as far as it fits. */
const NewerHead = z.looseObject({
  app: z.literal('career-aid'),
  schemaVersion: z.int(),
  folders: z.array(z.unknown()).catch([]),
});
/** A plain object drops the fields a newer app added. */
const NewerFolder = z.object(KnownFolder.shape);

export type AppConfigIssue =
  /**
   * The file didn't parse or fit, and the list starts empty. `quarantinedTo` is its new path in
   * the config folder, or null if it couldn't be moved (a folder in its place, a file another
   * program holds); then nothing is saved this run.
   */
  | { kind: 'config-quarantined'; quarantinedTo: string | null; failure: Failure }
  /** The file couldn't be read (a disk error, a link out of the folder): left alone, not saved. */
  | { kind: 'config-unreadable'; code: FileErrorCode }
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
  /** The folder's accent colour, or for a folder without one, the colour its next open gives it. */
  accentFor(path: string): WorkspaceAccent;
  /**
   * Remember that the folder at `path` was opened now, under this display name. A folder without
   * an accent gets `accent` (the one its open showed), else `accentFor(path)`.
   */
  recordOpen(path: string, displayName: string, accent?: WorkspaceAccent): Promise<void>;
  /** Forget a folder; its files are never touched. False if it wasn't listed. */
  remove(path: string): Promise<boolean>;
  /** The sync service to warn about once, or null: outside a sync folder, or already shown. */
  syncNote(path: string): Promise<SyncService | null>;
  /** Record that the sync note for a listed folder was shown. */
  markSyncNoteShown(path: string): Promise<void>;
}

type Loaded = { folders: KnownFolder[]; issue: AppConfigIssue | null; saves: boolean };

/** Read the app's config from `platform.appConfigDir()`; a missing file is an empty list. */
export async function loadAppConfig(
  platform: Pick<Platform, 'appConfigDir' | 'folder' | 'now' | 'inspectLocation'>,
): Promise<AppConfigStore> {
  const folder = platform.folder(platform.appConfigDir());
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

  /** The colour the fewest folders use; the palette's order breaks a tie. */
  const accentFor = (path: string): WorkspaceAccent => {
    const own = folders.find((f) => f.path === path)?.accent;
    if (own) return own;
    const uses = (accent: WorkspaceAccent) => folders.filter((f) => f.accent === accent).length;
    return WORKSPACE_ACCENTS.reduce((best, accent) => (uses(accent) < uses(best) ? accent : best));
  };

  const sorted = () =>
    [...folders].sort((a, b) => Date.parse(b.lastOpenedAt) - Date.parse(a.lastOpenedAt));

  return {
    issue: loaded.issue,
    saves: loaded.saves,
    folders: sorted,
    lastOpened: () => sorted()[0] ?? null,
    accentFor,
    recordOpen: async (path, displayName, accent) => {
      const entry = KnownFolder.parse({
        path,
        displayName,
        lastOpenedAt: platform.now().toISOString(),
      });
      // The old entry's `syncNoteShownAt` and accent stay; everything else is the new entry's.
      await change((current) => [
        ...current.filter((f) => f.path !== path),
        { accent: accent ?? accentFor(path), ...current.find((f) => f.path === path), ...entry },
      ]);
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
  let value: unknown;
  try {
    value = await readWith(folder, APP_CONFIG_FILE, z.unknown());
  } catch (error) {
    if (error instanceof RepositoryError) {
      // No folder or no file yet: the first run.
      if (error.code === 'not-found') return { folders: [], issue: null, saves: true };
      return quarantine(platform, folder, describeFailure(error));
    }
    if (error instanceof FileError) {
      return { folders: [], issue: { kind: 'config-unreadable', code: error.code }, saves: false };
    }
    throw error;
  }

  const head = NewerHead.safeParse(value);
  if (head.success && head.data.schemaVersion > APP_CONFIG_VERSION) {
    return {
      folders: head.data.folders.flatMap((item) => {
        const parsed = NewerFolder.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      }),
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
    issues: failureIssues(config.error.issues),
  });
}

/** Move the broken file aside; if it can't be moved, keep it and save nothing this run. */
async function quarantine(
  platform: Pick<Platform, 'now'>,
  folder: DataFolder,
  failure: Failure,
): Promise<Loaded> {
  const quarantinedTo = await quarantineOne(folder, APP_CONFIG_FILE, platform.now());
  return {
    folders: [],
    issue: { kind: 'config-quarantined', quarantinedTo, failure },
    saves: quarantinedTo !== null,
  };
}
