import { describe, expect, it } from 'vitest';

import { stringifyYaml } from '../yaml';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { LOCK_PATH } from '../platform/lock';
import { type DataFolder, FileError, wrapFolder } from '../platform/platform';
import { createDataFolder } from '../repository/create';
import { postingTextPath } from '../repository/paths';
import { createRepository } from '../repository/repository';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '../repository/testing/manifest-fields';
import { SAMPLE_ID } from '../repository/testing/sample-key';
import type { Manifest } from '../schema/manifest';
import { sampleValue } from '../schema/testing/sample';
import { openDataFolder } from '../validation/open-folder';
import { type WatcherUpdate, watchDataFolder } from './watcher';

const ROOT = '/data';
const JOB = SAMPLE_ID;
const JOB2 = '01JF0000000000000000000001';
const jobPath = (id: string) => `jobs/${id}/job.yaml`;
const jobYaml = (id: string, title = 'Data Engineer') =>
  stringifyYaml(sampleValue('job', { id, title, company: 'Example Analytics AG' }));

/** Let pending promise callbacks run: the in-memory watch reports on the next one. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

interface Setup {
  platform: InMemoryPlatform;
  /** Another program's view of the same folder: its writes are outside edits. */
  outside: DataFolder;
  updates: WatcherUpdate[];
  watcher: Awaited<ReturnType<typeof watchDataFolder>>;
  index: Extract<Awaited<ReturnType<typeof openDataFolder>>, { outcome: 'opened' }>['index'];
  /** Let the events arrive, the debounce run out and the queued checks finish. */
  settle: () => Promise<void>;
}

interface SetupOptions {
  jobs?: string[];
  /** Files written before the folder is opened, by path. */
  files?: Record<string, string>;
  folder?: (f: DataFolder) => DataFolder;
}

async function setup({
  jobs = [],
  files = {},
  folder = (f) => f,
}: SetupOptions = {}): Promise<Setup> {
  const platform = new InMemoryPlatform({ now: '2026-12-19T10:15:03Z' });
  const made = await createDataFolder(platform, ROOT, FIELDS);
  for (const id of jobs) {
    await made.lock.folder.mkdir(`jobs/${id}`);
    await made.lock.folder.writeAtomic(jobPath(id), jobYaml(id));
  }
  for (const [path, text] of Object.entries(files)) {
    await made.lock.folder.mkdir(path.slice(0, path.lastIndexOf('/')));
    await made.lock.folder.writeAtomic(path, text);
  }
  await made.lock.release();
  const result = await openDataFolder(platform, ROOT);
  if (result.outcome !== 'opened') throw new Error(result.outcome);
  const updates: WatcherUpdate[] = [];
  const watcher = await watchDataFolder({
    platform,
    repository: createRepository(folder(result.repository.folder)),
    index: result.index,
    onUpdate: (update) => updates.push(update),
  });
  const settle = async () => {
    await flush();
    platform.advance(100);
    await watcher.idle();
  };
  return {
    platform,
    outside: platform.folder(ROOT),
    updates,
    watcher,
    index: result.index,
    settle,
  };
}

describe('watchDataFolder', () => {
  it('indexes a file another program adds, and says so', async () => {
    const { outside, updates, index, settle } = await setup();
    await outside.mkdir(`jobs/${JOB}`);
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB, 'Platform Engineer'));
    await settle();
    expect(index.jobs.get(JOB)?.title).toBe('Platform Engineer');
    expect(index.search('platform').map((h) => h.id)).toEqual([JOB]);
    expect(updates).toEqual([{ type: 'updated', path: jobPath(JOB) }]);
  });

  it('reindexes an outside edit and drops a file another program removes', async () => {
    const { platform, outside, updates, index, settle } = await setup({ jobs: [JOB] });
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB, 'Analytics Engineer'));
    await settle();
    expect(index.jobs.get(JOB)?.title).toBe('Analytics Engineer');
    platform.removeTree(`${ROOT}/${jobPath(JOB)}`);
    await settle();
    expect(index.jobs.has(JOB)).toBe(false);
    expect(updates.at(-1)).toEqual({ type: 'removed', path: jobPath(JOB) });
  });

  it('reads a burst of changes to one file once, after the last', async () => {
    const { outside, updates, index, settle, platform } = await setup({ jobs: [JOB] });
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB, 'One'));
    await flush();
    platform.advance(60);
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB, 'Two'));
    await flush();
    platform.advance(60);
    expect(index.jobs.get(JOB)?.title).toBe('Data Engineer');
    await settle();
    expect(index.jobs.get(JOB)?.title).toBe('Two');
    expect(updates).toEqual([{ type: 'updated', path: jobPath(JOB) }]);
  });

  it('updates the index on its own writes at once, and ignores their events by hash', async () => {
    const { watcher, updates, index, settle } = await setup();
    await watcher.repository.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
    expect(index.jobs.has(JOB)).toBe(true);
    await settle();
    expect(updates).toEqual([]);
  });

  it('notices an outside edit that follows its own write', async () => {
    const { watcher, outside, updates, index, settle } = await setup();
    await watcher.repository.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
    await settle();
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB, 'Edited by hand'));
    await settle();
    expect(index.jobs.get(JOB)?.title).toBe('Edited by hand');
    expect(updates).toEqual([{ type: 'updated', path: jobPath(JOB) }]);
  });

  it('updates the index on a posting text written through its folder', async () => {
    const { watcher, updates, index, settle } = await setup({ jobs: [JOB] });
    await watcher.repository.folder.mkdir(`jobs/${JOB}/posting`);
    await watcher.repository.folder.writeAtomic(postingTextPath(JOB), 'Terraform\n');
    expect(index.search('terraform').map((h) => h.id)).toEqual([JOB]);
    await settle();
    expect(updates).toEqual([]);
  });

  it('watches the rest of the folder when the writing style cannot be read', async () => {
    const style = 'profile/writing-style.md';
    const { outside, updates, settle } = await setup({
      files: { [style]: 'Short.' },
      folder: (f) =>
        wrapFolder(f, {
          sha256: (path) =>
            path === style ? Promise.reject(new FileError('io', path)) : f.sha256(path),
        }),
    });
    await outside.mkdir(`jobs/${JOB}`);
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB));
    await settle();
    expect(updates).toContainEqual({ type: 'updated', path: jobPath(JOB) });
  });

  it('reports an outside change to the writing style, not its own', async () => {
    const path = 'profile/writing-style.md';
    const { platform, watcher, outside, updates, settle } = await setup({
      files: { [path]: 'Short.' },
    });
    await watcher.repository.folder.writeAtomic(path, 'Warm.');
    await settle();
    expect(updates).toEqual([]);
    await outside.writeAtomic(path, 'Formal.');
    await settle();
    platform.removeTree(`${ROOT}/${path}`);
    await settle();
    expect(updates).toEqual([
      { type: 'updated', path },
      { type: 'removed', path },
    ]);
  });

  it('forgets the hash of an own write that failed', async () => {
    let failing = true;
    const { watcher, outside, updates, index, settle } = await setup({
      jobs: [JOB],
      folder: (f) =>
        wrapFolder(f, {
          writeAtomic: (path, text) =>
            failing ? Promise.reject(new FileError('io', path)) : f.writeAtomic(path, text),
        }),
    });
    const text = jobYaml(JOB, 'Same text');
    await expect(watcher.repository.folder.writeAtomic(jobPath(JOB), text)).rejects.toThrow();
    failing = false;
    // Another program then writes exactly what the failed write would have.
    await outside.writeAtomic(jobPath(JOB), text);
    await settle();
    expect(index.jobs.get(JOB)?.title).toBe('Same text');
    expect(updates).toEqual([{ type: 'updated', path: jobPath(JOB) }]);
  });

  it('asks for a reopen when the folder itself goes', async () => {
    const { platform, updates, settle } = await setup();
    platform.removeTree(ROOT);
    await settle();
    expect(updates).toEqual([{ type: 'reopen-needed', path: '' }]);
  });

  it('asks for a reopen when another app replaces the lock within the debounce', async () => {
    const { platform, outside, updates, settle } = await setup();
    platform.removeTree(`${ROOT}/${LOCK_PATH}`);
    await outside.createExclusive(LOCK_PATH, '{"pid": 2}\n');
    await settle();
    expect(updates).toEqual([{ type: 'reopen-needed', path: LOCK_PATH }]);
  });

  it('drops a usage log that was there at open when its folder is removed by hand', async () => {
    const { platform, updates, settle } = await setup({ files: { 'usage/2026-12.jsonl': '' } });
    platform.removeTree(`${ROOT}/usage`);
    await settle();
    expect(updates).toEqual([{ type: 'removed', path: 'usage/2026-12.jsonl' }]);
  });

  it('ignores an outside write that leaves the content as the index has it', async () => {
    const { outside, updates, settle } = await setup({ jobs: [JOB] });
    const text = jobYaml(JOB, 'Same');
    await outside.writeAtomic(jobPath(JOB), text);
    await settle();
    await outside.writeAtomic(jobPath(JOB), text);
    await settle();
    expect(updates).toHaveLength(1);
  });

  it('reports a broken outside edit, drops the file from the index and leaves it in place', async () => {
    const { outside, updates, index, settle } = await setup({ jobs: [JOB, JOB2] });
    await outside.writeAtomic(jobPath(JOB), 'title: [unclosed\n');
    await outside.writeAtomic(jobPath(JOB2), stringifyYaml({ id: JOB2 }));
    await settle();
    expect(index.jobs.has(JOB)).toBe(false);
    expect(index.jobs.has(JOB2)).toBe(false);
    expect(updates).toMatchObject([
      {
        type: 'issue',
        issue: { kind: 'invalid-file', path: jobPath(JOB), code: 'parse', quarantinedTo: null },
      },
      {
        type: 'issue',
        issue: { kind: 'invalid-file', path: jobPath(JOB2), code: 'schema', quarantinedTo: null },
      },
    ]);
    expect(await outside.readText(jobPath(JOB))).toBe('title: [unclosed\n');

    updates.length = 0;
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB, 'Fixed'));
    await settle();
    expect(index.jobs.get(JOB)?.title).toBe('Fixed');
    expect(updates).toEqual([{ type: 'updated', path: jobPath(JOB) }]);
  });

  it('checks files the index does not hold, such as the usage log', async () => {
    const { outside, updates, settle } = await setup();
    await outside.writeAtomic('usage/2026-12.jsonl', '{"broken": true}\n');
    await settle();
    expect(updates).toMatchObject([
      { type: 'issue', issue: { path: 'usage/2026-12.jsonl', code: 'schema', line: 1 } },
    ]);
  });

  it('keeps posting texts in step with their files', async () => {
    const { platform, outside, updates, index, settle } = await setup({ jobs: [JOB] });
    const text = postingTextPath(JOB);
    await outside.mkdir(`jobs/${JOB}/posting`);
    await outside.writeAtomic(text, 'Kubernetes and Terraform\n');
    await settle();
    expect(index.search('terraform').map((h) => h.id)).toEqual([JOB]);

    await outside.writeAtomicBytes(text, new Uint8Array([0xff, 0xfe]));
    await settle();
    expect(index.search('terraform')).toEqual([]);
    expect(updates.at(-1)).toMatchObject({ type: 'issue', issue: { path: text, code: 'parse' } });

    platform.removeTree(`${ROOT}/${text}`);
    await settle();
    expect(updates.at(-1)).toEqual({ type: 'removed', path: text });
    expect(index.jobs.has(JOB)).toBe(true);
  });

  it('asks for a reopen when the manifest changes from outside, not on its own write', async () => {
    const { watcher, outside, updates, settle } = await setup();
    const manifest = await outside.readText('career-aid.json');
    await watcher.repository.write(
      'manifest',
      {},
      {
        ...(JSON.parse(manifest) as Manifest),
        profileName: 'Renamed',
      },
    );
    await settle();
    expect(updates).toEqual([]);
    await outside.writeAtomic('career-aid.json', manifest);
    await settle();
    expect(updates).toEqual([{ type: 'reopen-needed', path: 'career-aid.json' }]);
  });

  it('asks for a reopen when the lock file goes, not when it is rewritten unchanged', async () => {
    const { platform, outside, updates, settle } = await setup();
    await outside.writeAtomic(LOCK_PATH, await outside.readText(LOCK_PATH));
    await settle();
    expect(updates).toEqual([]);
    platform.removeTree(`${ROOT}/${LOCK_PATH}`);
    await settle();
    expect(updates).toEqual([{ type: 'reopen-needed', path: LOCK_PATH }]);
  });

  it('drops everything under a folder removed by hand, broken files included', async () => {
    const { platform, outside, updates, index, settle } = await setup({ jobs: [JOB, JOB2] });
    await outside.mkdir(`jobs/${JOB}/posting`);
    await outside.writeAtomic(postingTextPath(JOB), 'Posting\n');
    await outside.writeAtomic(`jobs/${JOB}/evaluation.yaml`, 'not: [valid\n');
    await settle();
    updates.length = 0;

    platform.removeTree(`${ROOT}/jobs/${JOB}`);
    await settle();
    expect(index.jobs.has(JOB)).toBe(false);
    expect(index.jobs.has(JOB2)).toBe(true);
    expect(index.paths().filter((p) => p.startsWith(`jobs/${JOB}/`))).toEqual([]);
    expect(updates).toEqual([
      { type: 'removed', path: `jobs/${JOB}/evaluation.yaml` },
      { type: 'removed', path: jobPath(JOB) },
      { type: 'removed', path: postingTextPath(JOB) },
    ]);
  });

  it('ignores files that are no data file', async () => {
    const { outside, updates, settle } = await setup();
    await outside.writeAtomic('jobs/notes.md', 'mine\n');
    await outside.mkdir('documents');
    await outside.writeAtomic('documents/scan.pdf', '%PDF\n');
    await settle();
    expect(updates).toEqual([]);
  });

  it('reports a conflict copy a sync client adds, once, and leaves it alone', async () => {
    const { outside, updates, settle } = await setup({ jobs: [JOB] });
    const copy = `jobs/${JOB}/job (conflicted copy).yaml`;
    await outside.writeAtomic(copy, 'broken: [\n');
    await settle();
    await outside.writeAtomic(copy, 'still: [broken\n');
    await settle();
    expect(updates).toEqual([{ type: 'conflict-copy', path: copy, original: jobPath(JOB) }]);
    expect(await outside.readText(copy)).toBe('still: [broken\n');
  });

  it('reports a conflict copy again after it was removed and came back', async () => {
    const { platform, outside, updates, settle } = await setup();
    await outside.writeAtomic('profile/profile 2.yaml', 'x\n');
    await settle();
    platform.removeTree(`${ROOT}/profile/profile 2.yaml`);
    await settle();
    await outside.writeAtomic('profile/profile 2.yaml', 'y\n');
    await settle();
    expect(updates).toEqual([
      { type: 'conflict-copy', path: 'profile/profile 2.yaml', original: 'profile/profile.yaml' },
      { type: 'conflict-copy-removed', path: 'profile/profile 2.yaml' },
      { type: 'conflict-copy', path: 'profile/profile 2.yaml', original: 'profile/profile.yaml' },
    ]);
  });

  it('says a conflict copy is gone when its folder is removed by hand', async () => {
    const { platform, outside, updates, settle } = await setup({ jobs: [JOB] });
    const copy = `jobs/${JOB}/job (1).yaml`;
    await outside.writeAtomic(copy, 'x\n');
    await settle();
    platform.removeTree(`${ROOT}/jobs/${JOB}`);
    await settle();
    expect(updates).toContainEqual({ type: 'conflict-copy-removed', path: copy });
  });

  it('reports a failed read as an error, without content', async () => {
    const { outside, updates, settle } = await setup({
      folder: (f) =>
        wrapFolder(f, {
          sha256: (path) =>
            path.startsWith('jobs/') ? Promise.reject(new FileError('io', path)) : f.sha256(path),
        }),
    });
    await outside.mkdir(`jobs/${JOB}`);
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB));
    await settle();
    expect(updates).toEqual([{ type: 'error', path: jobPath(JOB), code: 'io' }]);
  });

  it('passes on a watch error', async () => {
    let fail: ((error: FileError) => void) | undefined;
    const { updates } = await setup({
      folder: (f) =>
        wrapFolder(f, {
          watch: (listener, onError) => {
            fail = onError;
            return f.watch(listener, onError);
          },
        }),
    });
    fail?.(new FileError('io', ''));
    expect(updates).toEqual([{ type: 'error', path: '', code: 'io' }]);
  });

  it('stops on close: pending checks are dropped and nothing more is reported', async () => {
    const { platform, outside, updates, watcher } = await setup();
    await outside.mkdir(`jobs/${JOB}`);
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB));
    await flush();
    await watcher.close();
    expect(platform.pendingTimers()).toBe(0);
    await outside.writeAtomic(jobPath(JOB), jobYaml(JOB, 'Late'));
    await flush();
    platform.advance(100);
    expect(updates).toEqual([]);
  });
});
