import { describe, expect, it } from 'vitest';

import { jsonText } from '../json';
import type { Migration } from '../migration/migration';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { LOCK_PATH, acquireLock, lockText } from '../platform/lock';
import { type DataFolder, FileError, wrapFolder } from '../platform/platform';
import { createDataFolder } from '../repository/create';
import { LAYOUT_DIRS } from '../repository/layout';
import { postingTextPath } from '../repository/paths';
import { createRepository } from '../repository/repository';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '../repository/testing/manifest-fields';
import { SAMPLE_ID } from '../repository/testing/sample-key';
import { SCHEMA_VERSION } from '../schema/manifest';
import { sampleValue } from '../schema/testing/sample';
import { type OpenResult, openDataFolder } from './open-folder';
import { lockByOther, readReason } from './testing/helpers';

const ROOT = '/data';
const JOB = SAMPLE_ID;
const JOB2 = '01JF0000000000000000000001';
const OTHER = '01JF0000000000000000000009';
const STAMP = '2026-12-19T101503Z';

const MANIFEST = {
  app: 'career-aid',
  schemaVersion: SCHEMA_VERSION,
  createdAt: '2026-12-01T09:00:00Z',
  ...FIELDS,
};

/** A manifest-only step to version 2, so today's schemas still read every other file. */
const TO_V2: Migration = {
  to: 2,
  description: 'test',
  manifest: (m) => m,
  files: { job: (v) => v },
};

const newPlatform = () => new InMemoryPlatform({ now: '2026-12-19T10:15:03Z' });

/** A data folder made the way the app makes one, unlocked again. */
async function created(
  platform = newPlatform(),
): Promise<{ platform: InMemoryPlatform; folder: DataFolder }> {
  const made = await createDataFolder(platform, ROOT, FIELDS);
  await made.lock.release();
  return { platform, folder: platform.folder(ROOT) };
}

function opened(result: OpenResult): Extract<OpenResult, { outcome: 'opened' }> {
  if (result.outcome !== 'opened') throw new Error(`Expected opened, got ${result.outcome}`);
  return result;
}

/** The platform with each data folder changed by `overrides`. */
const withFolder = (
  platform: InMemoryPlatform,
  overrides: (f: DataFolder) => Partial<DataFolder>,
) =>
  new Proxy(platform, {
    get(target, key, receiver) {
      if (key !== 'folder') return Reflect.get(target, key, receiver) as unknown;
      return (root: string) => {
        const folder = target.folder(root);
        return wrapFolder(folder, overrides(folder));
      };
    },
  });

async function writeManifest(folder: DataFolder, value: unknown): Promise<void> {
  await folder.writeAtomic('career-aid.json', jsonText(value));
}

describe('openDataFolder: step 1, the manifest', () => {
  it.each([
    ['a missing folder', () => Promise.resolve()],
    ['an empty folder', async (f: DataFolder) => f.mkdir('')],
    ['a folder of other files', async (f: DataFolder) => f.writeAtomic('notes.md', 'x')],
    [
      'an unreadable manifest without the layout',
      async (f: DataFolder) => f.writeAtomic('career-aid.json', '{'),
    ],
  ])('says %s is not a data folder, and writes nothing', async (_, setup) => {
    const platform = newPlatform();
    const folder = platform.folder('/home/jane/other');
    await setup(folder);
    const listing = async () =>
      (await folder.kindOf('')) === 'directory' ? await folder.list('') : [];
    const before = await listing();
    expect(await openDataFolder(platform, '/home/jane/other')).toEqual({
      outcome: 'not-a-data-folder',
    });
    expect(await listing()).toEqual(before);
  });

  it('says a file is not a data folder', async () => {
    const platform = newPlatform();
    await platform.folder('/home').writeAtomic('jane', 'x');
    expect(await openDataFolder(platform, '/home/jane')).toEqual({ outcome: 'not-a-data-folder' });
  });

  it('offers to recreate a missing manifest when the layout is there, without locking', async () => {
    const platform = newPlatform();
    const folder = platform.folder(ROOT);
    await folder.mkdir('jobs');
    expect(await openDataFolder(platform, ROOT)).toEqual({ outcome: 'manifest-missing' });
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
  });

  it('offers to recreate an unreadable manifest when the layout is there', async () => {
    const { platform, folder } = await created();
    await folder.writeAtomic('career-aid.json', '{"app": ');
    const result = await openDataFolder(platform, ROOT);
    expect(result).toMatchObject({ outcome: 'manifest-invalid', error: { code: 'parse' } });
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
  });

  it('calls a manifest that is ours but the wrong shape invalid, layout or not', async () => {
    const platform = newPlatform();
    const folder = platform.folder(ROOT);
    await writeManifest(folder, { ...MANIFEST, locale: 'xx' });
    const result = await openDataFolder(platform, ROOT);
    expect(result).toMatchObject({
      outcome: 'manifest-invalid',
      error: { code: 'schema', issues: [{ path: ['locale'] }] },
    });
  });

  it('treats a folder named like the manifest as an unreadable manifest', async () => {
    const platform = newPlatform();
    const folder = platform.folder(ROOT);
    await folder.mkdir('career-aid.json');
    await folder.mkdir('profile');
    expect(await openDataFolder(platform, ROOT)).toMatchObject({
      outcome: 'manifest-invalid',
      error: { code: 'parse', path: 'career-aid.json' },
    });
  });
});

describe('openDataFolder: step 2, the version', () => {
  it('leaves a newer folder alone: read-only, no lock, nothing read', async () => {
    const { platform, folder } = await created();
    await writeManifest(folder, { ...MANIFEST, schemaVersion: SCHEMA_VERSION + 1 });
    await folder.writeAtomic(`jobs/broken.yaml`, '[');
    const result = await openDataFolder(platform, ROOT);
    expect(result).toMatchObject({
      outcome: 'newer',
      reason: { kind: 'newer-schema', found: SCHEMA_VERSION + 1, supported: SCHEMA_VERSION },
    });
    if (result.outcome !== 'newer') throw new Error(result.outcome);
    await expect(result.folder.writeAtomic('x.md', 'x')).rejects.toMatchObject({
      code: 'read-only',
    });
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
    expect(await folder.kindOf('.quarantine')).toBeNull();
  });

  it('migrates an older folder after a backup, then validates it', async () => {
    const { platform, folder } = await created();
    const repo = createRepository(folder);
    await repo.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
    const result = opened(await openDataFolder(platform, ROOT, { migrations: [TO_V2], target: 2 }));
    expect(result.migration).toMatchObject({
      outcome: 'migrated',
      from: 1,
      to: 2,
      backup: { kind: 'zip' },
    });
    expect(result.manifest.schemaVersion).toBe(2);
    expect(result.index.jobs.has(JOB)).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it('quarantines a file the migration could not read with the version it is at', async () => {
    const { platform, folder } = await created();
    await folder.mkdir(`jobs/${JOB}`);
    await folder.writeAtomic(`jobs/${JOB}/job.yaml`, 'title: [\n');
    const result = opened(await openDataFolder(platform, ROOT, { migrations: [TO_V2], target: 2 }));
    expect(result.migration).toMatchObject({
      outcome: 'migrated',
      steps: [{ unreadable: [`jobs/${JOB}/job.yaml`] }],
    });
    const reason = await readReason(folder, `.quarantine/${STAMP}`);
    expect(reason.files).toMatchObject([{ path: `jobs/${JOB}/job.yaml`, schemaVersion: 1 }]);
  });

  it('opens nothing when an older folder is locked by someone else', async () => {
    const { platform, folder } = await created();
    await lockByOther(platform, ROOT);

    const result = await openDataFolder(platform, ROOT, { migrations: [TO_V2], target: 2 });
    expect(result).toMatchObject({
      outcome: 'locked-needs-migration',
      found: 1,
      supported: 2,
      lock: { mode: 'read-only', reason: { kind: 'held-here' } },
    });
    expect(JSON.parse(await folder.readText('career-aid.json'))).toMatchObject({
      schemaVersion: 1,
    });
  });

  it('releases the lock when the migration fails', async () => {
    const { platform, folder } = await created();
    await expect(
      openDataFolder(platform, ROOT, { migrations: [], target: 2 }),
    ).rejects.toMatchObject({
      name: 'MigrationError',
      code: 'missing-migration',
    });
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
  });

  it('treats a manifest that became newer before the lock as newer', async () => {
    const { platform, folder } = await created();
    const v1 = await folder.readText('career-aid.json');
    await writeManifest(folder, { ...MANIFEST, schemaVersion: 3 });
    let reads = 0;
    const edited = withFolder(platform, (f) => ({
      readText: (path) =>
        path === 'career-aid.json' && reads++ === 0 ? Promise.resolve(v1) : f.readText(path),
    }));
    const result = await openDataFolder(edited, ROOT, { migrations: [TO_V2], target: 2 });
    expect(result).toMatchObject({ outcome: 'newer', reason: { found: 3, supported: 2 } });
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
  });

  it('releases the lock when the migrated manifest no longer fits', async () => {
    const { platform, folder } = await created();
    const breaks: Migration = {
      to: 2,
      description: 'test',
      manifest: (m) => ({ ...(m as object), locale: 'xx' }),
    };
    const result = await openDataFolder(platform, ROOT, { migrations: [breaks], target: 2 });
    expect(result).toMatchObject({ outcome: 'manifest-invalid', error: { code: 'schema' } });
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
  });
});

describe('openDataFolder: steps 3 to 7', () => {
  it('opens a clean folder: write lock, manifest, index, no issues', async () => {
    const { platform, folder } = await created();
    const repo = createRepository(folder);
    await repo.write(
      'job',
      { 'job-id': JOB },
      sampleValue('job', { id: JOB, title: 'Data Engineer' }),
    );
    const result = opened(await openDataFolder(platform, ROOT));
    expect(result.lock.mode).toBe('write');
    expect(result.manifest).toEqual({ ...MANIFEST, createdAt: result.manifest.createdAt });
    expect(result.migration).toEqual({ outcome: 'current', version: SCHEMA_VERSION });
    expect(result.createdDirs).toEqual([]);
    expect(result.missingDirs).toEqual([]);
    expect(result.issues).toEqual([]);
    expect(result.references).toEqual([]);
    expect(result.conflicts).toEqual([]);
    expect(result.quarantine).toBeNull();
    expect(result.index.search('engineer').map((hit) => hit.id)).toEqual([JOB]);
    await expect(
      result.repository.write('job', { 'job-id': JOB2 }, sampleValue('job', { id: JOB2 })),
    ).resolves.toBeUndefined();
    expect(await folder.kindOf(LOCK_PATH)).toBe('file');
  });

  it('recreates missing folders (step 3)', async () => {
    const platform = newPlatform();
    const folder = platform.folder(ROOT);
    await writeManifest(folder, MANIFEST);
    await folder.mkdir('jobs');
    const result = opened(await openDataFolder(platform, ROOT));
    expect(result.createdDirs).toEqual(LAYOUT_DIRS.filter((dir) => dir !== 'jobs'));
    for (const dir of LAYOUT_DIRS) expect(await folder.kindOf(dir)).toBe('directory');
  });

  it('quarantines every data file that fails, indexes the rest, and reports each (step 4)', async () => {
    const { platform, folder } = await created();
    const repo = createRepository(folder);
    await repo.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
    await folder.mkdir(`jobs/${JOB2}`);
    await folder.writeAtomic(`jobs/${JOB2}/job.yaml`, 'title: [\n');
    await folder.writeAtomic('profile/criteria.yaml', 'weights: 3\n');
    await folder.writeAtomic('usage/2026-12.jsonl', '{"broken"\n');
    await folder.writeAtomic('searches/watchlist-state.json', '{"entries": 1}\n');

    const result = opened(await openDataFolder(platform, ROOT));

    const dir = `.quarantine/${STAMP}`;
    expect(
      result.issues.map(({ path, code, quarantinedTo }) => ({ path, code, quarantinedTo })),
    ).toEqual([
      {
        path: `jobs/${JOB2}/job.yaml`,
        code: 'parse',
        quarantinedTo: `${dir}/jobs/${JOB2}/job.yaml`,
      },
      {
        path: 'profile/criteria.yaml',
        code: 'schema',
        quarantinedTo: `${dir}/profile/criteria.yaml`,
      },
      {
        path: 'searches/watchlist-state.json',
        code: 'schema',
        quarantinedTo: `${dir}/searches/watchlist-state.json`,
      },
      { path: 'usage/2026-12.jsonl', code: 'parse', quarantinedTo: `${dir}/usage/2026-12.jsonl` },
    ]);
    expect(result.issues[1]?.issues[0]).toMatchObject({ code: 'invalid_type' });
    expect(result.quarantine?.dir).toBe(dir);
    expect([...result.index.jobs.keys()]).toEqual([JOB]);
    expect(result.index.criteria).toBeUndefined();
    for (const issue of result.issues) expect(await folder.kindOf(issue.path)).toBeNull();
    const reason = await readReason(folder, dir);
    expect(reason.files.map((f) => [f.path, f.schemaVersion])).toEqual(
      result.issues.map((issue) => [issue.path, SCHEMA_VERSION]),
    );
  });

  it('reports a posting text that is not UTF-8 but leaves it in place: it is not a data file', async () => {
    const { platform, folder } = await created();
    const repo = createRepository(folder);
    await repo.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
    await folder.mkdir(`jobs/${JOB}/posting`);
    await folder.writeAtomicBytes(postingTextPath(JOB), new Uint8Array([0xff]));
    const result = opened(await openDataFolder(platform, ROOT));
    expect(result.issues).toEqual([
      {
        kind: 'invalid-file',
        path: postingTextPath(JOB),
        code: 'parse',
        issues: [],
        quarantinedTo: null,
      },
    ]);
    expect(result.quarantine).toBeNull();
    expect(result.index.jobs.has(JOB)).toBe(true);
    expect(await folder.kindOf(postingTextPath(JOB))).toBe('file');
  });

  it('reports a cleared stale lock (step 7)', async () => {
    const { platform, folder } = await created();
    const stale = {
      app: 'career-aid',
      pid: 999,
      hostname: platform.process().hostname,
      startedAt: '2026-12-01T09:00:00.000Z',
    } as const;
    await folder.writeAtomic(LOCK_PATH, lockText(stale));
    const result = opened(await openDataFolder(platform, ROOT));
    expect(result.lock).toMatchObject({
      mode: 'write',
      cleared: { why: 'dead-process', holder: stale },
    });
  });

  it('opens with a write lock the caller already holds, without taking another', async () => {
    const platform = newPlatform();
    const made = await createDataFolder(platform, ROOT, FIELDS);
    const result = opened(await openDataFolder(platform, ROOT, { lock: made.lock }));
    expect(result.lock).toBe(made.lock);
    expect(result.issues).toEqual([]);
  });

  it('opens in full with a lock taken over from a live holder', async () => {
    const { platform } = await created();
    await lockByOther(platform, ROOT);
    const first = opened(await openDataFolder(platform, ROOT));
    if (first.lock.mode !== 'read-only') throw new Error('expected read-only');
    const taken = await first.lock.takeOver();
    if (taken.mode !== 'write') throw new Error('expected the lock');
    const second = opened(await openDataFolder(platform, ROOT, { lock: taken }));
    expect(second.lock.mode).toBe('write');
  });

  it('releases a given lock when the open does not end in opened', async () => {
    const { platform, folder } = await created();
    await folder.writeAtomic('career-aid.json', '{');
    const lock = await acquireLock(platform, folder);
    if (lock.mode !== 'write') throw new Error('expected the lock');
    const result = await openDataFolder(platform, ROOT, { lock });
    expect(result.outcome).toBe('manifest-invalid');
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
  });

  it('checks a folder locked by someone else without changing it', async () => {
    const { platform, folder } = await created();
    await lockByOther(platform, ROOT);
    await folder.writeAtomic('profile/criteria.yaml', 'weights: 3\n');

    const result = opened(await openDataFolder(platform, ROOT));
    expect(result.lock).toMatchObject({ mode: 'read-only', reason: { kind: 'held-here' } });
    expect(result.issues).toMatchObject([{ path: 'profile/criteria.yaml', quarantinedTo: null }]);
    expect(result.quarantine).toBeNull();
    expect(await folder.readText('profile/criteria.yaml')).toBe('weights: 3\n');
    expect(await folder.kindOf('.quarantine')).toBeNull();
  });

  it('lists sync conflict copies and leaves them in place, also when read-only', async () => {
    const { platform, folder } = await created();
    await folder.writeAtomic('profile/profile-DESKTOP-1.yaml', 'not: [valid\n');
    await lockByOther(platform, ROOT);

    const result = opened(await openDataFolder(platform, ROOT));
    expect(result.conflicts).toEqual([
      {
        kind: 'conflict-copy',
        path: 'profile/profile-DESKTOP-1.yaml',
        original: 'profile/profile.yaml',
      },
    ]);
    expect(result.issues).toEqual([]);
    expect(await folder.readText('profile/profile-DESKTOP-1.yaml')).toBe('not: [valid\n');
  });

  it('reports dangling references with their fixes (step 5), also when read-only', async () => {
    const { platform, folder } = await created();
    const repo = createRepository(folder);
    // An application whose job is gone, and a job whose id differs from its folder.
    await repo.write(
      'application',
      { 'app-id': JOB2 },
      sampleValue('application', { id: JOB2, jobId: JOB2, submissions: [] }),
    );
    await repo.write('job', { 'job-id': JOB }, sampleValue('job', { id: OTHER }));
    await lockByOther(platform, ROOT);

    const result = opened(await openDataFolder(platform, ROOT));
    expect(result.lock.mode).toBe('read-only');
    expect(result.references).toEqual([
      {
        kind: 'missing-job',
        path: `applications/${JOB2}/application.yaml`,
        jobId: JOB2,
        fix: { kind: 'restore-file', path: `jobs/${JOB2}/job.yaml` },
      },
      {
        kind: 'id-mismatch',
        path: `jobs/${JOB}/job.yaml`,
        id: OTHER,
        fix: { kind: 'set-id', id: JOB },
      },
    ]);
  });

  it('lists missing folders instead of creating them when read-only', async () => {
    const platform = newPlatform();
    const folder = platform.folder(ROOT);
    await writeManifest(folder, MANIFEST);
    await lockByOther(platform, ROOT);
    const result = opened(await openDataFolder(platform, ROOT));
    expect(result.createdDirs).toEqual([]);
    expect(result.missingDirs).toEqual([...LAYOUT_DIRS]);
    expect(await folder.kindOf('jobs')).toBeNull();
  });

  it('opens anyway when a file cannot be moved, and reports it in place', async () => {
    const { platform, folder } = await created();
    await folder.writeAtomic('profile/criteria.yaml', 'weights: 3\n');
    const busy = withFolder(platform, () => ({
      moveToQuarantine: (path) => Promise.reject(new FileError('io', path)),
    }));
    const result = opened(await openDataFolder(busy, ROOT));
    expect(result.issues).toMatchObject([{ path: 'profile/criteria.yaml', quarantinedTo: null }]);
    expect(result.quarantine).toBeNull();
    expect(await folder.readText('profile/criteria.yaml')).toBe('weights: 3\n');
  });

  it('ignores a file removed between listing and reading', async () => {
    const { platform } = await created();
    const repo = createRepository(platform.folder(ROOT));
    await repo.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
    const vanishing = withFolder(platform, (f) => ({
      readText: (path) =>
        path === `jobs/${JOB}/job.yaml`
          ? Promise.reject(new FileError('not-found', path))
          : f.readText(path),
    }));
    const result = opened(await openDataFolder(vanishing, ROOT));
    expect(result.issues).toEqual([]);
    expect(result.index.jobs.size).toBe(0);
  });

  it('releases the lock when a step after it fails', async () => {
    const { platform, folder } = await created();
    const failing = withFolder(platform, (f) => ({
      list: (dir) => (dir === 'jobs' ? Promise.reject(new FileError('io', dir)) : f.list(dir)),
    }));
    await expect(openDataFolder(failing, ROOT)).rejects.toMatchObject({ code: 'io' });
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
  });
});
