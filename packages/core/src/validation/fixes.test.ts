import { describe, expect, it } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { createDataFolder } from '../repository/create';
import { createRepository } from '../repository/repository';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '../repository/testing/manifest-fields';
import { Submission } from '../schema/application';
import { Bullet, ExperienceItem } from '../schema/profile';
import { sampleOf, sampleValue } from '../schema/testing/sample';
import { type FixDeps, applyFix, pathRestoreSources, restorePath, restoreSources } from './fixes';
import { type OpenedFolder, openDataFolder } from './open-folder';
import type { ReferenceIssue } from './references';

const ROOT = '/data';
const id = (n: number) => `01JF${String(n).padStart(22, '0')}`;
const JOB = id(1);
const APP = id(2);
const VARIANT = id(3);
const ITEM = id(4);
const BULLET = id(5);
const HEADLINE = id(6);
const SUMMARY = id(7);
const SUBMISSION = id(8);
const GONE = id(9);
const OTHER = id(10);

const JOB_PATH = `jobs/${JOB}/job.yaml`;
const VARIANT_PATH = `cv/variants/${VARIANT}/variant.yaml`;
const SNAPSHOT = `applications/${APP}/snapshots/${SUBMISSION}`;
const ABC_HASH = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

const text = { de: 'x' };
const profile = () =>
  sampleValue('profile', {
    headlines: [{ id: HEADLINE, provenance: { source: 'manual', verified: true }, text, tags: [] }],
    summaries: [{ id: SUMMARY, provenance: { source: 'manual', verified: true }, text, tags: [] }],
    experience: [
      sampleOf(ExperienceItem, { id: ITEM, bullets: [sampleOf(Bullet, { id: BULLET })] }),
    ],
  });

const variant = (fields: Record<string, unknown> = {}) =>
  sampleValue('cv-variant', {
    id: VARIANT,
    headlineId: HEADLINE,
    summaryId: SUMMARY,
    sections: [{ kind: 'experience', items: [{ itemId: ITEM, bulletIds: [BULLET] }] }],
    ...fields,
  });

const submission = sampleOf(Submission, {
  id: SUBMISSION,
  files: [{ path: 'cv.pdf', sha256: ABC_HASH, role: 'cv' }],
});

/** A data folder with a profile, a job and an application for it, unlocked. */
async function world() {
  const platform = new InMemoryPlatform({ now: '2026-12-19T10:00:00Z' });
  const made = await createDataFolder(platform, ROOT, FIELDS);
  await made.lock.release();
  const folder = platform.folder(ROOT);
  const repository = createRepository(folder);
  await repository.write('profile', {}, profile());
  await repository.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
  await repository.write(
    'application',
    { 'app-id': APP },
    sampleValue('application', { id: APP, jobId: JOB, submissions: [submission] }),
  );
  await folder.mkdir(SNAPSHOT);
  await folder.writeAtomic(`${SNAPSHOT}/cv.pdf`, 'abc');

  /** Open the folder as the app does; the caller closes it with `close`. */
  async function open(): Promise<OpenedFolder & { deps: FixDeps; close: () => Promise<unknown> }> {
    const result = await openDataFolder(platform, ROOT);
    if (result.outcome !== 'opened') throw new Error(result.outcome);
    const { lock } = result;
    if (lock.mode !== 'write') throw new Error('read-only');
    if (result.manifest.versionHistory === true) await result.history.open();
    return {
      ...result,
      deps: {
        platform,
        lock,
        repository: result.repository,
        backups: result.backups,
        history: result.history,
      },
      close: () => lock.release(),
    };
  }
  return { platform, folder, repository, open };
}

function only<K extends ReferenceIssue['kind']>(
  issues: ReferenceIssue[],
  kind: K,
): Extract<ReferenceIssue, { kind: K }> {
  const found = issues.filter((issue) => issue.kind === kind);
  if (found.length !== 1) throw new Error(`Expected one ${kind}, got ${String(found.length)}`);
  return found[0] as Extract<ReferenceIssue, { kind: K }>;
}

describe('restore-file: a missing job', () => {
  it('restores the job from the newest backup that holds it, after a backup of now', async () => {
    const { platform, folder, open } = await world();
    let opened = await open();
    const { backup } = await opened.backups.backupNow('daily');
    await opened.close();
    platform.advance(1000);
    platform.removeTree(`${ROOT}/jobs/${JOB}`);

    opened = await open();
    const issue = only(opened.references, 'missing-job');
    expect(await restoreSources(opened.deps, issue)).toEqual([
      { kind: 'backup', name: backup.name, at: backup.at },
    ]);
    expect(await applyFix(opened.deps, issue)).toEqual({
      outcome: 'applied',
      path: JOB_PATH,
      alsoWritten: [],
    });
    expect(await folder.kindOf(JOB_PATH)).toBe('file');
    expect((await opened.backups.list()).map((b) => b.reason)).toContain('before-restore');
  });

  it('says so when no backup holds the job, and writes nothing', async () => {
    const { platform, folder, open } = await world();
    platform.removeTree(`${ROOT}/jobs/${JOB}`);
    const opened = await open();
    const issue = only(opened.references, 'missing-job');
    expect(await restoreSources(opened.deps, issue)).toEqual([]);
    expect(await applyFix(opened.deps, issue)).toEqual({ outcome: 'no-source' });
    expect(await folder.kindOf(JOB_PATH)).toBeNull();
    expect(await opened.backups.list()).toEqual([]);
  });

  it('is stale when the job came back or the application moved to another job', async () => {
    const { platform, open, repository } = await world();
    let opened = await open();
    await opened.backups.backupNow('daily');
    await opened.close();
    platform.removeTree(`${ROOT}/jobs/${JOB}`);
    opened = await open();
    const issue = only(opened.references, 'missing-job');

    await repository.write('job', { 'job-id': JOB }, sampleValue('job', { id: JOB }));
    expect(await applyFix(opened.deps, issue)).toEqual({ outcome: 'stale' });

    platform.removeTree(`${ROOT}/jobs/${JOB}`);
    const app = await repository.read('application', { 'app-id': APP });
    await repository.write('application', { 'app-id': APP }, { ...app, jobId: OTHER });
    expect(await applyFix(opened.deps, issue)).toEqual({ outcome: 'stale' });
  });

  it('restores from the version history when it is on, newest first among all sources', async () => {
    const { platform, folder, open } = await world();
    let opened = await open();
    const { backup } = await opened.backups.backupNow('daily');
    platform.advance(60_000);
    const first = await opened.history.enable();
    await opened.close();
    platform.advance(60_000);
    platform.removeTree(`${ROOT}/jobs/${JOB}`);

    opened = await open();
    const issue = only(opened.references, 'missing-job');
    const sources = await restoreSources(opened.deps, issue);
    expect(sources).toEqual([
      { kind: 'commit', id: first?.id, at: first?.at },
      { kind: 'backup', name: backup.name, at: backup.at },
    ]);
    expect(await applyFix(opened.deps, issue)).toEqual({
      outcome: 'applied',
      path: JOB_PATH,
      alsoWritten: [],
    });
    expect(await folder.kindOf(JOB_PATH)).toBe('file');
    const subjects = (await folder.git().log()).map((c) => c.subject);
    expect(subjects.slice(0, 2)).toEqual([
      'Restored job from 2026-12-19 10:01 UTC',
      // Opening committed the deletion already, so the restore needed no commit before it.
      'Changes made outside the app',
    ]);
  });

  it('uses the source it is given, and refuses one that does not hold the file', async () => {
    const { platform, open } = await world();
    let opened = await open();
    const { backup: old } = await opened.backups.backupNow('daily');
    await opened.close();
    platform.advance(1000);
    platform.removeTree(`${ROOT}/jobs/${JOB}`);
    opened = await open();
    const { backup: without } = await opened.backups.backupNow('before-restore');
    const issue = only(opened.references, 'missing-job');

    const wrong = { kind: 'backup', name: without.name, at: without.at } as const;
    expect(await applyFix(opened.deps, issue, { source: wrong })).toEqual({ outcome: 'no-source' });
    const right = { kind: 'backup', name: old.name, at: old.at } as const;
    expect(await applyFix(opened.deps, issue, { source: right })).toEqual({
      outcome: 'applied',
      path: JOB_PATH,
      alsoWritten: [],
    });
  });
});

describe('restore-file: what stands in the way', () => {
  it('is blocked by a folder where the job file goes, and writes nothing', async () => {
    const { platform, folder, open } = await world();
    let opened = await open();
    await opened.backups.backupNow('daily');
    await opened.close();
    platform.removeTree(`${ROOT}/jobs/${JOB}`);
    opened = await open();
    const issue = only(opened.references, 'missing-job');
    await folder.mkdir(JOB_PATH);
    expect(await applyFix(opened.deps, issue)).toEqual({ outcome: 'blocked', path: JOB_PATH });
    expect(await folder.kindOf(JOB_PATH)).toBe('directory');
    expect((await opened.backups.list()).map((b) => b.reason)).toEqual(['daily']);
  });

  it('does not take a commit as a source once history is off', async () => {
    const { platform, open } = await world();
    let opened = await open();
    const first = await opened.history.enable();
    await opened.close();
    platform.removeTree(`${ROOT}/jobs/${JOB}`);
    opened = await open();
    const issue = only(opened.references, 'missing-job');
    await opened.history.disable();
    const source = { kind: 'commit', id: first?.id ?? '', at: first?.at ?? new Date() } as const;
    expect(await applyFix(opened.deps, issue, { source })).toEqual({ outcome: 'no-source' });
  });
});

describe('restore-file: a snapshot file', () => {
  it('offers only sources with the recorded hash, and restores the file that was sent', async () => {
    const { platform, folder, open } = await world();
    let opened = await open();
    const { backup: good } = await opened.backups.backupNow('daily');
    await opened.close();
    platform.advance(1000);
    await folder.writeAtomic(`${SNAPSHOT}/cv.pdf`, 'xyz');

    opened = await open();
    await opened.backups.backupNow('before-restore'); // holds the changed file: not a source
    const issue = only(opened.references, 'snapshot-file-changed');
    expect(await restoreSources(opened.deps, issue)).toEqual([
      { kind: 'backup', name: good.name, at: good.at },
    ]);
    expect(await applyFix(opened.deps, issue)).toEqual({
      outcome: 'applied',
      path: `${SNAPSHOT}/cv.pdf`,
      alsoWritten: [],
    });
    expect(await folder.readText(`${SNAPSHOT}/cv.pdf`)).toBe('abc');
  });

  it('is stale when the file already has its recorded hash again', async () => {
    const { platform, folder, open } = await world();
    platform.removeTree(`${ROOT}/${SNAPSHOT}/cv.pdf`);
    const opened = await open();
    const issue = only(opened.references, 'snapshot-file-missing');
    await folder.writeAtomic(`${SNAPSHOT}/cv.pdf`, 'abc');
    expect(await applyFix(opened.deps, issue)).toEqual({ outcome: 'stale' });
  });
});

describe('remove-reference', () => {
  async function withVariant(value: ReturnType<typeof variant>) {
    const w = await world();
    await w.repository.write('cv-variant', { 'variant-id': VARIANT }, value);
    const opened = await w.open();
    return { ...w, opened };
  }

  it('drops a headline that is gone, keeping the rest of the file', async () => {
    const review = { sectionsRead: [], notes: '', changedSinceApproval: false };
    const { opened, repository, folder } = await withVariant(variant({ headlineId: GONE, review }));
    await folder.writeAtomic(VARIANT_PATH, `# my notes\n${await folder.readText(VARIANT_PATH)}`);
    const issue = only(opened.references, 'missing-profile-item');
    expect(await applyFix(opened.deps, issue)).toEqual({
      outcome: 'applied',
      path: VARIANT_PATH,
      alsoWritten: [],
    });
    const after = await repository.read('cv-variant', { 'variant-id': VARIANT });
    expect(after.headlineId).toBeUndefined();
    expect(after.updatedAt).toBe('2026-12-19T10:00:00.000Z');
    expect(after.review.changedSinceApproval).toBe(false);
    expect(after.sections).toEqual(variant().sections);
    expect(await folder.readText(VARIANT_PATH)).toMatch(/^# my notes\n/);
  });

  it('drops an item that is gone, and only that one', async () => {
    const sections = [
      { kind: 'experience', items: [{ itemId: GONE }, { itemId: ITEM, bulletIds: [BULLET] }] },
    ];
    const { opened, repository } = await withVariant(variant({ sections }));
    expect(await applyFix(opened.deps, only(opened.references, 'missing-profile-item'))).toEqual({
      outcome: 'applied',
      path: VARIANT_PATH,
      alsoWritten: [],
    });
    const after = await repository.read('cv-variant', { 'variant-id': VARIANT });
    expect(after.sections[0]?.items).toEqual([{ itemId: ITEM, bulletIds: [BULLET] }]);
  });

  it('drops a chosen bullet that is gone; with none left, the item shows none', async () => {
    const sections = [{ kind: 'experience', items: [{ itemId: ITEM, bulletIds: [GONE] }] }];
    const { opened, repository } = await withVariant(variant({ sections }));
    await applyFix(opened.deps, only(opened.references, 'missing-profile-item'));
    const after = await repository.read('cv-variant', { 'variant-id': VARIANT });
    // Not left out: an absent list would mean all of the item's bullets.
    expect(after.sections[0]?.items[0]?.bulletIds).toEqual([]);
  });

  it('drops the new wording of a bullet that is gone, and an override left empty', async () => {
    const sections = [
      {
        kind: 'experience',
        items: [{ itemId: ITEM, override: { bullets: [{ bulletId: GONE, text: 'y' }] } }],
      },
    ];
    const { opened, repository } = await withVariant(variant({ sections }));
    await applyFix(opened.deps, only(opened.references, 'missing-profile-item'));
    const after = await repository.read('cv-variant', { 'variant-id': VARIANT });
    expect(after.sections[0]?.items[0]).toEqual({ itemId: ITEM });
  });

  it('flags an approved variant as changed since approval, keeping the approval', async () => {
    const approved = variant({ headlineId: GONE });
    const review = { ...approved.review, approvedAt: '2026-12-01T09:00:00Z' };
    const { opened, repository } = await withVariant({ ...approved, review });
    await applyFix(opened.deps, only(opened.references, 'missing-profile-item'));
    const after = await repository.read('cv-variant', { 'variant-id': VARIANT });
    expect(after.review).toEqual({ ...review, changedSinceApproval: true });
  });

  it('notes the save for the version history', async () => {
    const w = await world();
    await w.repository.write(
      'cv-variant',
      { 'variant-id': VARIANT },
      variant({ headlineId: GONE }),
    );
    let opened = await w.open();
    await opened.history.enable();
    await opened.close();
    opened = await w.open();
    await applyFix(opened.deps, only(opened.references, 'missing-profile-item'));
    const commit = await opened.history.flush();
    expect(commit?.subject).toMatch(/^Updated CV variant/);
  });

  it('is stale when the reference moved, resolves, or the file no longer reads', async () => {
    const sections = [{ kind: 'experience', items: [{ itemId: GONE }] }];
    const { opened, repository, folder } = await withVariant(variant({ sections }));
    const issue = only(opened.references, 'missing-profile-item');

    // Another item in its place.
    await repository.write('cv-variant', { 'variant-id': VARIANT }, variant());
    expect(await applyFix(opened.deps, issue)).toEqual({ outcome: 'stale' });

    // The item is back in the profile.
    await repository.write('cv-variant', { 'variant-id': VARIANT }, variant({ sections }));
    const p = profile();
    await repository.write(
      'profile',
      {},
      {
        ...p,
        experience: [...p.experience, sampleOf(ExperienceItem, { id: GONE })],
      },
    );
    expect(await applyFix(opened.deps, issue)).toEqual({ outcome: 'stale' });

    await folder.writeAtomic(VARIANT_PATH, 'id: [broken\n');
    expect(await applyFix(opened.deps, issue)).toEqual({ outcome: 'stale' });
    expect(await folder.readText(VARIANT_PATH)).toBe('id: [broken\n');
  });
});

describe('set-id', () => {
  it("writes the folder's id into the file", async () => {
    const { open, repository } = await world();
    const job = await repository.read('job', { 'job-id': JOB });
    await repository.write('job', { 'job-id': JOB }, { ...job, id: OTHER });
    const opened = await open();
    const issue = only(opened.references, 'id-mismatch');
    expect(await applyFix(opened.deps, issue)).toEqual({
      outcome: 'applied',
      path: JOB_PATH,
      alsoWritten: [],
    });
    expect((await repository.read('job', { 'job-id': JOB })).id).toBe(JOB);
  });

  it('moves the applications that named the job by its old id to the folder id', async () => {
    const { open, repository } = await world();
    const job = await repository.read('job', { 'job-id': JOB });
    await repository.write('job', { 'job-id': JOB }, { ...job, id: OTHER });
    const app = await repository.read('application', { 'app-id': APP });
    await repository.write('application', { 'app-id': APP }, { ...app, jobId: OTHER });
    const opened = await open();
    // The application finds its job by the job's own id: only the id-mismatch is reported.
    expect(opened.references.map((issue) => issue.kind)).toEqual(['id-mismatch']);
    const issue = only(opened.references, 'id-mismatch');
    expect(await applyFix(opened.deps, issue)).toEqual({
      outcome: 'applied',
      path: JOB_PATH,
      alsoWritten: [`applications/${APP}/application.yaml`],
    });
    expect((await repository.read('application', { 'app-id': APP })).jobId).toBe(JOB);
  });

  it('leaves applications alone that name another job folder of the old id', async () => {
    const { open, repository } = await world();
    await repository.write('job', { 'job-id': OTHER }, sampleValue('job', { id: OTHER }));
    const job = await repository.read('job', { 'job-id': JOB });
    await repository.write('job', { 'job-id': JOB }, { ...job, id: OTHER });
    const app = await repository.read('application', { 'app-id': APP });
    await repository.write('application', { 'app-id': APP }, { ...app, jobId: OTHER });
    const opened = await open();
    const issue = only(opened.references, 'id-mismatch');
    expect(await applyFix(opened.deps, issue)).toMatchObject({ alsoWritten: [] });
    expect((await repository.read('application', { 'app-id': APP })).jobId).toBe(OTHER);
  });

  it('is stale when the id changed since the check', async () => {
    const { open, repository } = await world();
    const job = await repository.read('job', { 'job-id': JOB });
    await repository.write('job', { 'job-id': JOB }, { ...job, id: OTHER });
    const opened = await open();
    const issue = only(opened.references, 'id-mismatch');
    await repository.write('job', { 'job-id': JOB }, { ...job, id: GONE });
    expect(await applyFix(opened.deps, issue)).toEqual({ outcome: 'stale' });
    expect((await repository.read('job', { 'job-id': JOB })).id).toBe(GONE);
  });
});

describe('restorePath: a file without a reference issue', () => {
  it('lists the backups holding it and restores a broken file in place, saving it first', async () => {
    const { platform, folder, open } = await world();
    const good = await folder.readText(JOB_PATH);
    let opened = await open();
    const { backup } = await opened.backups.backupNow('daily');
    await opened.close();
    platform.advance(1000);

    opened = await open();
    await opened.deps.lock.folder.writeAtomic(JOB_PATH, 'title: [broken\n');
    expect(await pathRestoreSources(opened.deps, JOB_PATH)).toEqual([
      { kind: 'backup', name: backup.name, at: backup.at },
    ]);
    expect(
      await restorePath(opened.deps, JOB_PATH, {
        quarantined: false,
        source: { kind: 'backup', name: backup.name },
      }),
    ).toEqual({ outcome: 'applied', path: JOB_PATH, alsoWritten: [] });
    expect(await folder.readText(JOB_PATH)).toBe(good);
    expect((await opened.backups.list()).map((b) => b.reason)).toContain('before-restore');
    await opened.close();
  });

  it('answers no-source without a backup, and blocked for a folder at the path', async () => {
    const { platform, open } = await world();
    let opened = await open();
    platform.removeTree(`${ROOT}/${JOB_PATH}`);
    expect(await restorePath(opened.deps, JOB_PATH, { quarantined: true })).toEqual({
      outcome: 'no-source',
    });
    await opened.backups.backupNow('daily');
    await opened.close();
    platform.removeTree(`${ROOT}/${JOB_PATH}`);
    await platform.folder(ROOT).mkdir(JOB_PATH);
    opened = await open();
    expect(await restorePath(opened.deps, JOB_PATH, { quarantined: false })).toEqual({
      outcome: 'blocked',
      path: JOB_PATH,
    });
    await opened.close();
  });

  it('skips a copy with the bytes of the broken file in place', async () => {
    const { platform, open } = await world();
    const opened = await open();
    await opened.deps.lock.folder.writeAtomic(JOB_PATH, 'title: [broken\n');
    await opened.backups.backupNow('daily'); // holds the broken file only
    platform.advance(1000);
    expect(await pathRestoreSources(opened.deps, JOB_PATH)).toEqual([]);
    expect(await restorePath(opened.deps, JOB_PATH, { quarantined: false })).toEqual({
      outcome: 'no-source',
    });
    await opened.close();
  });

  it('is stale, and writes nothing, when a file was written where a quarantined one was', async () => {
    const { platform, folder, open } = await world();
    let opened = await open();
    await opened.backups.backupNow('daily');
    await opened.close();
    platform.advance(1000);
    opened = await open();
    await opened.deps.lock.folder.writeAtomic(JOB_PATH, 'title: new\n');
    expect(await restorePath(opened.deps, JOB_PATH, { quarantined: true })).toEqual({
      outcome: 'stale',
    });
    expect(await folder.readText(JOB_PATH)).toBe('title: new\n');
    await opened.close();
  });
});
