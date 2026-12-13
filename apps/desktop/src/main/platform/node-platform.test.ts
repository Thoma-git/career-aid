import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { type DataFolder, Id } from '@career-aid/core';
import { describeDataFolderContract } from '@career-aid/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { createNodePlatform, tempPathFor } from './node-platform';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'career-aid-node-platform-'));
  made.push(dir);
  return dir;
}

const platform = createNodePlatform();

describeDataFolderContract('NodePlatform', async () => platform.folder(await tempDir()));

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
