import { describe, expect, it } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { type DataFolder, FileError, wrapFolder } from '../platform/platform';
import { RepositoryError } from '../repository/repository';
import { QuarantineReason, quarantineFiles } from './quarantine';

const JOB = 'jobs/01M8R9W90068460E9K0C5E11NM/job.yaml';
const CRITERIA = 'profile/criteria.yaml';
const AT = new Date('2026-12-19T10:15:03.456Z');

async function setup(): Promise<{ platform: InMemoryPlatform; folder: DataFolder }> {
  const platform = new InMemoryPlatform({ now: AT });
  const folder = platform.folder('/data');
  await folder.mkdir('jobs/01M8R9W90068460E9K0C5E11NM');
  await folder.mkdir('profile');
  await folder.writeAtomic(JOB, 'title: [\n');
  await folder.writeAtomic(CRITERIA, 'weights: 3\n');
  return { platform, folder };
}

const parseError = new RepositoryError('parse', JOB, { line: 1 });
const schemaError = new RepositoryError('schema', CRITERIA, {
  issues: [{ path: ['weights', 0], code: 'invalid_type', message: 'Expected an object' }],
});

describe('quarantineFiles', () => {
  it('moves each file to .quarantine/<time>/ under its own path, with reason.json', async () => {
    const { platform, folder } = await setup();
    const result = await quarantineFiles(platform, folder, [
      { error: parseError, schemaVersion: 1 },
      { error: schemaError, schemaVersion: 2 },
    ]);
    expect(result).toEqual({ dir: '.quarantine/2026-12-19T101503Z', moved: [JOB, CRITERIA] });
    expect(await folder.kindOf(JOB)).toBeNull();
    expect(await folder.readText(`.quarantine/2026-12-19T101503Z/${JOB}`)).toBe('title: [\n');
    expect(await folder.readText(`.quarantine/2026-12-19T101503Z/${CRITERIA}`)).toBe(
      'weights: 3\n',
    );
    const reason = QuarantineReason.parse(
      JSON.parse(await folder.readText('.quarantine/2026-12-19T101503Z/reason.json')),
    );
    expect(reason).toEqual({
      app: 'career-aid',
      quarantinedAt: '2026-12-19T10:15:03.456Z',
      files: [
        { path: JOB, error: 'parse', line: 1, issues: [], schemaVersion: 1 },
        {
          path: CRITERIA,
          error: 'schema',
          issues: [{ path: ['weights', 0], code: 'invalid_type', message: 'Expected an object' }],
          schemaVersion: 2,
        },
      ],
    });
  });

  it('does nothing without files', async () => {
    const { platform, folder } = await setup();
    expect(await quarantineFiles(platform, folder, [])).toBeNull();
    expect(await folder.kindOf('.quarantine')).toBeNull();
  });

  it('picks a new folder when one with the same time exists', async () => {
    const { platform, folder } = await setup();
    await folder.mkdir('.quarantine/2026-12-19T101503Z');
    await folder.mkdir('.quarantine/2026-12-19T101503Z-2');
    const result = await quarantineFiles(platform, folder, [
      { error: parseError, schemaVersion: 1 },
    ]);
    expect(result?.dir).toBe('.quarantine/2026-12-19T101503Z-3');
  });

  it('skips a file that is gone by now', async () => {
    const { platform, folder } = await setup();
    const gone = new RepositoryError('parse', 'jobs/01M8R9W90068460E9K0C5E11NP/job.yaml');
    const result = await quarantineFiles(platform, folder, [
      { error: gone, schemaVersion: 1 },
      { error: parseError, schemaVersion: 1 },
    ]);
    expect(result?.moved).toEqual([JOB]);
    const reason = QuarantineReason.parse(
      JSON.parse(await folder.readText(`${result?.dir ?? ''}/reason.json`)),
    );
    expect(reason.files.map((f) => f.path)).toEqual([JOB]);
  });

  it('writes reason.json for what it moved before reporting a failed move', async () => {
    const { platform, folder } = await setup();
    const failing = wrapFolder(folder, {
      moveToQuarantine: (path, dest) =>
        path === CRITERIA
          ? Promise.reject(new FileError('io', path))
          : folder.moveToQuarantine(path, dest),
    });
    await expect(
      quarantineFiles(platform, failing, [
        { error: parseError, schemaVersion: 1 },
        { error: schemaError, schemaVersion: 1 },
      ]),
    ).rejects.toMatchObject({ code: 'io' });
    const reason = QuarantineReason.parse(
      JSON.parse(await folder.readText('.quarantine/2026-12-19T101503Z/reason.json')),
    );
    expect(reason.files.map((f) => f.path)).toEqual([JOB]);
    expect(await folder.readText(CRITERIA)).toBe('weights: 3\n');
  });
});
