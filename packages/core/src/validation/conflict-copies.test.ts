import { describe, expect, it } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { FileError, wrapFolder } from '../platform/platform';
import { SAMPLE_ID } from '../repository/testing/sample-key';
import { conflictOriginalOf, findConflictCopies } from './conflict-copies';

const JOB = SAMPLE_ID;

describe('conflictOriginalOf', () => {
  it.each([
    // Dropbox, also with a name and date, and in German.
    ['profile/profile (conflicted copy).yaml', 'profile/profile.yaml'],
    ["profile/profile (Jane's conflicted copy 2026-12-19).yaml", 'profile/profile.yaml'],
    ['profile/criteria (Kopie mit Konflikt von Jane).yaml', 'profile/criteria.yaml'],
    ['profile/writing-style (conflicted copy).md', 'profile/writing-style.md'],
    // OneDrive: the computer's name, with a number for a second copy.
    ['profile/profile-DESKTOP-1.yaml', 'profile/profile.yaml'],
    ['profile/profile-LAPTOP7K2.yaml', 'profile/profile.yaml'],
    // Google Drive and iCloud.
    [`jobs/${JOB}/job (1).yaml`, `jobs/${JOB}/job.yaml`],
    [`jobs/${JOB}/job 2.yaml`, `jobs/${JOB}/job.yaml`],
    // Syncthing.
    [
      `jobs/${JOB}/evaluation.sync-conflict-20261219-101503-ABCDEF7.yaml`,
      `jobs/${JOB}/evaluation.yaml`,
    ],
    ['career-aid (conflicted copy).json', 'career-aid.json'],
    [`jobs/${JOB}/posting/text (1).md`, `jobs/${JOB}/posting/text.md`],
    [`cv/themes/${JOB}-DESKTOP.yaml`, `cv/themes/${JOB}.yaml`],
    ['usage/2026-12 (1).jsonl', 'usage/2026-12.jsonl'],
    [`searches/runs/2026-12-19-${JOB}-PC.yaml`, `searches/runs/2026-12-19-${JOB}.yaml`],
    // Two suffixes: a copy of a copy.
    ['profile/profile (1) (1).yaml', 'profile/profile.yaml'],
  ])('%s is a copy of %s', (path, original) => {
    expect(conflictOriginalOf(path)).toBe(original);
  });

  it.each([
    'profile/profile.yaml',
    'profile/writing-style.md',
    `jobs/${JOB}/job.yaml`,
    'usage/2026-12.jsonl',
    'profile/notes.md',
    'profile/profile-notes.yaml',
    'profile/profile.yaml.bak',
    'profile/other (1).yaml',
    `jobs/${JOB}/posting/page (1).pdf`,
    'README (1).md',
    '.lock (1)',
  ])('%s is no conflict copy', (path) => {
    expect(conflictOriginalOf(path)).toBeNull();
  });
});

describe('findConflictCopies', () => {
  it('lists every copy in the folder by path, and changes nothing', async () => {
    const platform = new InMemoryPlatform();
    const folder = platform.folder('/data');
    const files: Record<string, string> = {
      'career-aid.json': '{}',
      'career-aid (1).json': '{}',
      'profile/profile.yaml': 'a',
      'profile/profile-DESKTOP-1.yaml': 'b',
      'profile/notes (1).md': 'c',
      [`jobs/${JOB}/job.yaml`]: 'd',
      [`jobs/${JOB}/job 2.yaml`]: 'e',
      [`jobs/${JOB}/posting/text (1).md`]: 'f',
      [`jobs/${JOB}/posting/images/x (1).png`]: 'g',
      [`applications/${JOB}/snapshots/${JOB}/cv (1).pdf`]: 'h',
      '.quarantine/2026-12-19T101503Z/profile/profile (1).yaml': 'i',
      '.backups/profile (1).yaml': 'j',
      'other/profile (1).yaml': 'k',
    };
    for (const [path, text] of Object.entries(files)) {
      await folder.mkdir(path.split('/').slice(0, -1).join('/'));
      await folder.writeAtomic(path, text);
    }

    expect(await findConflictCopies(folder)).toEqual([
      { kind: 'conflict-copy', path: 'career-aid (1).json', original: 'career-aid.json' },
      { kind: 'conflict-copy', path: `jobs/${JOB}/job 2.yaml`, original: `jobs/${JOB}/job.yaml` },
      {
        kind: 'conflict-copy',
        path: `jobs/${JOB}/posting/text (1).md`,
        original: `jobs/${JOB}/posting/text.md`,
      },
      {
        kind: 'conflict-copy',
        path: 'profile/profile-DESKTOP-1.yaml',
        original: 'profile/profile.yaml',
      },
    ]);
    for (const [path, text] of Object.entries(files))
      expect(await folder.readText(path)).toBe(text);
  });

  it('skips folders whose name no data file uses, and copies of whole folders', async () => {
    const platform = new InMemoryPlatform();
    const folder = platform.folder('/data');
    await folder.mkdir(`jobs/${JOB} (1)`);
    await folder.writeAtomic(`jobs/${JOB} (1)/job (1).yaml`, 'x');
    expect(await findConflictCopies(folder)).toEqual([]);
  });

  it('skips a folder that is gone by the time it is listed', async () => {
    const platform = new InMemoryPlatform();
    const real = platform.folder('/data');
    await real.mkdir(`jobs/${JOB}`);
    await real.writeAtomic('profile (1).yaml', 'x');
    const folder = wrapFolder(real, {
      list: (dir) =>
        dir === `jobs/${JOB}` ? Promise.reject(new FileError('not-found', dir)) : real.list(dir),
    });
    expect(await findConflictCopies(folder)).toEqual([]);
  });

  it('passes on a disk error', async () => {
    const real = new InMemoryPlatform().folder('/data');
    const folder = wrapFolder(real, { list: (dir) => Promise.reject(new FileError('io', dir)) });
    await expect(findConflictCopies(folder)).rejects.toMatchObject({ code: 'io' });
  });

  it('finds nothing in an empty folder', async () => {
    expect(await findConflictCopies(new InMemoryPlatform().folder('/data'))).toEqual([]);
  });
});
