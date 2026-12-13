import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { FileError, wrapFolder } from '../platform/platform';
import { DATA_FILES, type DataFileKindName } from '../schema/files';
import { arbitraryFor } from '../schema/testing/arbitrary';
import { type FileKey, pathFor } from './paths';
import { type FileValue, RepositoryError, createRepository } from './repository';

const ID = '01JF0000000000000000000000';
const ID2 = '01JF0000000000000000000001';
const KINDS = Object.keys(DATA_FILES) as DataFileKindName[];

function keyFor<K extends DataFileKindName>(kind: K, id = ID): FileKey<K> {
  return Object.fromEntries(
    [...DATA_FILES[kind].path.matchAll(/<([^>]+)>/g)].map(([, name]) => [
      name,
      name === 'yyyy-mm-dd' ? '2026-12-13' : name === 'yyyy-mm' ? '2026-12' : id,
    ]),
  ) as FileKey<K>;
}

function valueFor<K extends DataFileKindName>(kind: K): FileValue<K> {
  const one = arbitraryFor(DATA_FILES[kind].schema);
  const arbitrary = kind === 'usage' ? fc.array(one, { maxLength: 3 }) : one;
  return fc.sample(arbitrary, { numRuns: 1, seed: 7 })[0] as FileValue<K>;
}

const open = () => {
  const folder = new InMemoryPlatform().folder('/data');
  return { folder, repo: createRepository(folder) };
};

const rejectsWith = (promise: Promise<unknown>, code: RepositoryError['code']) =>
  expect(promise).rejects.toMatchObject({ name: 'RepositoryError', code });

describe('Repository', () => {
  it.each(KINDS)('%s: reads back what it wrote, creating missing folders', async (kind) => {
    const { repo } = open();
    const value = valueFor(kind);
    await repo.write(kind, keyFor(kind), value);
    expect(await repo.read(kind, keyFor(kind))).toEqual(value);
  });

  it('round-trips any valid job', async () => {
    const { repo } = open();
    await fc.assert(
      fc.asyncProperty(arbitraryFor(DATA_FILES.job.schema), async (job) => {
        await repo.write('job', keyFor('job'), job as FileValue<'job'>);
        expect(await repo.read('job', keyFor('job'))).toEqual(job);
      }),
      { numRuns: 30 },
    );
  });

  it('writes YAML, JSON and JSON Lines by the file extension', async () => {
    const { folder, repo } = open();
    await repo.write('manifest', {}, valueFor('manifest'));
    expect(await folder.readText('career-aid.json')).toMatch(/^\{\n {2}"app": "career-aid",/);
    const usage = valueFor('usage');
    await repo.write('usage', keyFor('usage'), usage);
    const lines = (await folder.readText('usage/2026-12.jsonl')).split('\n');
    expect(lines).toHaveLength(usage.length + 1);
    await repo.write('profile', {}, valueFor('profile'));
    expect(await folder.readText('profile/profile.yaml')).not.toMatch(/^\{/);
  });

  it('keeps the comments of a file edited by hand', async () => {
    const { folder, repo } = open();
    await repo.write('criteria', {}, valueFor('criteria'));
    const text = await folder.readText('profile/criteria.yaml');
    await folder.writeAtomic('profile/criteria.yaml', `# my criteria\n${text}`);
    await repo.write('criteria', {}, valueFor('criteria'));
    expect(await folder.readText('profile/criteria.yaml')).toMatch(/^# my criteria\n/);
  });

  it('refuses a value that fails its schema, and writes nothing', async () => {
    const { folder, repo } = open();
    const bad = { ...valueFor('job'), unknownField: 1 } as FileValue<'job'>;
    await rejectsWith(repo.write('job', keyFor('job'), bad), 'schema');
    expect(await folder.kindOf('jobs')).toBeNull();
  });

  it('refuses to overwrite a file that is not valid YAML', async () => {
    const { folder, repo } = open();
    await folder.mkdir('profile');
    await folder.writeAtomic('profile/profile.yaml', 'name: [broken\n');
    await rejectsWith(repo.write('profile', {}, valueFor('profile')), 'parse');
    expect(await folder.readText('profile/profile.yaml')).toBe('name: [broken\n');
  });

  it('reports a missing file, a parse error with its line, and schema issues by field', async () => {
    const { folder, repo } = open();
    await rejectsWith(repo.read('profile', {}), 'not-found');

    await folder.mkdir('profile');
    await folder.writeAtomic('profile/profile.yaml', 'a: 1\nb: [secret\n');
    const parse = await repo.read('profile', {}).catch((e: unknown) => e);
    expect(parse).toMatchObject({ code: 'parse', path: 'profile/profile.yaml' });
    expect((parse as RepositoryError).line).toBeGreaterThan(1);
    expect((parse as Error).message).not.toContain('secret');

    await folder.writeAtomic('career-aid.json', '{"app": "career-aid", "schemaVersion": "x"}');
    const schema = (await repo.read('manifest', {}).catch((e: unknown) => e)) as RepositoryError;
    expect(schema.code).toBe('schema');
    expect(schema.issues.map((i) => i.path)).toContainEqual(['schemaVersion']);

    await folder.writeAtomic('career-aid.json', '{"app": "career-aid", secret');
    await rejectsWith(repo.read('manifest', {}), 'parse');
  });

  it('reports the line of a bad JSON Lines entry', async () => {
    const { folder, repo } = open();
    const [line] = fc.sample(arbitraryFor(DATA_FILES.usage.schema), { numRuns: 1, seed: 7 });
    await folder.mkdir('usage');
    await folder.writeAtomic('usage/2026-12.jsonl', `${JSON.stringify(line)}\n\n{"x": 1}\n`);
    const error = (await repo
      .read('usage', keyFor('usage'))
      .catch((e: unknown) => e)) as RepositoryError;
    expect(error).toMatchObject({ code: 'schema', line: 3 });
  });

  it('lists the files of a kind by key, ignoring anything of another shape', async () => {
    const { folder, repo } = open();
    expect(await repo.list('job')).toEqual([]);
    await repo.write('job', keyFor('job', ID2), valueFor('job'));
    await repo.write('job', keyFor('job', ID), valueFor('job'));
    await folder.mkdir('jobs/not-an-id');
    await folder.writeAtomic('jobs/not-an-id/job.yaml', 'x');
    await folder.mkdir('jobs/01JF0000000000000000000002');
    await folder.writeAtomic('jobs/notes.md', 'x');
    expect(await repo.list('job')).toEqual([{ 'job-id': ID }, { 'job-id': ID2 }]);

    await repo.write('run-log', keyFor('run-log'), valueFor('run-log'));
    expect(await repo.list('run-log')).toEqual([keyFor('run-log')]);
    expect(await repo.list('manifest')).toEqual([]);
    await repo.write('manifest', {}, valueFor('manifest'));
    expect(await repo.list('manifest')).toEqual([{}]);
  });

  it('refuses a key that would lead to another file', async () => {
    const { repo } = open();
    await expect(repo.read('job', { 'job-id': '../profile' })).rejects.toThrow(/job-id/);
    expect(pathFor('job', keyFor('job'))).toBe(`jobs/${ID}/job.yaml`);
  });

  it('reports a file that is not UTF-8 as a parse error', async () => {
    const { folder } = open();
    const repo = createRepository(
      wrapFolder(folder, { readText: (path) => Promise.reject(new FileError('not-utf8', path)) }),
    );
    await rejectsWith(repo.read('profile', {}), 'parse');
    await rejectsWith(repo.write('profile', {}, valueFor('profile')), 'parse');
  });
});
