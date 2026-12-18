import { describe, expect, it } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { FileError, wrapFolder } from '../platform/platform';
import { createRepository } from '../repository/repository';
import { SAMPLE_ID } from '../repository/testing/sample-key';
import { postingTextPath } from '../repository/paths';
import { loadIndex } from './load';
import { sampleValue } from '../schema/testing/sample';

const JOB = SAMPLE_ID;
const JOB2 = '01JF0000000000000000000001';
const APP = '01JF00000000000000000000A0';

const open = () => {
  const folder = new InMemoryPlatform().folder('/data');
  return { folder, repo: createRepository(folder) };
};

const job = (id: string, title = 'Data Engineer') => sampleValue('job', { id, title });

describe('loadIndex', () => {
  it('indexes every kind it holds, with posting texts', async () => {
    const { folder, repo } = open();
    await repo.write('profile', {}, sampleValue('profile'));
    await repo.write('job', { 'job-id': JOB }, job(JOB));
    await repo.write('evaluation', { 'job-id': JOB }, sampleValue('evaluation'));
    await repo.write(
      'application',
      { 'app-id': APP },
      sampleValue('application', { id: APP, jobId: JOB }),
    );
    await folder.mkdir(`jobs/${JOB}/posting`);
    await folder.writeAtomic(postingTextPath(JOB), 'Wir nutzen Kafka.');

    const { index, skipped } = await loadIndex(repo);

    expect(skipped).toEqual([]);
    expect(index.profile).toBeDefined();
    expect([...index.jobs.keys()]).toEqual([JOB]);
    expect(index.evaluations.has(JOB)).toBe(true);
    expect(index.applications.has(APP)).toBe(true);
    expect(index.search('kafka').map((hit) => hit.id)).toEqual([JOB]);
    expect(index.search('engineer', { kinds: ['application'] }).map((hit) => hit.id)).toEqual([
      APP,
    ]);
  });

  it('opens an empty folder', async () => {
    const { index, skipped } = await loadIndex(open().repo);
    expect(skipped).toEqual([]);
    expect(index.jobs.size).toBe(0);
    expect(index.profile).toBeUndefined();
  });

  it('leaves out files that fail to parse or fit, and reports them by path', async () => {
    const { folder, repo } = open();
    await repo.write('job', { 'job-id': JOB }, job(JOB));
    await folder.mkdir(`jobs/${JOB2}`);
    await folder.writeAtomic(`jobs/${JOB2}/job.yaml`, 'title: [unclosed\n');
    await folder.mkdir('profile');
    await folder.writeAtomic('profile/criteria.yaml', 'roles: 3\n');
    await folder.mkdir(`jobs/${JOB}/posting`);
    await folder.writeAtomicBytes(postingTextPath(JOB), new Uint8Array([0xff, 0xfe]));

    const { index, skipped } = await loadIndex(repo);

    expect(skipped.map(({ path, code }) => ({ path, code }))).toEqual([
      { path: `jobs/${JOB}/posting/text.md`, code: 'parse' },
      { path: `jobs/${JOB2}/job.yaml`, code: 'parse' },
      { path: 'profile/criteria.yaml', code: 'schema' },
    ]);
    expect([...index.jobs.keys()]).toEqual([JOB]);
    expect(index.criteria).toBeUndefined();
  });

  it('ignores a folder where the posting text should be', async () => {
    const { folder, repo } = open();
    await repo.write('job', { 'job-id': JOB }, job(JOB));
    await folder.mkdir(postingTextPath(JOB));
    const { index, skipped } = await loadIndex(repo);
    expect(skipped).toEqual([]);
    expect(index.jobs.has(JOB)).toBe(true);
  });

  it('throws a disk error instead of skipping the file', async () => {
    const { folder } = open();
    await createRepository(folder).write('job', { 'job-id': JOB }, job(JOB));
    const failing = wrapFolder(folder, {
      readText: () => Promise.reject(new FileError('io', `jobs/${JOB}/job.yaml`)),
    });
    await expect(loadIndex(createRepository(failing))).rejects.toMatchObject({ code: 'io' });
  });
});
