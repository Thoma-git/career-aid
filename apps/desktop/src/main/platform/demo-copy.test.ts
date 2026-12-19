// The demo copy on a real disk (decision 0041): Jane Doe copied into a temp folder, opened clean,
// and only such a copy ever deleted.
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDataFolder } from '@career-aid/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DEMO_PREFIX, createDemoCopy, discardDemoCopy, isDemoCopy } from './demo-copy';
import { createNodePlatform } from './node-platform';

const EXAMPLE = join(import.meta.dirname, '../../../../../examples/jane-doe');

let temp = '';
beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), 'career-aid-demo-test-'));
});
afterEach(async () => {
  await rm(temp, { recursive: true, force: true });
});

describe('the demo copy', () => {
  it('copies the example into a new folder that opens clean', async () => {
    const root = await createDemoCopy(EXAMPLE, temp);
    expect(isDemoCopy(root, temp)).toBe(true);
    expect(await readdir(root)).toContain('career-aid.json');
    const result = await openDataFolder(
      createNodePlatform({ appDirs: [], appConfigDir: join(temp, 'config') }),
      root,
    );
    expect(result).toMatchObject({ outcome: 'opened', issues: [], references: [] });
    if (result.outcome === 'opened' && result.lock.mode === 'write') await result.lock.release();
  });

  it('makes a separate copy each time', async () => {
    const a = await createDemoCopy(EXAMPLE, temp);
    const b = await createDemoCopy(EXAMPLE, temp);
    expect(a).not.toBe(b);
  });

  it('removes a half-made copy when copying fails', async () => {
    await expect(createDemoCopy(join(temp, 'missing'), temp)).rejects.toThrow();
    expect(await readdir(temp)).toEqual([]);
  });

  it('deletes a demo copy', async () => {
    const root = await createDemoCopy(EXAMPLE, temp);
    await discardDemoCopy(root, temp);
    expect(await readdir(temp)).toEqual([]);
  });

  it.each([
    ['the temp folder itself', () => temp],
    ['a folder without the prefix', () => join(temp, 'data')],
    ['the bare prefix', () => join(temp, DEMO_PREFIX)],
    ['a folder deeper down', () => join(temp, `${DEMO_PREFIX}x`, 'profile')],
    ['a way out with ..', () => join(temp, `${DEMO_PREFIX}x`, '..', '..', 'data')],
  ])('refuses to delete %s', async (_name, path) => {
    const target = path();
    await mkdir(target, { recursive: true });
    await writeFile(join(target, 'keep.txt'), 'keep');
    await expect(discardDemoCopy(target, temp)).rejects.toThrow(TypeError);
    expect(await readdir(target)).toContain('keep.txt');
  });
});
