import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  type DataFolder,
  Id,
  LOCK_PATH,
  LockFile,
  acquireLock,
  createBackups,
  createDataFolder,
  lockText,
} from '@career-aid/core';
import {
  describeDataFolderContract,
  describeGitRepoContract,
  describeWatchContract,
} from '@career-aid/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createNodePlatform,
  inspectLocation,
  isProcessAlive,
  oneDriveRootsFrom,
  tempPathFor,
} from './node-platform';

/** These tests never use the app's config folder. */
const UNUSED_CONFIG_DIR = '/nonexistent/career-aid-config';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'career-aid-node-platform-'));
  made.push(dir);
  return dir;
}

const platform = createNodePlatform({ appDirs: [], appConfigDir: UNUSED_CONFIG_DIR });

/** The pid of a process that has just exited. */
async function exitedPid(): Promise<number> {
  const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await once(child, 'exit');
  if (child.pid === undefined) throw new Error('no child pid');
  return child.pid;
}

describeDataFolderContract('NodePlatform', async () => platform.folder(await tempDir()));
describeGitRepoContract('NodePlatform', async () => platform.folder(await tempDir()));
describeWatchContract('NodePlatform', async () => {
  const root = await tempDir();
  return {
    folder: platform.folder(root),
    removeTree: (path) => rm(join(root, path), { recursive: true }),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
});

describe('NodePlatform', () => {
  it('gives real time and fresh random bytes', () => {
    expect(Math.abs(platform.now().getTime() - Date.now())).toBeLessThan(1000);
    expect(platform.randomBytes(16)).toHaveLength(16);
    expect(platform.randomBytes(16)).not.toEqual(platform.randomBytes(16));
  });

  it('needs an absolute folder path', () => {
    expect(() => platform.folder('data')).toThrow(/absolute/);
  });

  it('names the temp file <file>.tmp-<ulid>, next to the file', () => {
    const temp = tempPathFor('/data/jobs/job.yaml', platform);
    expect(temp.startsWith('/data/jobs/job.yaml.tmp-')).toBe(true);
    expect(Id.safeParse(temp.slice(-26)).success).toBe(true);
  });

  it('reports a folder that does not exist', async () => {
    const folder = platform.folder(join(await tempDir(), 'missing'));
    await expect(folder.list('')).rejects.toMatchObject({ code: 'not-found' });
    await expect(folder.writeAtomic('a.yaml', '')).rejects.toMatchObject({ code: 'not-found' });
  });

  it('refuses a file that is not UTF-8 instead of guessing', async () => {
    const root = await tempDir();
    await writeFile(join(root, 'bad.yaml'), Buffer.from([0x61, 0xff, 0x62]));
    await expect(platform.folder(root).readText('bad.yaml')).rejects.toMatchObject({
      code: 'not-utf8',
    });
  });

  it('describes this process for the lock', () => {
    const self = platform.process();
    expect(self.pid).toBe(process.pid);
    expect(self.hostname).toBe(hostname());
    expect(self.startedAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(platform.process().startedAt).toEqual(self.startedAt);
  });

  it('tells a running process from one that has exited', async () => {
    expect(platform.isProcessAlive(process.pid)).toBe(true);
    expect(platform.isProcessAlive(await exitedPid())).toBe(false);
  });

  it('counts a process of another user as alive, and never asks about pid 0 or less', () => {
    const fail = (code: string) => () => {
      throw Object.assign(new Error(code), { code });
    };
    expect(isProcessAlive(42, fail('EPERM'))).toBe(true);
    expect(isProcessAlive(42, fail('ESRCH'))).toBe(false);
    const kill = vi.fn();
    expect(isProcessAlive(0, kill)).toBe(false);
    expect(isProcessAlive(-1, kill)).toBe(false);
    expect(isProcessAlive(1.5, kill)).toBe(false);
    expect(kill).not.toHaveBeenCalled();
  });

  it('takes and releases the lock on a real folder', async () => {
    const root = await tempDir();
    const folder = platform.folder(root);
    const lock = await acquireLock(platform, folder);
    if (lock.mode !== 'write') throw new Error('expected the lock');
    const holder = LockFile.parse(JSON.parse(await readFile(join(root, LOCK_PATH), 'utf8')));
    expect(holder.pid).toBe(process.pid);
    expect(await lock.release()).toBe(true);
    expect(await readdir(root)).toEqual([]);
  });

  it('opens read-only on a lock held by a live process, and clears one whose process exited', async () => {
    const root = await tempDir();
    const folder = platform.folder(root);
    const lockOf = (pid: number) =>
      lockText({ app: 'career-aid', pid, hostname: hostname(), startedAt: '2026-01-01T00:00:00Z' });
    await writeFile(join(root, LOCK_PATH), lockOf(process.ppid));
    expect(await acquireLock(platform, folder)).toMatchObject({
      mode: 'read-only',
      reason: { kind: 'held-here', holder: { pid: process.ppid } },
    });
    await writeFile(join(root, LOCK_PATH), lockOf(await exitedPid()));
    expect(await acquireLock(platform, folder)).toMatchObject({
      mode: 'write',
      cleared: { why: 'dead-process' },
    });
  });

  it('neither clears nor trusts a lock that is not UTF-8', async () => {
    const root = await tempDir();
    await writeFile(join(root, LOCK_PATH), Buffer.from([0xff, 0xfe]));
    await expect(acquireLock(platform, platform.folder(root))).rejects.toMatchObject({
      code: 'not-utf8',
    });
    expect(await readFile(join(root, LOCK_PATH))).toEqual(Buffer.from([0xff, 0xfe]));
  });

  it('reads a UTF-8 byte order mark as nothing', async () => {
    const root = await tempDir();
    await writeFile(join(root, 'bom.yaml'), Buffer.from([0xef, 0xbb, 0xbf, 0x61]));
    expect(await platform.folder(root).readText('bom.yaml')).toBe('a');
  });
});

// Creating symlinks on Windows needs developer mode or admin rights; the checks are the same code.
describe.skipIf(process.platform === 'win32')('NodePlatform symlinks', () => {
  async function withOutside(): Promise<{ folder: DataFolder; root: string; outside: string }> {
    const root = await tempDir();
    const outside = await tempDir();
    await writeFile(join(outside, 'secret.txt'), 'outside');
    await symlink(outside, join(root, 'out-dir'));
    await symlink(join(outside, 'secret.txt'), join(root, 'out-file'));
    return { folder: platform.folder(root), root, outside };
  }

  it('refuses every operation that a symlink would take outside the folder', async () => {
    const { folder, outside } = await withOutside();
    const refused = { code: 'outside-folder' };
    await expect(folder.readText('out-file')).rejects.toMatchObject(refused);
    await expect(folder.readText('out-dir/secret.txt')).rejects.toMatchObject(refused);
    await expect(folder.writeAtomic('out-dir/new.txt', 'x')).rejects.toMatchObject(refused);
    await expect(folder.list('out-dir')).rejects.toMatchObject(refused);
    await expect(folder.mkdir('out-dir/sub/deeper')).rejects.toMatchObject(refused);
    await expect(folder.kindOf('out-dir/secret.txt')).rejects.toMatchObject(refused);
    await expect(folder.createExclusive('out-dir/.lock', 'x')).rejects.toMatchObject(refused);
    await expect(folder.removeIfUnchanged('out-file', 'outside')).rejects.toMatchObject(refused);
    expect(await readdir(outside)).toEqual(['secret.txt']);
    expect(await readFile(join(outside, 'secret.txt'), 'utf8')).toBe('outside');
  });

  it('writes over a symlink by replacing the link, never the file it points to', async () => {
    const { folder, outside, root } = await withOutside();
    await expect(folder.writeAtomic('out-file', 'x')).rejects.toMatchObject({
      code: 'outside-folder',
    });
    await writeFile(join(root, 'inside.txt'), 'inside');
    await symlink(join(root, 'inside.txt'), join(root, 'in-link'));
    await folder.writeAtomic('in-link', 'new');
    expect(await folder.kindOf('in-link')).toBe('file');
    expect(await readFile(join(root, 'inside.txt'), 'utf8')).toBe('inside');
    expect(await readFile(join(outside, 'secret.txt'), 'utf8')).toBe('outside');
  });

  it('hashes only a plain file: never a link or a named pipe, which would block', async () => {
    const { folder, root } = await withOutside();
    await expect(folder.sha256('out-file')).rejects.toMatchObject({ code: 'outside-folder' });
    await writeFile(join(root, 'inside.txt'), 'abc');
    await symlink(join(root, 'inside.txt'), join(root, 'in-link'));
    await expect(folder.sha256('in-link')).rejects.toMatchObject({ code: 'not-a-file' });
    execFileSync('mkfifo', [join(root, 'pipe')]);
    await expect(folder.sha256('pipe')).rejects.toMatchObject({ code: 'not-a-file' });
  });

  it('refuses a path whose real location cannot be worked out', async () => {
    const root = await tempDir();
    await symlink('loop', join(root, 'loop'));
    await expect(platform.folder(root).readText('loop/a.yaml')).rejects.toMatchObject({
      code: 'io',
    });
  });

  it('follows a symlink that stays inside, and lists links as "other"', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'real'));
    await writeFile(join(root, 'real', 'a.yaml'), 'a');
    await symlink(join(root, 'real'), join(root, 'alias'));
    const folder = platform.folder(root);
    expect(await folder.readText('alias/a.yaml')).toBe('a');
    expect(await folder.kindOf('alias')).toBe('other');
    expect(await folder.list('')).toEqual([
      { name: 'alias', kind: 'other' },
      { name: 'real', kind: 'directory' },
    ]);
  });

  it('works when the folder path itself goes through a symlink', async () => {
    const real = await tempDir();
    const parent = await tempDir();
    await symlink(real, join(parent, 'link'));
    const folder = platform.folder(join(parent, 'link'));
    await folder.writeAtomic('a.yaml', 'a');
    expect(await readFile(join(real, 'a.yaml'), 'utf8')).toBe('a');
  });
});

describe('NodePlatform: a folder that does not exist yet', () => {
  it('reports it as missing and creates it with its parents', async () => {
    const folder = platform.folder(join(await tempDir(), 'a', 'b'));
    expect(await folder.kindOf('')).toBeNull();
    await folder.mkdir('');
    expect(await folder.kindOf('')).toBe('directory');
    await folder.writeAtomic('x.yaml', 'x');
  });

  it('still refuses a path that leaves it', async () => {
    const folder = platform.folder(join(await tempDir(), 'missing'));
    await expect(folder.kindOf('../x')).rejects.toMatchObject({ code: 'invalid-path' });
  });
});

describe('inspectLocation', () => {
  it("finds a path inside the app's folders, through symlinks and before it exists", async () => {
    const app = await tempDir();
    const elsewhere = await tempDir();
    await symlink(app, join(elsewhere, 'link'));
    const at = (path: string) => inspectLocation(path, [app]);
    expect((await at(app)).insideApp).toBe(true);
    expect((await at(join(app, 'not', 'yet'))).insideApp).toBe(true);
    expect((await at(join(elsewhere, 'link', 'data'))).insideApp).toBe(true);
    expect((await at(`${app}-data`)).insideApp).toBe(false);
    expect((await at(elsewhere)).insideApp).toBe(false);
  });

  it('warns only about the nearest git repository, and only if it has a remote', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'repo', '.git'), { recursive: true });
    await writeFile(join(root, 'repo', '.git', 'config'), '[core]\n\tbare = false\n');
    const at = async (...p: string[]) => (await inspectLocation(join(root, ...p), [])).gitRemote;
    expect(await at('repo', 'data')).toBe(false);

    await writeFile(
      join(root, 'repo', '.git', 'config'),
      '[core]\n\tbare = false\n[remote "origin"]\n\turl = https://example.com/x.git\n',
    );
    expect(await at('repo', 'data', 'not-yet')).toBe(true);
    expect(await at()).toBe(false);
  });

  it('follows the .git file of a worktree to the shared config', async () => {
    const root = await tempDir();
    const main = join(root, 'main', '.git');
    await mkdir(join(main, 'worktrees', 'wt'), { recursive: true });
    await writeFile(join(main, 'config'), '[remote "origin"]\n\turl = https://example.com/x.git\n');
    await writeFile(join(main, 'worktrees', 'wt', 'commondir'), '../..\n');
    await mkdir(join(root, 'wt'));
    await writeFile(join(root, 'wt', '.git'), `gitdir: ${join(main, 'worktrees', 'wt')}\n`);
    expect((await inspectLocation(join(root, 'wt', 'data'), [])).gitRemote).toBe(true);
  });

  it('finds a sync folder through symlinks, and a OneDrive root from the environment', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'Dropbox'));
    await mkdir(join(root, 'Work Files'));
    await symlink(join(root, 'Dropbox'), join(root, 'link'));
    const at = async (path: string, oneDrive: string[] = []) =>
      (await inspectLocation(path, [], oneDrive)).sync;
    expect(await at(join(root, 'link', 'career-aid'))).toBe('dropbox');
    expect(await at(join(root, 'Work Files', 'career-aid'))).toBeNull();
    expect(await at(join(root, 'Work Files', 'career-aid'), [join(root, 'Work Files')])).toBe(
      'onedrive',
    );
  });
});

describe('oneDriveRootsFrom', () => {
  it('takes the absolute OneDrive folders from the environment', () => {
    const abs = join(tmpdir(), 'OneDrive - Example');
    expect(oneDriveRootsFrom({ OneDrive: abs, OneDriveCommercial: 'relative', Path: abs })).toEqual(
      [abs],
    );
  });
});

describe('appConfigDir', () => {
  it('is the folder it was given', () => {
    const node = createNodePlatform({ appDirs: [], appConfigDir: '/config/x' });
    expect(node.appConfigDir()).toBe('/config/x');
  });
});

describe('createDataFolder on disk', () => {
  it('creates a missing folder with its layout and manifest, and refuses the app folder', async () => {
    const root = await tempDir();
    const app = join(root, 'app');
    await mkdir(app);
    const node = createNodePlatform({ appDirs: [app], appConfigDir: UNUSED_CONFIG_DIR });
    const fields = {
      createdWithAppVersion: '0.2.0',
      profileName: 'Jane Doe',
      defaultDocumentLanguage: 'de',
      locale: 'de-CH',
      defaultThemeId: '01M8R9W90068460E9K0C5E11NM',
    } as const;
    await expect(createDataFolder(node, join(app, 'data'), fields)).rejects.toMatchObject({
      code: 'inside-app',
    });
    expect(await readdir(app)).toEqual([]);

    const created = await createDataFolder(node, join(root, 'new', 'career'), fields);
    expect(created.root).toBe(join(root, 'new', 'career'));
    const manifest: unknown = JSON.parse(
      await readFile(join(created.root, 'career-aid.json'), 'utf8'),
    );
    expect(manifest).toMatchObject(fields);
    expect(await readdir(join(created.root, 'cv'))).toEqual(['templates', 'themes', 'variants']);
    await created.lock.release();

    await mkdir(join(root, 'real'));
    await symlink(join(root, 'real'), join(root, 'link'));
    const linked = await createDataFolder(node, join(root, 'link'), fields);
    expect(linked.root).toBe(join(root, 'link'));
    expect(await readdir(join(root, 'real'))).toContain('career-aid.json');
    await linked.lock.release();

    await writeFile(join(root, 'file'), 'x');
    await expect(createDataFolder(node, join(root, 'file'), fields)).rejects.toMatchObject({
      code: 'not-a-directory',
    });
  });
});

describe('NodePlatform backups', () => {
  it('backs up and restores a folder on disk, bytes and all', async () => {
    const root = await tempDir();
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x80]);
    await mkdir(join(root, 'profile'));
    await writeFile(join(root, 'profile', 'profile.yaml'), 'name: Jane Doe\n');
    await writeFile(join(root, 'profile', 'photo.jpg'), photo);
    const lock = await acquireLock(platform, platform.folder(root));
    const backups = createBackups(platform, lock.folder);

    const { backup } = await backups.backupNow('daily');
    await writeFile(join(root, 'profile', 'profile.yaml'), 'name: Broken\n');
    await rm(join(root, 'profile', 'photo.jpg'));
    const result = await backups.restoreFolder(backup.name);

    expect(result.restored).toEqual(['profile/photo.jpg', 'profile/profile.yaml']);
    expect(await readFile(join(root, 'profile', 'profile.yaml'), 'utf8')).toBe('name: Jane Doe\n');
    expect(new Uint8Array(await readFile(join(root, 'profile', 'photo.jpg')))).toEqual(photo);
    expect((await readdir(join(root, '.backups'))).sort()).toEqual(
      [backup.name, result.before.backup.name].sort(),
    );
  });
});
