// Roadmap M1.11 on a real disk: the app's config in its own folder (decision 0039). A missing
// folder is created on the first save; a broken file is moved to the folder's quarantine.
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { APP_CONFIG_FILE, loadAppConfig } from '@career-aid/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createNodePlatform } from './node-platform';

let dir = '';
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'career-aid-config-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('the app config on NodePlatform', () => {
  it('creates its folder on the first save and reads the file back', async () => {
    const configDir = join(dir, 'config', 'career-aid');
    const platform = createNodePlatform({ appDirs: [], appConfigDir: configDir });
    const data = join(dir, 'data');

    const config = await loadAppConfig(platform);
    await config.recordOpen(data, 'Jane Doe');

    const saved = JSON.parse(await readFile(join(configDir, APP_CONFIG_FILE), 'utf8')) as unknown;
    expect(saved).toMatchObject({
      schemaVersion: 1,
      folders: [{ path: data, displayName: 'Jane Doe' }],
    });
    expect((await loadAppConfig(platform)).lastOpened()?.path).toBe(data);
    expect(await readdir(configDir)).toEqual([APP_CONFIG_FILE]);
  });

  it('moves a broken file to the quarantine and starts empty', async () => {
    const platform = createNodePlatform({ appDirs: [], appConfigDir: dir });
    await writeFile(join(dir, APP_CONFIG_FILE), '{ broken');

    const config = await loadAppConfig(platform);
    expect(config.issue).toMatchObject({ kind: 'config-quarantined', failure: { code: 'parse' } });
    const [run] = await readdir(join(dir, '.quarantine'));
    expect(await readFile(join(dir, '.quarantine', run ?? '', APP_CONFIG_FILE), 'utf8')).toBe(
      '{ broken',
    );
  });

  it('notes a data folder inside a Dropbox folder once', async () => {
    await mkdir(join(dir, 'Dropbox', 'career-aid'), { recursive: true });
    const platform = createNodePlatform({ appDirs: [], appConfigDir: join(dir, 'config') });
    const data = join(dir, 'Dropbox', 'career-aid');
    const config = await loadAppConfig(platform);
    await config.recordOpen(data, 'Jane Doe');
    expect(await config.syncNote(data)).toBe('dropbox');
    await config.markSyncNoteShown(data);
    expect(await config.syncNote(data)).toBeNull();
  });
});
