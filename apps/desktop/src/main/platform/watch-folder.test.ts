// Roadmap M1.10 on a real disk: the watcher through NodePlatform and chokidar (spec §4). An edit
// made in place, as many editors save, is reindexed; the app's own write is ignored by hash; a
// broken edit is reported and left where it is.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  type DataFolderWatcher,
  type WatcherUpdate,
  openDataFolder,
  stringifyYaml,
  watchDataFolder,
} from '@career-aid/core';
import { sampleValue } from '@career-aid/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createNodePlatform } from './node-platform';

/** These tests never use the app's config folder. */
const UNUSED_CONFIG_DIR = '/nonexistent/career-aid-config';

const EXAMPLE = join(import.meta.dirname, '../../../../../examples/jane-doe');
const JOB = '01JF0000000000000000000001';
const platform = createNodePlatform({ appDirs: [], appConfigDir: UNUSED_CONFIG_DIR });

let dir = '';
let watcher: DataFolderWatcher | undefined;
let release: (() => Promise<unknown>) | undefined;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'career-aid-watch-'));
  await cp(EXAMPLE, dir, { recursive: true });
});
afterEach(async () => {
  await watcher?.close();
  await release?.();
  await rm(dir, { recursive: true, force: true });
});

async function watching() {
  const result = await openDataFolder(platform, dir);
  if (result.outcome !== 'opened' || result.lock.mode !== 'write') throw new Error(result.outcome);
  const { lock } = result;
  release = () => lock.release();
  const updates: WatcherUpdate[] = [];
  watcher = await watchDataFolder({
    platform,
    repository: result.repository,
    index: result.index,
    onUpdate: (update) => updates.push(update),
  });
  return { index: result.index, updates, watcher };
}

/** Wait until `done` holds, for up to 5 s. */
async function waitFor(done: () => boolean): Promise<void> {
  for (let i = 0; i < 250 && !done(); i++) await new Promise((r) => setTimeout(r, 20));
  expect(done()).toBe(true);
}

const jobYaml = (title: string) =>
  stringifyYaml(sampleValue('job', { id: JOB, title, company: 'Example Analytics AG' }));

describe('watchDataFolder on NodePlatform', () => {
  it('reindexes a job written in place by another program', async () => {
    const { index, updates } = await watching();
    await mkdir(join(dir, 'jobs', JOB), { recursive: true });
    await writeFile(join(dir, 'jobs', JOB, 'job.yaml'), jobYaml('Platform Engineer'));
    await waitFor(() => index.jobs.get(JOB)?.title === 'Platform Engineer');
    await writeFile(join(dir, 'jobs', JOB, 'job.yaml'), jobYaml('Analytics Engineer'));
    await waitFor(() => index.jobs.get(JOB)?.title === 'Analytics Engineer');
    expect(updates.every((u) => u.type === 'updated')).toBe(true);
  });

  it('ignores its own write and reports a broken outside edit without moving it', async () => {
    const { index, updates, watcher } = await watching();
    await watcher.repository.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
    expect(index.jobs.has(JOB)).toBe(true);
    await new Promise((r) => setTimeout(r, 400));
    await watcher.idle();
    expect(updates).toEqual([]);

    await writeFile(join(dir, 'jobs', JOB, 'job.yaml'), 'title: [unclosed\n');
    await waitFor(() => updates.length > 0);
    expect(updates).toMatchObject([
      {
        type: 'issue',
        issue: { path: `jobs/${JOB}/job.yaml`, code: 'parse', quarantinedTo: null },
      },
    ]);
    expect(index.jobs.has(JOB)).toBe(false);
    expect(await readFile(join(dir, 'jobs', JOB, 'job.yaml'), 'utf8')).toBe('title: [unclosed\n');
  });

  it('drops a job folder removed by hand', async () => {
    const { index, watcher } = await watching();
    await watcher.repository.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
    // Let the watch see the new folder first: macOS (FSEvents) may report nothing for a folder
    // removed before its creation was seen (decision 0038).
    await new Promise((r) => setTimeout(r, 400));
    await rm(join(dir, 'jobs', JOB), { recursive: true });
    await waitFor(() => !index.jobs.has(JOB));
  });

  it('refuses to watch a folder that is missing', async () => {
    await expect(
      platform.folder(join(dir, 'missing')).watch(() => undefined),
    ).rejects.toMatchObject({
      name: 'FileError',
      code: 'not-found',
    });
  });
});
