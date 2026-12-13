import { describe, expect, it } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { LOCK_PATH, acquireLock } from '../platform/lock';
import { FileError, wrapFolder } from '../platform/platform';
import { type ManifestFields, createDataFolder } from './create';
import { LAYOUT_DIRS, ensureLayout } from './layout';

const FIELDS: ManifestFields = {
  createdWithAppVersion: '0.2.0',
  profileName: 'Jane Doe',
  defaultDocumentLanguage: 'de',
  locale: 'de-CH',
  defaultThemeId: '01M8R9W90068460E9K0C5E11NM',
};

const rejectsWith = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ name: 'CreateFolderError', code });

describe('ensureLayout', () => {
  it('creates what is missing and reports it, leaving the rest alone', async () => {
    const folder = new InMemoryPlatform().folder('/data');
    await folder.mkdir('jobs');
    await folder.writeAtomic('jobs/keep.md', 'x');
    const created = await ensureLayout(folder);
    expect(created).not.toContain('jobs');
    expect(created).toHaveLength(LAYOUT_DIRS.length - 1);
    expect(await folder.readText('jobs/keep.md')).toBe('x');
    expect(await ensureLayout(folder)).toEqual([]);
  });
});

describe('createDataFolder', () => {
  it('uses an empty folder as it is: layout, lock and manifest', async () => {
    const platform = new InMemoryPlatform({ now: '2026-12-13T10:00:00Z' });
    const created = await createDataFolder(platform, '/home/jane/career', FIELDS);
    expect(created.root).toBe('/home/jane/career');
    expect(created.warnings).toEqual([]);
    expect(created.lock.mode).toBe('write');
    expect(await created.repository.read('manifest', {})).toEqual({
      app: 'career-aid',
      schemaVersion: 1,
      createdAt: '2026-12-13T10:00:00.000Z',
      ...FIELDS,
    });
    const folder = platform.folder('/home/jane/career');
    for (const dir of LAYOUT_DIRS) expect(await folder.kindOf(dir)).toBe('directory');
    expect(await folder.kindOf(LOCK_PATH)).toBe('file');
    expect(await folder.kindOf('.backups')).toBeNull();
  });

  it('creates a career-aid subfolder inside a folder that is not empty', async () => {
    const platform = new InMemoryPlatform();
    await platform.folder('/home/jane').writeAtomic('notes.md', 'x');
    const created = await createDataFolder(platform, '/home/jane', FIELDS);
    expect(created.root).toBe('/home/jane/career-aid');
    expect(await platform.folder('/home/jane').readText('notes.md')).toBe('x');
    expect(await created.repository.read('manifest', {})).toMatchObject(FIELDS);
  });

  it('reuses an empty career-aid subfolder, and refuses one with files in it', async () => {
    const platform = new InMemoryPlatform();
    const parent = platform.folder('/home/jane');
    await parent.writeAtomic('notes.md', 'x');
    await parent.mkdir('career-aid');
    expect((await createDataFolder(platform, '/home/jane', FIELDS)).root).toBe(
      '/home/jane/career-aid',
    );

    const other = new InMemoryPlatform();
    await other.folder('/home/jane').mkdir('career-aid');
    await other.folder('/home/jane').writeAtomic('career-aid/old.yaml', 'x');
    await rejectsWith(createDataFolder(other, '/home/jane', FIELDS), 'not-empty');
    expect(await other.folder('/home/jane').readText('career-aid/old.yaml')).toBe('x');
  });

  it('refuses a file named career-aid in the way', async () => {
    const platform = new InMemoryPlatform();
    await platform.folder('/home/jane').writeAtomic('career-aid', 'x');
    await rejectsWith(createDataFolder(platform, '/home/jane', FIELDS), 'not-a-directory');
  });

  it("refuses a place inside the app's own folders, and writes nothing there", async () => {
    const platform = new InMemoryPlatform({ appDirs: ['/opt/career-aid', '/src/career-aid'] });
    await rejectsWith(createDataFolder(platform, '/opt/career-aid/data', FIELDS), 'inside-app');
    await rejectsWith(createDataFolder(platform, '/src/career-aid', FIELDS), 'inside-app');
    expect(await platform.folder('/opt/career-aid/data').list('')).toEqual([]);
    // A sibling whose name only starts the same is fine.
    await expect(createDataFolder(platform, '/opt/career-aid-data', FIELDS)).resolves.toBeDefined();
  });

  it('checks the career-aid subfolder too, when the chosen folder holds the app', async () => {
    const platform = new InMemoryPlatform({ appDirs: ['/opt/career-aid'] });
    await platform.folder('/opt').writeAtomic('other', 'x');
    await rejectsWith(createDataFolder(platform, '/opt', FIELDS), 'inside-app');
  });

  it('warns about a git repository with a remote, and creates the folder anyway', async () => {
    const platform = new InMemoryPlatform({ gitRemoteRepos: ['/home/jane/dotfiles'] });
    const created = await createDataFolder(platform, '/home/jane/dotfiles/career', FIELDS);
    expect(created.warnings).toEqual(['git-remote']);
    expect(created.lock.mode).toBe('write');
  });

  it('refuses a folder another process locked after the check, and leaves its lock alone', async () => {
    const rival = new InMemoryPlatform({ pid: 2000 });
    // Hides the rival's lock from the emptiness check, as if it came a moment later.
    const platform = new (class extends InMemoryPlatform {
      override folder(root: string) {
        const inner = super.folder(root);
        return wrapFolder(inner, {
          list: async (dir) => (await inner.list(dir)).filter((e) => e.name !== LOCK_PATH),
        });
      }
    })();
    rival.shareFilesWith(platform);
    platform.setAlive(2000, true);
    await acquireLock(rival, rival.folder('/home/jane/career'));
    await rejectsWith(createDataFolder(platform, '/home/jane/career', FIELDS), 'locked');
    expect(await rival.folder('/home/jane/career').kindOf(LOCK_PATH)).toBe('file');
  });

  it('refuses invalid manifest fields before it touches the disk', async () => {
    const platform = new InMemoryPlatform();
    await expect(
      createDataFolder(platform, '/home/jane/career', { ...FIELDS, locale: 'xx' as 'de-CH' }),
    ).rejects.toThrow();
    expect(await platform.folder('/home/jane/career').list('')).toEqual([]);
  });

  it('releases the lock again when the manifest cannot be written', async () => {
    const platform = new (class extends InMemoryPlatform {
      override folder(root: string) {
        const inner = super.folder(root);
        return wrapFolder(inner, {
          writeAtomic: (path, text) =>
            path === 'career-aid.json'
              ? Promise.reject(new FileError('io', path))
              : inner.writeAtomic(path, text),
        });
      }
    })();
    await expect(createDataFolder(platform, '/home/jane/career', FIELDS)).rejects.toMatchObject({
      code: 'io',
    });
    expect(await platform.folder('/home/jane/career').kindOf(LOCK_PATH)).toBeNull();
  });

  it('refuses a folder that already is a data folder, so the UI can offer to open it', async () => {
    const platform = new InMemoryPlatform();
    const first = await createDataFolder(platform, '/home/jane/career', FIELDS);
    await first.lock.release();
    await rejectsWith(
      createDataFolder(platform, '/home/jane/career', FIELDS),
      'already-data-folder',
    );
    expect(await platform.folder('/home/jane/career').kindOf('career-aid')).toBeNull();
  });

  it('counts a folder holding only OS metadata files as empty', async () => {
    const platform = new InMemoryPlatform();
    await platform.folder('/home/jane/new').writeAtomic('.DS_Store', 'x');
    await platform.folder('/home/jane/new').writeAtomic('Thumbs.db', 'x');
    expect((await createDataFolder(platform, '/home/jane/new', FIELDS)).root).toBe(
      '/home/jane/new',
    );
  });

  it("returns the subfolder's git-remote warning too", async () => {
    const platform = new InMemoryPlatform({ gitRemoteRepos: ['/home/jane/career-aid'] });
    await platform.folder('/home/jane').writeAtomic('notes.md', 'x');
    expect((await createDataFolder(platform, '/home/jane', FIELDS)).warnings).toEqual([
      'git-remote',
    ]);
  });

  it('writes the manifest before the layout, so a failed layout leaves a folder that opens', async () => {
    const platform = new (class extends InMemoryPlatform {
      override folder(root: string) {
        const inner = super.folder(root);
        return wrapFolder(inner, {
          mkdir: (dir) =>
            dir === 'jobs' ? Promise.reject(new FileError('io', dir)) : inner.mkdir(dir),
        });
      }
    })();
    await expect(createDataFolder(platform, '/home/jane/career', FIELDS)).rejects.toMatchObject({
      code: 'io',
    });
    const folder = platform.folder('/home/jane/career');
    expect(await folder.kindOf('career-aid.json')).toBe('file');
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
  });
});
