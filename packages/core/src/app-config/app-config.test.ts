import { describe, expect, it } from 'vitest';

import { jsonText } from '../json';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { type DataFolder, FileError, wrapFolder } from '../platform/platform';
import {
  APP_CONFIG_FILE,
  APP_CONFIG_VERSION,
  AppConfig,
  WORKSPACE_ACCENTS,
  loadAppConfig,
} from './app-config';

const CONFIG_DIR = '/config/career-aid';

const newPlatform = () => new InMemoryPlatform({ now: '2026-12-19T10:00:00Z' });
const configFolder = (platform: InMemoryPlatform) => platform.folder(CONFIG_DIR);

/** The platform, with some of its folder's methods replaced. */
const failing = (platform: InMemoryPlatform, overrides: Partial<DataFolder>) => ({
  appConfigDir: () => platform.appConfigDir(),
  now: () => platform.now(),
  inspectLocation: (path: string) => platform.inspectLocation(path),
  folder: (root: string) => wrapFolder(platform.folder(root), overrides),
});

async function savedConfig(platform: InMemoryPlatform): Promise<AppConfig> {
  return AppConfig.parse(JSON.parse(await configFolder(platform).readText(APP_CONFIG_FILE)));
}

describe('loadAppConfig', () => {
  it('starts empty without a config file, and writes nothing until something changes', async () => {
    const platform = newPlatform();
    const config = await loadAppConfig(platform);
    expect(config.folders()).toEqual([]);
    expect(config.lastOpened()).toBeNull();
    expect(config.issue).toBeNull();
    expect(await configFolder(platform).kindOf(APP_CONFIG_FILE)).toBeNull();
  });

  it('records an open with display name and time, and lists the newest first', async () => {
    const platform = newPlatform();
    const config = await loadAppConfig(platform);
    await config.recordOpen('/home/jane/career-aid', 'Jane Doe');
    platform.advance(60_000);
    await config.recordOpen('/home/jane/friend', 'Max Muster');

    expect(config.folders().map((f) => f.path)).toEqual([
      '/home/jane/friend',
      '/home/jane/career-aid',
    ]);
    expect(config.lastOpened()).toEqual({
      path: '/home/jane/friend',
      displayName: 'Max Muster',
      lastOpenedAt: '2026-12-19T10:01:00.000Z',
      accent: 'teal',
    });
    const saved = await savedConfig(platform);
    expect(saved.schemaVersion).toBe(APP_CONFIG_VERSION);
    expect(saved.folders).toHaveLength(2);

    // A second open updates the entry in place and takes the new display name.
    platform.advance(60_000);
    await config.recordOpen('/home/jane/career-aid', 'Jane D.');
    expect(config.folders()).toHaveLength(2);
    expect(config.lastOpened()).toMatchObject({
      path: '/home/jane/career-aid',
      displayName: 'Jane D.',
    });
  });

  it('gives each new folder the accent the fewest folders use, and keeps it', async () => {
    const platform = newPlatform();
    const config = await loadAppConfig(platform);
    // The palette's order decides a tie: indigo first.
    expect(config.accentFor('/a')).toBe('indigo');
    await config.recordOpen('/a', 'A');
    platform.advance(1_000);
    await config.recordOpen('/b', 'B');
    expect(config.folders().map((f) => f.accent)).toEqual(['teal', 'indigo']);
    // Opened again, a folder keeps its colour.
    await config.recordOpen('/a', 'A');
    expect(config.accentFor('/a')).toBe('indigo');
    // Forgetting a folder frees its colour for the next new one.
    await config.remove('/a');
    expect(config.accentFor('/c')).toBe('indigo');
    for (const path of ['/c', '/d', '/e', '/f', '/g', '/h', '/i']) {
      await config.recordOpen(path, path);
    }
    expect(new Set(config.folders().map((f) => f.accent)).size).toBe(WORKSPACE_ACCENTS.length);
    // All eight used once: the ninth starts over.
    expect(config.accentFor('/j')).toBe('indigo');
  });

  it('gives an entry saved without an accent one on its next open', async () => {
    const platform = newPlatform();
    await configFolder(platform).mkdir('');
    await configFolder(platform).writeAtomic(
      APP_CONFIG_FILE,
      jsonText({
        app: 'career-aid',
        schemaVersion: APP_CONFIG_VERSION,
        folders: [
          { path: '/a', displayName: 'A', lastOpenedAt: '2026-12-18T10:00:00.000Z' },
          {
            path: '/b',
            displayName: 'B',
            lastOpenedAt: '2026-12-18T09:00:00.000Z',
            accent: 'indigo',
          },
        ],
      }),
    );
    const config = await loadAppConfig(platform);
    expect(config.issue).toBeNull();
    expect(config.accentFor('/a')).toBe('teal');
    await config.recordOpen('/a', 'A');
    expect((await savedConfig(platform)).folders.find((f) => f.path === '/a')?.accent).toBe('teal');
  });

  it('reads what it wrote', async () => {
    const platform = newPlatform();
    const first = await loadAppConfig(platform);
    await first.recordOpen('/home/jane/career-aid', 'Jane Doe');
    const again = await loadAppConfig(platform);
    expect(again.folders()).toEqual(first.folders());
    expect(again.issue).toBeNull();
  });

  it('creates a missing config folder on the first write', async () => {
    const platform = newPlatform();
    const config = await loadAppConfig(platform);
    await config.recordOpen('/data', 'Jane Doe');
    expect(await platform.folder('/').kindOf('config/career-aid/app-config.json')).toBe('file');
  });

  it('removes a folder from the list only, and says whether it was listed', async () => {
    const platform = newPlatform();
    const data = platform.folder('/data');
    await data.writeAtomic('career-aid.json', '{}\n');
    const config = await loadAppConfig(platform);
    await config.recordOpen('/data', 'Jane Doe');

    expect(await config.remove('/data')).toBe(true);
    expect(await config.remove('/data')).toBe(false);
    expect(config.folders()).toEqual([]);
    expect((await savedConfig(platform)).folders).toEqual([]);
    expect(await data.readText('career-aid.json')).toBe('{}\n');
  });

  it('compares paths exactly', async () => {
    const config = await loadAppConfig(newPlatform());
    await config.recordOpen('/data', 'A');
    await config.recordOpen('/Data', 'B');
    expect(config.folders()).toHaveLength(2);
  });

  it('refuses a relative path or an empty display name', async () => {
    const config = await loadAppConfig(newPlatform());
    await expect(config.recordOpen('data', 'Jane')).rejects.toThrow();
    await expect(config.recordOpen('/data', '  ')).rejects.toThrow();
    expect(config.folders()).toEqual([]);
  });

  it('keeps the list as it was when a write fails', async () => {
    const platform = newPlatform();
    const config = await loadAppConfig(
      failing(platform, { writeAtomic: (path) => Promise.reject(new FileError('io', path)) }),
    );
    await expect(config.recordOpen('/data', 'Jane Doe')).rejects.toMatchObject({ code: 'io' });
    expect(config.folders()).toEqual([]);
  });

  it('runs changes one after another', async () => {
    const platform = newPlatform();
    const config = await loadAppConfig(platform);
    await Promise.all([
      config.recordOpen('/a', 'A'),
      config.recordOpen('/b', 'B'),
      config.recordOpen('/c', 'C'),
    ]);
    expect((await savedConfig(platform)).folders.map((f) => f.path).sort()).toEqual([
      '/a',
      '/b',
      '/c',
    ]);
  });

  describe('a broken config file', () => {
    it.each([
      ['not JSON', '{ nope', 'parse'],
      [
        'the wrong shape',
        jsonText({ app: 'career-aid', schemaVersion: 1, folders: [{}] }),
        'schema',
      ],
      ['no version', jsonText({ folders: [] }), 'schema'],
    ])('is quarantined, never overwritten: %s', async (_, text, code) => {
      const platform = newPlatform();
      await configFolder(platform).writeAtomic(APP_CONFIG_FILE, text);

      const config = await loadAppConfig(platform);
      expect(config.folders()).toEqual([]);
      expect(config.issue).toMatchObject({
        kind: 'config-quarantined',
        quarantinedTo: `.quarantine/2026-12-19T100000Z/${APP_CONFIG_FILE}`,
        failure: { code },
      });
      expect(
        await configFolder(platform).readText(`.quarantine/2026-12-19T100000Z/${APP_CONFIG_FILE}`),
      ).toBe(text);
      expect(await configFolder(platform).kindOf(APP_CONFIG_FILE)).toBeNull();

      await config.recordOpen('/data', 'Jane Doe');
      expect((await savedConfig(platform)).folders).toHaveLength(1);
    });

    it('is quarantined when it is not UTF-8', async () => {
      const platform = newPlatform();
      await configFolder(platform).writeAtomicBytes(APP_CONFIG_FILE, new Uint8Array([0xff, 0xfe]));
      const config = await loadAppConfig(platform);
      expect(config.issue).toMatchObject({
        kind: 'config-quarantined',
        failure: { code: 'parse' },
      });
      expect(config.saves).toBe(true);
    });

    it('is left alone when a folder stands in its place, and nothing is saved', async () => {
      const platform = newPlatform();
      await configFolder(platform).mkdir(APP_CONFIG_FILE);
      const config = await loadAppConfig(platform);
      expect(config.issue).toMatchObject({ kind: 'config-quarantined', quarantinedTo: null });
      expect(config.saves).toBe(false);
      await config.recordOpen('/data', 'Jane Doe');
      expect(await configFolder(platform).kindOf(APP_CONFIG_FILE)).toBe('directory');
    });

    it('uses a new quarantine folder for a second broken file in the same second', async () => {
      const platform = newPlatform();
      await configFolder(platform).writeAtomic(APP_CONFIG_FILE, '{');
      await loadAppConfig(platform);
      await configFolder(platform).writeAtomic(APP_CONFIG_FILE, '[');
      const config = await loadAppConfig(platform);
      expect(config.issue).toMatchObject({
        quarantinedTo: `.quarantine/2026-12-19T100000Z-2/${APP_CONFIG_FILE}`,
      });
    });

    it('that cannot be moved stays where it is, and is not written over', async () => {
      const platform = newPlatform();
      await configFolder(platform).writeAtomic(APP_CONFIG_FILE, '{');
      const config = await loadAppConfig(
        failing(platform, {
          moveToQuarantine: (path) => Promise.reject(new FileError('io', path)),
        }),
      );
      expect(config.issue).toMatchObject({ kind: 'config-quarantined', quarantinedTo: null });
      expect(config.saves).toBe(false);
      await config.recordOpen('/data', 'Jane Doe');
      expect(config.folders()).toHaveLength(1);
      expect(await configFolder(platform).readText(APP_CONFIG_FILE)).toBe('{');
    });
  });

  it('leaves a file it cannot read alone, and saves nothing', async () => {
    const platform = newPlatform();
    await configFolder(platform).writeAtomic(APP_CONFIG_FILE, jsonText({}));
    const config = await loadAppConfig(
      failing(platform, { readText: (path) => Promise.reject(new FileError('io', path)) }),
    );
    expect(config.issue).toEqual({ kind: 'config-unreadable', code: 'io' });
    expect(config.saves).toBe(false);
    await config.recordOpen('/data', 'Jane Doe');
    expect(await configFolder(platform).readText(APP_CONFIG_FILE)).toBe(jsonText({}));
  });

  describe('a config from a newer app', () => {
    const newer = (folders: unknown) =>
      jsonText({ app: 'career-aid', schemaVersion: APP_CONFIG_VERSION + 1, folders, theme: 'x' });

    it('is read as far as it fits and never written', async () => {
      const platform = newPlatform();
      const text = newer([
        {
          path: '/data',
          displayName: 'Jane Doe',
          lastOpenedAt: '2026-12-18T09:00:00Z',
          pinned: true,
        },
        { path: 'relative', displayName: 'Bad', lastOpenedAt: '2026-12-18T09:00:00Z' },
      ]);
      await configFolder(platform).writeAtomic(APP_CONFIG_FILE, text);

      const config = await loadAppConfig(platform);
      expect(config.issue).toEqual({
        kind: 'config-newer',
        found: APP_CONFIG_VERSION + 1,
        supported: APP_CONFIG_VERSION,
      });
      expect(config.saves).toBe(false);
      expect(config.folders()).toEqual([
        { path: '/data', displayName: 'Jane Doe', lastOpenedAt: '2026-12-18T09:00:00Z' },
      ]);

      await config.recordOpen('/other', 'Max');
      await config.markSyncNoteShown('/data');
      expect(config.folders()).toHaveLength(2);
      expect(await configFolder(platform).readText(APP_CONFIG_FILE)).toBe(text);
    });

    it('with an unreadable folder list counts as empty', async () => {
      const platform = newPlatform();
      await configFolder(platform).writeAtomic(APP_CONFIG_FILE, newer('nope'));
      const config = await loadAppConfig(platform);
      expect(config.folders()).toEqual([]);
      expect(config.issue).toMatchObject({ kind: 'config-newer' });
    });
  });

  describe('the sync note', () => {
    it('is due once per folder inside a sync folder, and never outside one', async () => {
      const platform = newPlatform();
      const config = await loadAppConfig(platform);
      const synced = '/home/jane/Dropbox/career-aid';
      await config.recordOpen(synced, 'Jane Doe');
      await config.recordOpen('/home/jane/career-aid', 'Jane Doe');

      expect(await config.syncNote(synced)).toBe('dropbox');
      expect(await config.syncNote('/home/jane/career-aid')).toBeNull();

      platform.advance(1000);
      await config.markSyncNoteShown(synced);
      expect(await config.syncNote(synced)).toBeNull();
      expect(config.folders().find((f) => f.path === synced)?.syncNoteShownAt).toBe(
        '2026-12-19T10:00:01.000Z',
      );

      // Shown stays shown after the next open and in the saved file.
      await config.recordOpen(synced, 'Jane Doe');
      expect(await (await loadAppConfig(platform)).syncNote(synced)).toBeNull();
    });

    it('is due inside a OneDrive folder the platform names, whatever its name', async () => {
      const platform = new InMemoryPlatform({ oneDriveRoots: ['/home/jane/Work Files'] });
      const config = await loadAppConfig(platform);
      expect(await config.syncNote('/home/jane/Work Files/career-aid')).toBe('onedrive');
      expect(await config.syncNote('/home/jane/Work Files 2/career-aid')).toBeNull();
    });

    it('is due for a folder not yet listed, and marking it does nothing then', async () => {
      const config = await loadAppConfig(newPlatform());
      expect(await config.syncNote('/home/jane/Dropbox/new')).toBe('dropbox');
      await config.markSyncNoteShown('/home/jane/Dropbox/new');
      expect(config.folders()).toEqual([]);
    });
  });
});
