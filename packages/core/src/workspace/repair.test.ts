import { describe, expect, it } from 'vitest';

import { createHistory } from '../history/history';
import { isRecord, jsonText } from '../json';
import type { Migration } from '../migration/migration';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { type WriteLock, acquireLock } from '../platform/lock';
import { createDataFolder } from '../repository/create';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '../repository/testing/manifest-fields';
import { createRepository } from '../repository/repository';
import { sampleValue } from '../schema/testing/sample';
import type { FileIssue } from '../validation/open-folder';
import {
  type Findings,
  actionsFor,
  carryQuarantined,
  issueId,
  putBack,
  revealTarget,
  toRepairIssue,
} from './repair';

const ROOT = '/data';
const JOB = '01JF0000000000000000000001';
const JOB_PATH = `jobs/${JOB}/job.yaml`;
const RUN = '.quarantine/2026-12-23T100000Z';
const COPY = `${RUN}/${JOB_PATH}`;

const quarantined: FileIssue = {
  kind: 'invalid-file',
  path: JOB_PATH,
  code: 'schema',
  issues: [{ path: ['title'], code: 'invalid_type', message: 'Expected string' }],
  quarantinedTo: COPY,
};

/** A data folder whose job was quarantined with `text` at version `schemaVersion`. */
async function world(text: string, schemaVersion = 1) {
  const platform = new InMemoryPlatform({ now: '2026-12-23T10:00:00Z' });
  const made = await createDataFolder(platform, ROOT, FIELDS);
  await made.lock.release();
  const lock = (await acquireLock(platform, platform.folder(ROOT))) as WriteLock;
  const { folder } = lock;
  await folder.mkdir(`${RUN}/jobs/${JOB}`);
  await folder.writeAtomic(COPY, text);
  const reason = {
    app: 'career-aid',
    quarantinedAt: '2026-12-23T10:00:00Z',
    files: [{ path: JOB_PATH, error: 'schema', issues: [], schemaVersion }],
  };
  await folder.writeAtomic(`${RUN}/reason.json`, jsonText(reason));
  const history = createHistory(platform, folder);
  return { platform, lock, folder, history };
}

async function jobText(): Promise<string> {
  const platform = new InMemoryPlatform();
  const folder = platform.folder('/x');
  await folder.mkdir('');
  await createRepository(folder).write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
  return folder.readText(JOB_PATH);
}

describe('repair issues', () => {
  it('gives an issue found again the same id', () => {
    expect(issueId(quarantined)).toBe(issueId({ ...quarantined }));
    expect(issueId({ ...quarantined, quarantinedTo: null })).toBe(`invalid-file:${JOB_PATH}`);
  });

  it('offers only open, show and revalidate when read-only', () => {
    expect(actionsFor(quarantined, false)).toContain('restore');
    expect(actionsFor(quarantined, true)).toEqual(['revalidate', 'open', 'show']);
  });

  it('sends field paths and codes, never the Zod message', () => {
    expect(toRepairIssue(quarantined, false)).toMatchObject({
      line: null,
      fields: [{ path: ['title'], code: 'invalid_type' }],
    });
    expect(JSON.stringify(toRepairIssue(quarantined, false))).not.toContain('Expected');
  });
});

describe('carryQuarantined', () => {
  const none: Findings = { files: [], references: [], conflicts: [] };

  it('keeps an earlier quarantined file while its path is empty', async () => {
    const { folder } = await world('x');
    await expect(carryQuarantined(folder, [quarantined], none)).resolves.toMatchObject({
      files: [quarantined],
    });
  });

  it('drops it once a file is at its path, or the new check found that path itself', async () => {
    const { folder } = await world('x');
    const again = { ...quarantined, quarantinedTo: `.quarantine/later/${JOB_PATH}` };
    expect(
      (await carryQuarantined(folder, [quarantined], { ...none, files: [again] })).files,
    ).toEqual([again]);
    await folder.mkdir(`jobs/${JOB}`);
    await folder.writeAtomic(JOB_PATH, 'x');
    expect((await carryQuarantined(folder, [quarantined], none)).files).toEqual([]);
  });
});

describe('revealTarget', () => {
  it('opens only a file, and shows the nearest folder that exists', async () => {
    const { folder } = await world('x');
    await expect(revealTarget(folder, quarantined, 'open')).resolves.toBe(COPY);
    const inPlace = { ...quarantined, quarantinedTo: null };
    await expect(revealTarget(folder, inPlace, 'open')).resolves.toBeNull();
    await expect(revealTarget(folder, inPlace, 'show')).resolves.toBe('jobs');
  });
});

describe('putBack', () => {
  it('migrates the copy from the version reason.json recorded, then writes it back', async () => {
    const good = await jobText();
    const { lock, folder, history } = await world(good.replace(/^title: .*$/m, 'title: 42'));
    // An imagined version 2 that turns a numeric title into text.
    const toV2: Migration = {
      to: 2,
      description: 'titles become text',
      files: {
        job: (value) =>
          isRecord(value) && typeof value['title'] === 'number'
            ? { ...value, title: String(value['title']) }
            : value,
      },
    };
    await expect(
      putBack({ lock, history, target: 2, migrations: [toV2] }, quarantined),
    ).resolves.toEqual({ outcome: 'applied' });
    expect(await folder.readText(JOB_PATH)).toMatch(/^title: "42"$/m);
    expect(await folder.kindOf(COPY)).toBe('file');
  });

  it('reports a copy with no way from its version as still invalid, as found', async () => {
    const { lock, history } = await world('title: 42\n', 1);
    await expect(
      putBack({ lock, history, target: 3, migrations: [] }, quarantined),
    ).resolves.toEqual({ outcome: 'still-invalid', failure: quarantined });
  });

  it('reports a copy a transform fails on as still invalid, as found', async () => {
    const { lock, history } = await world('- a list\n', 1);
    const throws: Migration = {
      to: 2,
      description: 'expects an object',
      files: {
        job: (value) => {
          if (!isRecord(value)) throw new TypeError('not an object');
          return value;
        },
      },
    };
    await expect(
      putBack({ lock, history, target: 2, migrations: [throws] }, quarantined),
    ).resolves.toEqual({ outcome: 'still-invalid', failure: quarantined });
  });

  it('is blocked by a folder at the path and stale once a file is there', async () => {
    const { lock, folder, history } = await world(await jobText());
    await folder.mkdir(JOB_PATH);
    await expect(putBack({ lock, history, target: 1 }, quarantined)).resolves.toEqual({
      outcome: 'blocked',
    });
  });

  it('is stale when a file is at the path already or the copy is gone', async () => {
    const { lock, folder, history } = await world(await jobText());
    const gone = { ...quarantined, quarantinedTo: `.quarantine/gone/${JOB_PATH}` };
    await expect(putBack({ lock, history, target: 1 }, gone)).resolves.toEqual({
      outcome: 'stale',
    });
    await folder.mkdir(`jobs/${JOB}`);
    await folder.writeAtomic(JOB_PATH, 'x');
    await expect(putBack({ lock, history, target: 1 }, quarantined)).resolves.toEqual({
      outcome: 'stale',
    });
  });
});
