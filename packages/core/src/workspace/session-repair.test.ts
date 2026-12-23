import { describe, expect, it, vi } from 'vitest';

import { loadAppConfig } from '../app-config/app-config';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { createDataFolder } from '../repository/create';
import { createRepository } from '../repository/repository';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '../repository/testing/manifest-fields';
import { sampleValue } from '../schema/testing/sample';
import { lockByOther } from '../validation/testing/helpers';
import { type WorkspaceDeps, createWorkspaceSession } from './session';
import type { RepairIssue } from './state';

const NOW = '2026-12-23T10:00:00Z';
const ROOT = '/data';
const id = (n: number) => `01JF${String(n).padStart(22, '0')}`;
const JOB = id(1);
const OTHER = id(2);
const JOB_PATH = `jobs/${JOB}/job.yaml`;
const COPY = 'profile/profile (conflicted copy).yaml';

/** A data folder with one valid job, unlocked; the session opens it with `open()`. */
async function setup() {
  const platform = new InMemoryPlatform({ now: NOW });
  const made = await createDataFolder(platform, ROOT, FIELDS);
  await made.lock.release();
  const folder = platform.folder(ROOT);
  await createRepository(folder).write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
  const config = await loadAppConfig(platform);
  const picks: string[] = [];
  const reveal = vi.fn<WorkspaceDeps['reveal']>(() => Promise.resolve(true));
  const session = createWorkspaceSession({
    platform,
    config,
    appVersion: '0.2.0',
    userName: 'jane',
    pickFolder: () => Promise.resolve(picks.shift() ?? null),
    demo: { create: () => Promise.reject(new Error('no demo')), discard: () => Promise.resolve() },
    log: () => undefined,
    reveal,
    showFolder: () => Promise.resolve(true),
  });
  const open = async () => {
    picks.push(ROOT);
    const result = await session.open();
    if (result.outcome !== 'opened') throw new Error(result.outcome);
    return result.state;
  };
  return { platform, folder, session, reveal, open };
}

const only = async (session: ReturnType<typeof createWorkspaceSession>): Promise<RepairIssue> => {
  const { issues } = await session.repair.list();
  expect(issues).toHaveLength(1);
  return issues[0] as RepairIssue;
};

/** The job's text with `title` replaced by a number: valid YAML, the wrong shape. */
const brokenJob = (text: string) => text.replace(/^title: .*$/m, 'title: 42');

describe('repair center: invalid files', () => {
  it('lists a quarantined file with what failed and its actions', async () => {
    const { folder, session, open } = await setup();
    await folder.writeAtomic(JOB_PATH, brokenJob(await folder.readText(JOB_PATH)));
    const state = await open();
    expect(state.issues).toEqual({ files: 1, references: 0, conflicts: 0 });
    const issue = await only(session);
    expect(issue).toMatchObject({
      kind: 'invalid-file',
      path: JOB_PATH,
      error: 'schema',
      fields: [{ path: ['title'] }],
      actions: ['revalidate', 'restore', 'open', 'show', 'discard'],
    });
    expect(issue.kind === 'invalid-file' && issue.quarantinedTo).toMatch(
      new RegExp(`^\\.quarantine/.+/${JOB_PATH}$`),
    );
  });

  it('puts a fixed quarantined copy back, keeps the copy, and clears the issue', async () => {
    const { folder, session, open } = await setup();
    const good = await folder.readText(JOB_PATH);
    await folder.writeAtomic(JOB_PATH, brokenJob(good));
    await open();
    const issue = await only(session);
    if (issue.kind !== 'invalid-file' || !issue.quarantinedTo) throw new Error('not quarantined');
    // The person fixes the copy in the editor.
    await folder.writeAtomic(issue.quarantinedTo, good);

    const result = await session.repair.revalidate(issue.id);
    expect(result).toEqual({ outcome: 'applied', list: { issues: [], readOnly: false } });
    expect(await folder.readText(JOB_PATH)).toBe(good);
    expect(await folder.kindOf(issue.quarantinedTo)).toBe('file');
    await expect(session.state()).resolves.toMatchObject({
      issues: { files: 0, references: 0, conflicts: 0 },
    });
  });

  it('says how a copy still fails, and writes nothing', async () => {
    const { folder, session, open } = await setup();
    await folder.writeAtomic(JOB_PATH, brokenJob(await folder.readText(JOB_PATH)));
    await open();
    const issue = await only(session);
    if (issue.kind !== 'invalid-file' || !issue.quarantinedTo) throw new Error('not quarantined');
    await folder.writeAtomic(issue.quarantinedTo, 'title: [unclosed\n');

    const result = await session.repair.revalidate(issue.id);
    expect(result.outcome).toBe('still-invalid');
    expect(result.list.issues).toMatchObject([{ id: issue.id, error: 'parse' }]);
    expect(await folder.kindOf(JOB_PATH)).toBeNull();
  });

  it('restores a quarantined file from the daily backup made at an earlier open', async () => {
    const { folder, session, open } = await setup();
    const good = await folder.readText(JOB_PATH);
    await open(); // makes today's backup, with the good job
    await session.close();
    await folder.writeAtomic(JOB_PATH, brokenJob(good));
    await open();
    const issue = await only(session);

    const sources = await session.repair.restoreSources(issue.id);
    expect(sources).toHaveLength(1);
    expect(sources?.[0]).toMatchObject({ kind: 'backup', at: NOW.replace('Z', '.000Z') });
    const result = await session.repair.restore(issue.id);
    expect(result.outcome).toBe('applied');
    expect(result.list.issues).toEqual([]);
    expect(await folder.readText(JOB_PATH)).toBe(good);
  });

  it('answers no-source when no backup holds the file', async () => {
    const { folder, session, open } = await setup();
    await folder.writeAtomic(JOB_PATH, brokenJob(await folder.readText(JOB_PATH)));
    await open();
    const issue = await only(session);
    await expect(session.repair.restoreSources(issue.id)).resolves.toEqual([]);
    await expect(session.repair.restore(issue.id)).resolves.toMatchObject({
      outcome: 'no-source',
      list: { issues: [{ id: issue.id }] },
    });
  });

  it('keeps a quarantined file listed when the folder is checked again, until its path is used', async () => {
    const { folder, session, open } = await setup();
    const good = await folder.readText(JOB_PATH);
    await folder.writeAtomic(JOB_PATH, brokenJob(good));
    await open();
    const issue = await only(session);

    await expect(session.repair.revalidateAll()).resolves.toMatchObject({
      outcome: 'checked',
      list: { issues: [{ id: issue.id }] },
    });
    await folder.writeAtomic(JOB_PATH, good);
    await expect(session.repair.revalidateAll()).resolves.toMatchObject({
      outcome: 'checked',
      list: { issues: [] },
    });
  });

  it('hides a discarded file and leaves its copy in the quarantine', async () => {
    const { folder, session, open } = await setup();
    await folder.writeAtomic(JOB_PATH, brokenJob(await folder.readText(JOB_PATH)));
    await open();
    const issue = await only(session);

    await expect(session.repair.discard(issue.id)).resolves.toEqual({
      outcome: 'discarded',
      list: { issues: [], readOnly: false },
    });
    await expect(session.state()).resolves.toMatchObject({ issues: { files: 0 } });
    if (issue.kind !== 'invalid-file' || !issue.quarantinedTo) throw new Error('not quarantined');
    expect(await folder.kindOf(issue.quarantinedTo)).toBe('file');
    // Still hidden after another check.
    await expect(session.repair.revalidateAll()).resolves.toMatchObject({ list: { issues: [] } });
  });
});

describe('repair center: references and conflict copies', () => {
  it('applies a suggested fix and checks the folder again', async () => {
    const { folder, session, open } = await setup();
    await createRepository(folder).write(
      'job',
      { 'job-id': JOB },
      sampleValue('job', { id: OTHER }),
    );
    await open();
    const issue = await only(session);
    expect(issue).toMatchObject({
      kind: 'id-mismatch',
      path: JOB_PATH,
      fileId: OTHER,
      folderId: JOB,
      actions: ['apply-fix', 'open', 'show', 'revalidate', 'discard'],
    });

    await expect(session.repair.applyFix(issue.id)).resolves.toMatchObject({
      outcome: 'applied',
      list: { issues: [] },
    });
    await expect(session.state()).resolves.toMatchObject({ issues: { references: 0 } });
  });

  it('keeps version history recording after the folder was checked again', async () => {
    const { folder, session, open } = await setup();
    const repository = createRepository(folder);
    const manifest = await repository.read('manifest', {});
    await repository.write('manifest', {}, { ...manifest, versionHistory: true });
    await repository.write('job', { 'job-id': JOB }, sampleValue('job', { id: OTHER }));
    await open();
    await session.repair.revalidateAll();
    const issue = await only(session);
    await expect(session.repair.applyFix(issue.id)).resolves.toMatchObject({ outcome: 'applied' });
    await session.close();
    const commits = await folder.git().log(JOB_PATH);
    expect(commits[0]?.subject).toMatch(/job/i);
    expect(commits.length).toBeGreaterThan(1);
  });

  it('moves a discarded conflict copy to the quarantine', async () => {
    const { folder, session, open } = await setup();
    await folder.writeAtomic(COPY, 'name: x\n');
    await open();
    const issue = await only(session);
    expect(issue).toMatchObject({
      kind: 'conflict-copy',
      path: COPY,
      original: 'profile/profile.yaml',
    });

    await expect(session.repair.discard(issue.id)).resolves.toMatchObject({
      outcome: 'discarded',
      list: { issues: [] },
    });
    expect(await folder.kindOf(COPY)).toBeNull();
    const runs = await folder.list('.quarantine');
    expect(runs).toHaveLength(1);
    expect(await folder.kindOf(`.quarantine/${runs[0]?.name ?? ''}/${COPY}`)).toBe('file');
  });
});

describe('repair center: ids, reveal and read-only folders', () => {
  it('answers not-found for an unknown id and not-allowed for an action the issue lacks', async () => {
    const { folder, session, open } = await setup();
    await folder.writeAtomic(COPY, 'name: x\n');
    await open();
    const issue = await only(session);
    await expect(session.repair.applyFix('nope')).resolves.toMatchObject({ outcome: 'not-found' });
    await expect(session.repair.applyFix(issue.id)).resolves.toMatchObject({
      outcome: 'not-allowed',
    });
    await expect(session.repair.restoreSources(issue.id)).resolves.toBeNull();
  });

  it('opens a quarantined copy, and shows the nearest folder of a missing file', async () => {
    const { folder, session, reveal, open } = await setup();
    await folder.writeAtomic(JOB_PATH, brokenJob(await folder.readText(JOB_PATH)));
    await open();
    const issue = await only(session);
    if (issue.kind !== 'invalid-file' || !issue.quarantinedTo) throw new Error('not quarantined');

    await expect(session.repair.reveal(issue.id, 'open')).resolves.toMatchObject({
      outcome: 'revealed',
    });
    expect(reveal).toHaveBeenLastCalledWith(ROOT, issue.quarantinedTo, 'open');

    reveal.mockResolvedValueOnce(false);
    await expect(session.repair.reveal(issue.id, 'show')).resolves.toMatchObject({
      outcome: 'reveal-failed',
    });
  });

  it('offers only open, show and revalidate on a folder another process holds', async () => {
    const { folder, platform, session, open } = await setup();
    await createRepository(folder).write(
      'job',
      { 'job-id': JOB },
      sampleValue('job', { id: OTHER }),
    );
    await lockByOther(platform, ROOT);
    const state = await open();
    expect(state.readOnly).not.toBeNull();
    const issue = await only(session);
    expect(issue.actions).toEqual(['open', 'show', 'revalidate']);
    await expect(session.repair.applyFix(issue.id)).resolves.toMatchObject({
      outcome: 'not-allowed',
      list: { readOnly: true },
    });
    expect((await folder.readText(JOB_PATH)).includes(OTHER)).toBe(true);
  });

  it('closes the folder when a check finds it no longer opens, and says why', async () => {
    const { platform, session, open } = await setup();
    await open();
    platform.removeTree(`${ROOT}/career-aid.json`);
    await expect(session.repair.revalidateAll()).resolves.toEqual({
      outcome: 'closed',
      list: { issues: [], readOnly: true },
    });
    await expect(session.state()).resolves.toMatchObject({
      status: 'none',
      lastFolder: { path: ROOT, problem: 'manifest-missing' },
    });
  });
});
