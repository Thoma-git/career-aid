import { describe, expect, it } from 'vitest';

import { InMemoryPlatform } from './in-memory-platform';
import { LOCK_PATH, LockFile, acquireLock, takeOverLock } from './lock';
import { type DataFolder, FileError } from './platform';

const ROOT = '/data';
const OTHER_START = '2025-12-31T08:00:00.000Z';

function setup() {
  const platform = new InMemoryPlatform({ pid: 100, hostname: 'laptop' });
  return { platform, folder: platform.folder(ROOT) };
}

const lockText = (holder: Partial<LockFile> = {}) =>
  `${JSON.stringify({ app: 'career-aid', pid: 200, hostname: 'laptop', startedAt: OTHER_START, ...holder }, null, 2)}\n`;

describe('acquireLock', () => {
  it('creates .lock with pid, hostname and start time, and writes through it', async () => {
    const { platform, folder } = setup();
    const lock = await acquireLock(platform, folder);
    expect(lock.mode).toBe('write');
    const written = LockFile.parse(JSON.parse(await folder.readText(LOCK_PATH)));
    expect(written).toEqual({
      app: 'career-aid',
      pid: 100,
      hostname: 'laptop',
      startedAt: '2026-01-01T00:00:00.000Z',
    });
    await lock.folder.writeAtomic('notes.md', 'x');
    expect(await folder.readText('notes.md')).toBe('x');
  });

  it('opens read-only while a live process on this computer holds the lock', async () => {
    const { platform, folder } = setup();
    platform.setAlive(200, true);
    await folder.createExclusive(LOCK_PATH, lockText());
    const lock = await acquireLock(platform, folder);
    expect(lock).toMatchObject({
      mode: 'read-only',
      reason: { kind: 'held-here', holder: { pid: 200, startedAt: OTHER_START } },
    });
    expect(await lock.folder.readText(LOCK_PATH)).toBe(lockText());
    await expect(lock.folder.writeAtomic('notes.md', 'x')).rejects.toMatchObject({
      code: 'read-only',
    });
    await expect(lock.folder.mkdir('jobs')).rejects.toMatchObject({ code: 'read-only' });
    await expect(lock.folder.createExclusive('a', '')).rejects.toMatchObject({
      code: 'read-only',
    });
    await expect(lock.folder.removeIfUnchanged(LOCK_PATH, lockText())).rejects.toMatchObject({
      code: 'read-only',
    });
    expect(await folder.kindOf('notes.md')).toBeNull();
  });

  it('opens read-only while another computer holds the lock, alive or not', async () => {
    const { platform, folder } = setup();
    await folder.createExclusive(LOCK_PATH, lockText({ hostname: 'desktop' }));
    const lock = await acquireLock(platform, folder);
    expect(lock).toMatchObject({
      mode: 'read-only',
      reason: { kind: 'held-elsewhere', holder: { hostname: 'desktop' } },
    });
  });

  it('compares host names without case, as the OS does', async () => {
    const { platform, folder } = setup();
    platform.setAlive(200, true);
    await folder.createExclusive(LOCK_PATH, lockText({ hostname: 'LAPTOP' }));
    expect(await acquireLock(platform, folder)).toMatchObject({ reason: { kind: 'held-here' } });
  });

  it('clears a lock whose process is gone and reports it for the log', async () => {
    const { platform, folder } = setup();
    await folder.createExclusive(LOCK_PATH, lockText());
    const lock = await acquireLock(platform, folder);
    expect(lock).toMatchObject({
      mode: 'write',
      cleared: { why: 'dead-process', holder: { pid: 200 } },
    });
    expect(LockFile.parse(JSON.parse(await folder.readText(LOCK_PATH))).pid).toBe(100);
  });

  it('clears a lock with our own pid from an earlier run', async () => {
    const { platform, folder } = setup();
    await folder.createExclusive(LOCK_PATH, lockText({ pid: 100 }));
    expect(await acquireLock(platform, folder)).toMatchObject({
      mode: 'write',
      cleared: { why: 'dead-process', holder: { pid: 100 } },
    });
  });

  it.each(['', '{"app":"career-aid"', '{"app":"other","pid":1}', '[]', 'null'])(
    'clears an unreadable lock %j as stale',
    async (text) => {
      const { platform, folder } = setup();
      await folder.createExclusive(LOCK_PATH, text);
      expect(await acquireLock(platform, folder)).toMatchObject({
        mode: 'write',
        cleared: { why: 'unreadable', holder: null },
      });
    },
  );

  it('refuses to take the lock twice in one process', async () => {
    const { platform, folder } = setup();
    await acquireLock(platform, folder);
    await expect(acquireLock(platform, folder)).rejects.toThrow(/already/);
  });

  it('gives the lock to one of two processes that start together', async () => {
    const platform = new InMemoryPlatform({ pid: 100, hostname: 'laptop' });
    const other = new InMemoryPlatform({ pid: 200, hostname: 'laptop' });
    other.shareFilesWith(platform);
    platform.setAlive(200, true);
    other.setAlive(100, true);
    const results = await Promise.all([
      acquireLock(platform, platform.folder(ROOT)),
      acquireLock(other, other.folder(ROOT)),
    ]);
    expect(results.map((r) => r.mode).sort()).toEqual(['read-only', 'write']);
  });
  it('tries again when the lock goes away between create and read, and gives up on one that keeps changing', async () => {
    const { platform, folder } = setup();
    let vanish = 1;
    const flaky: DataFolder = {
      root: folder.root,
      readText: (path) => folder.readText(path),
      list: (dir) => folder.list(dir),
      kindOf: (path) => folder.kindOf(path),
      writeAtomic: (path, text) => folder.writeAtomic(path, text),
      mkdir: (dir) => folder.mkdir(dir),
      removeIfUnchanged: (path, text) => folder.removeIfUnchanged(path, text),
      async createExclusive(path, text) {
        if (vanish-- > 0) throw new FileError('exists', path);
        return folder.createExclusive(path, text);
      },
    };
    const lock = await acquireLock(platform, flaky);
    expect(lock.mode).toBe('write');
    expect(await lock.folder.list('')).toEqual([{ name: LOCK_PATH, kind: 'file' }]);
    expect(await lock.folder.kindOf(LOCK_PATH)).toBe('file');
    if (lock.mode === 'write') await lock.release();
    vanish = Infinity;
    await expect(acquireLock(platform, flaky)).rejects.toMatchObject({ code: 'io' });
  });
});

describe('release', () => {
  it('removes the lock and stops writes through the folder', async () => {
    const { platform, folder } = setup();
    const lock = await acquireLock(platform, folder);
    if (lock.mode !== 'write') throw new Error('expected the lock');
    expect(await lock.release()).toBe(true);
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
    await expect(lock.folder.writeAtomic('a.md', 'x')).rejects.toMatchObject({
      code: 'read-only',
    });
    expect(await lock.release()).toBe(false);
  });

  it('leaves a lock that someone else took over in place', async () => {
    const { platform, folder } = setup();
    const lock = await acquireLock(platform, folder);
    if (lock.mode !== 'write') throw new Error('expected the lock');
    await folder.writeAtomic(LOCK_PATH, lockText());
    expect(await lock.release()).toBe(false);
    expect(await folder.readText(LOCK_PATH)).toBe(lockText());
  });
});

describe('takeOverLock', () => {
  it('replaces the lock it was shown and reports the old holder', async () => {
    const { platform, folder } = setup();
    platform.setAlive(200, true);
    await folder.createExclusive(LOCK_PATH, lockText());
    const shown = await acquireLock(platform, folder);
    if (shown.mode !== 'read-only') throw new Error('expected read-only');
    const lock = await takeOverLock(platform, folder, shown.reason);
    expect(lock).toMatchObject({
      mode: 'write',
      cleared: { why: 'taken-over', holder: { pid: 200 } },
    });
    expect(LockFile.parse(JSON.parse(await folder.readText(LOCK_PATH))).pid).toBe(100);
  });

  it('does not take a lock that changed since it was shown', async () => {
    const { platform, folder } = setup();
    platform.setAlive(200, true);
    platform.setAlive(300, true);
    await folder.createExclusive(LOCK_PATH, lockText());
    const shown = await acquireLock(platform, folder);
    if (shown.mode !== 'read-only') throw new Error('expected read-only');
    await folder.writeAtomic(LOCK_PATH, lockText({ pid: 300 }));
    expect(await takeOverLock(platform, folder, shown.reason)).toMatchObject({
      mode: 'read-only',
      reason: { holder: { pid: 300 } },
    });
  });
});
