import { strToU8, unzipSync, zipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { acquireLock } from '../platform/lock';
import { type DataFolder, FileError, wrapFolder } from '../platform/platform';
import { type Backups, createBackups, isBackedUp } from './backups';

const ROOT = '/data';
const DAY = 86_400_000;
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

let platform: InMemoryPlatform;
let folder: DataFolder;
let backups: Backups;

async function seed(files: Record<string, string | Uint8Array>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    if (path.includes('/')) await folder.mkdir(path.slice(0, path.lastIndexOf('/')));
    await folder.writeAtomicBytes(path, typeof content === 'string' ? strToU8(content) : content);
  }
}

async function zipContents(name: string): Promise<Record<string, string>> {
  const entries = unzipSync(await folder.readBytes(`.backups/${name}`));
  return Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, text(v)]));
}

beforeEach(async () => {
  platform = new InMemoryPlatform({ now: '2026-03-04T05:06:07.890Z' });
  folder = platform.folder(ROOT);
  backups = createBackups(platform, folder);
  await seed({ 'career-aid.json': '{}\n', 'profile/profile.yaml': 'name: Jane\n' });
});

describe('isBackedUp', () => {
  it.each([
    ['profile/profile.yaml', true],
    ['jobs/.lock', true],
    ['.gitignore', true],
    ['.lock', false],
    ['.git/config', false],
    ['.backups/a.zip', false],
    ['.quarantine/2026/reason.json', false],
    ['profile/profile.yaml.tmp-01J00000000000000000000000', false],
    ['jobs/x.tmp-01J00000000000000000000000/job.yaml', false],
    ['profile/profile.yaml.tmp-old', true],
    ['.LOCK', false],
    ['.Backups/a.zip', false],
  ])('%s → %s', (path, expected) => {
    expect(isBackedUp(path)).toBe(expected);
  });
});

describe('backupNow', () => {
  it('zips every file into .backups/, named by time and reason', async () => {
    await seed({ 'profile/photo.jpg': new Uint8Array([0xff, 0xd8, 0x00]) });
    const result = await backups.backupNow('before-migration');
    expect(result.backup.name).toBe('2026-03-04T050607Z-before-migration.zip');
    expect(result.files).toEqual(['career-aid.json', 'profile/photo.jpg', 'profile/profile.yaml']);
    expect(result.skipped).toEqual([]);
    const entries = unzipSync(await folder.readBytes(`.backups/${result.backup.name}`));
    expect(Object.keys(entries).sort()).toEqual(result.files);
    expect(entries['profile/photo.jpg']).toEqual(new Uint8Array([0xff, 0xd8, 0x00]));
    expect(text(entries['profile/profile.yaml'] ?? new Uint8Array())).toBe('name: Jane\n');
  });

  it('leaves out the lock, history, backups, quarantine and temp files', async () => {
    await seed({
      '.git/HEAD': 'ref\n',
      '.quarantine/x/reason.json': '{}',
      'profile/profile.yaml.tmp-01J00000000000000000000000': 'half',
    });
    await acquireLock(platform, folder);
    const first = await backups.backupNow('daily');
    platform.advance(1000);
    const second = await backups.backupNow('daily');
    expect(Object.keys(await zipContents(second.backup.name)).sort()).toEqual([
      'career-aid.json',
      'profile/profile.yaml',
    ]);
    expect(first.files).toEqual(second.files);
  });

  it('adds a counter when a backup with the same second and reason exists', async () => {
    const a = await backups.backupNow('before-restore');
    const b = await backups.backupNow('before-restore');
    expect([a.backup.name, b.backup.name]).toEqual([
      '2026-03-04T050607Z-before-restore.zip',
      '2026-03-04T050607Z-before-restore-2.zip',
    ]);
    expect((await backups.list()).map((x) => x.name)).toEqual([b.backup.name, a.backup.name]);
  });

  it('prunes old backups after each new one', async () => {
    for (let i = 0; i < 40; i++) {
      await backups.backupNow('daily');
      platform.advance(DAY);
    }
    const last = await backups.backupNow('daily');
    expect(last.pruned).toEqual({ removed: ['2026-03-08T050607Z-daily.zip'], failed: [] });
    expect(await backups.list()).toHaveLength(14 + 4);
  });

  it('ignores other files in .backups/ and never removes them', async () => {
    await seed({ '.backups/notes.md': 'mine', '.backups/2020-01-01T000000Z-manual.zip': 'x' });
    for (let i = 0; i < 30; i++) {
      await backups.backupNow('daily');
      platform.advance(DAY);
    }
    expect(await folder.readText('.backups/notes.md')).toBe('mine');
    expect(await folder.kindOf('.backups/2020-01-01T000000Z-manual.zip')).toBe('file');
  });

  it('fails with read-only, and writes nothing, in a folder opened read-only', async () => {
    const other = new InMemoryPlatform({ pid: 2000 });
    other.shareFilesWith(platform);
    await acquireLock(other, other.folder(ROOT));
    platform.setAlive(2000, true);
    const lock = await acquireLock(platform, folder);
    expect(lock.mode).toBe('read-only');
    const readOnly = createBackups(platform, lock.folder);
    await expect(readOnly.backupNow('daily')).rejects.toMatchObject({ code: 'read-only' });
    expect(await folder.kindOf('.backups')).toBeNull();
  });
});

describe('backupNow under stress', () => {
  it('keeps the zip it just made, even when the clock went back', async () => {
    platform.advance(DAY);
    for (let i = 0; i < 5; i++) await backups.backupNow('before-migration');
    const earlier = new InMemoryPlatform({ now: '2026-03-01T00:00:00Z' });
    earlier.shareFilesWith(platform);
    const result = await createBackups(earlier, earlier.folder(ROOT)).backupNow('before-restore');
    expect(result.pruned.removed).toEqual([]);
    expect(await folder.kindOf(`.backups/${result.backup.name}`)).toBe('file');
  });

  it('reports an old zip it cannot remove instead of failing the new backup', async () => {
    const stuck = wrapFolder(folder, {
      removeBackup: (path) => Promise.reject(new FileError('io', path)),
    });
    const tight = createBackups(platform, stuck, { days: 1, weeks: 1, beforeOps: 1 });
    await tight.backupNow('before-migration');
    platform.advance(1000);
    const result = await tight.backupNow('before-migration');
    expect(result.pruned).toEqual({
      removed: [],
      failed: ['2026-03-04T050607Z-before-migration.zip'],
    });
    expect(await tight.list()).toHaveLength(2);
  });

  it('skips a folder that disappears while the backup runs', async () => {
    await seed({ 'jobs/a/job.yaml': 'a', 'jobs/b/job.yaml': 'b' });
    const racing = wrapFolder(folder, {
      list: (dir) =>
        dir === 'jobs/a' ? Promise.reject(new FileError('not-found', dir)) : folder.list(dir),
      readBytes: (path) =>
        path === 'jobs/b/job.yaml'
          ? Promise.reject(new FileError('not-a-directory', path))
          : folder.readBytes(path),
    });
    const result = await createBackups(platform, racing).backupNow('daily');
    expect(result.skipped).toEqual(['jobs/a', 'jobs/b/job.yaml']);
    expect(result.files).toEqual(['career-aid.json', 'profile/profile.yaml']);
  });

  it('runs one operation at a time, so two at once never share a name', async () => {
    const [a, b] = await Promise.all([backups.ensureDaily(), backups.ensureDaily()]);
    expect([a?.backup.name, b]).toEqual(['2026-03-04T050607Z-daily.zip', null]);
    const [c, d] = await Promise.all([
      backups.backupNow('before-restore'),
      backups.backupNow('before-restore'),
    ]);
    expect(new Set([c.backup.name, d.backup.name]).size).toBe(2);
    expect(await backups.list()).toHaveLength(3);
  });

  it('refuses a .backups that is not a folder', async () => {
    await seed({ '.backups': 'not a folder' });
    await expect(backups.backupNow('daily')).rejects.toMatchObject({ code: 'not-a-directory' });
  });
});

describe('ensureDaily', () => {
  it('makes one daily backup per UTC day', async () => {
    expect((await backups.ensureDaily())?.backup.reason).toBe('daily');
    platform.advance(DAY / 2); // 17:06 UTC, still 4 March
    expect(await backups.ensureDaily()).toBeNull();
    platform.advance(DAY / 2);
    expect((await backups.ensureDaily())?.backup.name).toBe('2026-03-05T050607Z-daily.zip');
  });

  it('does not count a pre-migration backup as the daily one', async () => {
    await backups.backupNow('before-migration');
    expect(await backups.ensureDaily()).not.toBeNull();
  });
});

describe('restoreFile', () => {
  it('writes one file back, after a backup of the current state', async () => {
    const { backup } = await backups.backupNow('daily');
    platform.advance(1000);
    await seed({ 'profile/profile.yaml': 'name: Broken\n', 'jobs/new.yaml': 'x' });
    const result = await backups.restoreFile(backup.name, 'profile/profile.yaml');
    expect(await folder.readText('profile/profile.yaml')).toBe('name: Jane\n');
    expect(await folder.readText('jobs/new.yaml')).toBe('x');
    expect(result.before.backup.reason).toBe('before-restore');
    expect((await zipContents(result.before.backup.name))['profile/profile.yaml']).toBe(
      'name: Broken\n',
    );
  });

  it('recreates missing folders on the way', async () => {
    await seed({ 'jobs/01J0000000000000000000000A/job.yaml': 'id: a\n' });
    const { backup } = await backups.backupNow('daily');
    const fresh = new InMemoryPlatform({ now: '2026-03-05T00:00:00Z' });
    fresh.shareFilesWith(platform);
    // A folder that lost the jobs/ folder: the backup brings the file and its folder back.
    const target = fresh.folder('/data2');
    await target.mkdir('.backups');
    await target.writeAtomicBytes(
      `.backups/${backup.name}`,
      await folder.readBytes(`.backups/${backup.name}`),
    );
    await createBackups(fresh, target).restoreFile(
      backup.name,
      'jobs/01J0000000000000000000000A/job.yaml',
    );
    expect(await target.readText('jobs/01J0000000000000000000000A/job.yaml')).toBe('id: a\n');
  });

  it('refuses a missing backup or a file it does not hold, and changes nothing', async () => {
    const { backup } = await backups.backupNow('daily');
    await expect(backups.restoreFile('2026-01-01T000000Z-daily.zip', 'a')).rejects.toMatchObject({
      name: 'BackupError',
      code: 'not-found',
    });
    await expect(backups.restoreFile('../profile.zip', 'a')).rejects.toMatchObject({
      code: 'not-found',
    });
    await expect(backups.restoreFile(backup.name, 'jobs/x.yaml')).rejects.toMatchObject({
      code: 'not-in-backup',
      path: 'jobs/x.yaml',
    });
    expect(await backups.list()).toHaveLength(1);
  });

  it('keeps the backup it restored from, even when retention would drop it', async () => {
    const policy = { days: 1, weeks: 1, beforeOps: 1 };
    const tight = createBackups(platform, folder, policy);
    const { backup } = await tight.backupNow('before-migration');
    platform.advance(1000);
    await tight.restoreFile(backup.name, 'career-aid.json');
    expect((await tight.list()).map((b) => b.name)).toContain(backup.name);
  });
});

describe('readFile', () => {
  it("returns one file's bytes from a backup and writes nothing", async () => {
    const { backup } = await backups.backupNow('daily');
    await seed({ 'profile/profile.yaml': 'name: Changed\n' });
    const bytes = await backups.readFile(backup.name, 'profile/profile.yaml');
    expect(bytes && text(bytes)).toBe('name: Jane\n');
    expect(await folder.readText('profile/profile.yaml')).toBe('name: Changed\n');
    expect(await backups.list()).toHaveLength(1);
  });

  it('returns null for a file the backup does not hold, or a path no backup can', async () => {
    const { backup } = await backups.backupNow('daily');
    expect(await backups.readFile(backup.name, 'jobs/x.yaml')).toBeNull();
    expect(await backups.readFile(backup.name, '../career-aid.json')).toBeNull();
    expect(await backups.readFile(backup.name, '.lock')).toBeNull();
  });

  it('fails like a restore for a missing or unreadable backup', async () => {
    await expect(backups.readFile('2026-01-01T000000Z-daily.zip', 'a')).rejects.toMatchObject({
      code: 'not-found',
    });
    await folder.mkdir('.backups');
    await folder.writeAtomic('.backups/2026-01-01T000000Z-daily.zip', 'not a zip');
    await expect(
      backups.readFile('2026-01-01T000000Z-daily.zip', 'career-aid.json'),
    ).rejects.toMatchObject({ code: 'invalid-backup' });
  });

  it('refuses a backup that a restore would refuse, though the file itself is fine', async () => {
    await folder.mkdir('.backups');
    const zip = zipSync({ 'career-aid.json': strToU8('{}'), '.lock': strToU8('x') });
    await folder.writeAtomicBytes('.backups/2026-01-01T000000Z-daily.zip', zip);
    await expect(
      backups.readFile('2026-01-01T000000Z-daily.zip', 'career-aid.json'),
    ).rejects.toMatchObject({ code: 'invalid-backup' });
  });
});

describe('restoreFolder', () => {
  it('writes every file back and lists the ones the backup does not hold', async () => {
    const { backup } = await backups.backupNow('daily');
    platform.advance(1000);
    await seed({ 'profile/profile.yaml': 'name: Broken\n', 'jobs/new.yaml': 'x' });
    const result = await backups.restoreFolder(backup.name);
    expect(result.restored).toEqual(['career-aid.json', 'profile/profile.yaml']);
    expect(result.notInBackup).toEqual(['jobs/new.yaml']);
    expect(await folder.readText('profile/profile.yaml')).toBe('name: Jane\n');
    expect(await folder.readText('jobs/new.yaml')).toBe('x');
    expect(await zipContents(result.before.backup.name)).toMatchObject({
      'jobs/new.yaml': 'x',
      'profile/profile.yaml': 'name: Broken\n',
    });
  });

  it.each([
    ['not a zip', strToU8('garbage')],
    ['a path outside the folder', zipSync({ '../evil.yaml': strToU8('x') })],
    ['an absolute path', zipSync({ '/etc/evil': strToU8('x') })],
    ['the lock', zipSync({ '.lock': strToU8('{}') })],
    ['the lock in other case', zipSync({ '.LOCK': strToU8('{}') })],
    ['a backup inside a backup', zipSync({ '.backups/a.zip': strToU8('x') })],
  ])('refuses a zip with %s, before anything is written', async (_, bytes) => {
    await seed({ '.backups/2026-01-01T000000Z-daily.zip': bytes });
    await expect(backups.restoreFolder('2026-01-01T000000Z-daily.zip')).rejects.toMatchObject({
      code: 'invalid-backup',
    });
    expect(await backups.list()).toHaveLength(1);
    expect(await folder.readText('profile/profile.yaml')).toBe('name: Jane\n');
  });

  it('skips folder entries that another zip tool added', async () => {
    const zip = zipSync({ 'jobs/': new Uint8Array(), 'jobs/a.yaml': strToU8('a') });
    await seed({ '.backups/2026-01-01T000000Z-daily.zip': zip });
    const result = await backups.restoreFolder('2026-01-01T000000Z-daily.zip');
    expect(result.restored).toEqual(['jobs/a.yaml']);
  });
});
