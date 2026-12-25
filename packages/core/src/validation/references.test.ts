import { describe, expect, it } from 'vitest';

import { createDataIndex } from '../data-index/data-index';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { type DataFolder, FileError, wrapFolder } from '../platform/platform';
import { Submission } from '../schema/application';
import { Bullet, ExperienceItem } from '../schema/profile';
import { sampleOf, sampleValue } from '../schema/testing/sample';
import { checkReferences } from './references';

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

const ABC_HASH = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const SNAPSHOT = `applications/${APP}/snapshots/${SUBMISSION}`;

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

const application = (fields: Record<string, unknown> = {}) =>
  sampleValue('application', { id: APP, jobId: JOB, submissions: [], ...fields });

const submission = (files: { path: string; sha256: string }[]) =>
  sampleOf(Submission, {
    id: SUBMISSION,
    files: files.map((file) => ({ ...file, role: 'cv' })),
  });

async function setup() {
  const platform = new InMemoryPlatform();
  const folder = platform.folder(ROOT);
  await folder.mkdir('');
  const index = createDataIndex();
  index.put({ kind: 'profile', key: {}, value: profile() });
  index.put({ kind: 'job', key: { 'job-id': JOB }, value: sampleValue('job', { id: JOB }) });
  return { platform, folder, index };
}

describe('checkReferences', () => {
  it('finds nothing in a folder whose references all resolve', async () => {
    const { folder, index } = await setup();
    await folder.mkdir(SNAPSHOT);
    await folder.writeAtomic(`${SNAPSHOT}/cv.pdf`, 'abc');
    index.put({
      kind: 'application',
      key: { 'app-id': APP },
      value: application({ submissions: [submission([{ path: 'cv.pdf', sha256: ABC_HASH }])] }),
    });
    index.put({ kind: 'cv-variant', key: { 'variant-id': VARIANT }, value: variant() });
    expect(await checkReferences(index, folder)).toEqual([]);
  });

  it('reports an application whose job is missing, with a restore of the job file', async () => {
    const { folder, index } = await setup();
    index.put({ kind: 'application', key: { 'app-id': APP }, value: application({ jobId: GONE }) });
    expect(await checkReferences(index, folder)).toEqual([
      {
        kind: 'missing-job',
        path: `applications/${APP}/application.yaml`,
        jobId: GONE,
        fix: { kind: 'restore-file', path: `jobs/${GONE}/job.yaml` },
      },
    ]);
  });

  it('reports each variant reference to a deleted profile item, to be removed', async () => {
    const { folder, index } = await setup();
    const value = variant({
      headlineId: GONE,
      summaryId: GONE,
      sections: [
        { kind: 'summary', items: [{ itemId: SUMMARY }] },
        {
          kind: 'experience',
          items: [
            {
              itemId: ITEM,
              bulletIds: [BULLET, GONE],
              override: { bullets: [{ bulletId: GONE, text: 'y' }] },
            },
            // A missing item: its own bullets aren't reported again.
            { itemId: GONE, bulletIds: [id(10)] },
          ],
        },
      ],
    });
    index.put({ kind: 'cv-variant', key: { 'variant-id': VARIANT }, value });
    const path = `cv/variants/${VARIANT}/variant.yaml`;
    const fix = { kind: 'remove-reference' };
    expect(await checkReferences(index, folder)).toEqual([
      { kind: 'missing-profile-item', path, ref: { field: 'headlineId', id: GONE }, fix },
      { kind: 'missing-profile-item', path, ref: { field: 'summaryId', id: GONE }, fix },
      {
        kind: 'missing-profile-item',
        path,
        ref: { field: 'bullet', section: 1, item: 0, itemId: ITEM, bulletId: GONE },
        fix,
      },
      {
        kind: 'missing-profile-item',
        path,
        ref: { field: 'override-bullet', section: 1, item: 0, itemId: ITEM, bulletId: GONE },
        fix,
      },
      {
        kind: 'missing-profile-item',
        path,
        ref: { field: 'item', section: 1, item: 1, itemId: GONE },
        fix,
      },
    ]);
  });

  it('skips the variant checks while the profile is missing, which is reported on its own', async () => {
    const { folder, index } = await setup();
    index.put({ kind: 'cv-variant', key: { 'variant-id': VARIANT }, value: variant() });
    index.remove({ kind: 'profile', key: {} });
    expect(await checkReferences(index, folder)).toEqual([]);
  });

  it('reports a snapshot file that is missing or whose hash changed, with a restore', async () => {
    const { folder, index } = await setup();
    await folder.mkdir(`${SNAPSHOT}/letter.pdf`);
    await folder.writeAtomic(`${SNAPSHOT}/cv.pdf`, 'abd');
    index.put({
      kind: 'application',
      key: { 'app-id': APP },
      value: application({
        submissions: [
          submission([
            { path: 'cv.pdf', sha256: ABC_HASH },
            { path: 'letter.pdf', sha256: ABC_HASH },
            { path: 'docs/diploma.pdf', sha256: ABC_HASH },
          ]),
        ],
      }),
    });
    const at = (file: string) => ({
      application: `applications/${APP}/application.yaml`,
      submissionId: SUBMISSION,
      sha256: ABC_HASH,
      fix: { kind: 'restore-file', path: `${SNAPSHOT}/${file}` },
    });
    expect(await checkReferences(index, folder)).toEqual([
      { kind: 'snapshot-file-changed', path: `${SNAPSHOT}/cv.pdf`, ...at('cv.pdf') },
      {
        kind: 'snapshot-file-missing',
        path: `${SNAPSHOT}/docs/diploma.pdf`,
        ...at('docs/diploma.pdf'),
      },
      // A folder where the file should be is no file at all.
      { kind: 'snapshot-file-missing', path: `${SNAPSHOT}/letter.pdf`, ...at('letter.pdf') },
    ]);
  });

  it('counts a snapshot file a link takes outside the folder as missing', async () => {
    const { folder, index } = await setup();
    index.put({
      kind: 'application',
      key: { 'app-id': APP },
      value: application({ submissions: [submission([{ path: 'cv.pdf', sha256: ABC_HASH }])] }),
    });
    const linked: DataFolder = wrapFolder(folder, {
      sha256: (path) => Promise.reject(new FileError('outside-folder', path)),
    });
    expect(await checkReferences(index, linked)).toMatchObject([
      { kind: 'snapshot-file-missing', path: `${SNAPSHOT}/cv.pdf` },
    ]);
  });

  it('hashes a few snapshot files at a time, so a large folder never runs out of file handles', async () => {
    const { folder, index } = await setup();
    const files = Array.from({ length: 40 }, (_, i) => ({
      path: `f${String(i)}.pdf`,
      sha256: ABC_HASH,
    }));
    index.put({
      kind: 'application',
      key: { 'app-id': APP },
      value: application({ submissions: [submission(files)] }),
    });
    let running = 0;
    let most = 0;
    const counting: DataFolder = wrapFolder(folder, {
      sha256: async (path) => {
        running += 1;
        most = Math.max(most, running);
        await Promise.resolve(); // let the other workers start
        running -= 1;
        throw new FileError('not-found', path);
      },
    });
    expect(await checkReferences(index, counting)).toHaveLength(40);
    expect(most).toBeLessThanOrEqual(8);
    expect(most).toBeGreaterThan(1);
  });

  it('throws a disk error while hashing, as any other read does on open', async () => {
    const { folder, index } = await setup();
    index.put({
      kind: 'application',
      key: { 'app-id': APP },
      value: application({ submissions: [submission([{ path: 'cv.pdf', sha256: ABC_HASH }])] }),
    });
    const failing: DataFolder = wrapFolder(folder, {
      sha256: (path) => Promise.reject(new FileError('io', path)),
    });
    await expect(checkReferences(index, failing)).rejects.toMatchObject({ code: 'io' });
  });

  it('suggests only setting the id when an application names a job by its own id, not its folder', async () => {
    const { folder, index } = await setup();
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: sampleValue('job', { id: GONE }) });
    index.put({ kind: 'application', key: { 'app-id': APP }, value: application({ jobId: GONE }) });
    expect(await checkReferences(index, folder)).toEqual([
      {
        kind: 'id-mismatch',
        path: `jobs/${JOB}/job.yaml`,
        id: GONE,
        fix: { kind: 'set-id', id: JOB },
      },
    ]);
  });

  it('reports a file whose id differs from its folder or file name, to be set to it', async () => {
    const { folder, index } = await setup();
    const other = id(11);
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: sampleValue('job', { id: other }) });
    index.put({
      kind: 'theme',
      key: { 'theme-id': GONE },
      value: sampleValue('theme', { id: other }),
    });
    index.put({
      kind: 'document',
      key: { 'doc-id': GONE },
      value: sampleValue('document', { id: other }),
    });
    const mismatch = (path: string, folderId: string) => ({
      kind: 'id-mismatch',
      path,
      id: other,
      fix: { kind: 'set-id', id: folderId },
    });
    expect(await checkReferences(index, folder)).toEqual([
      mismatch(`cv/themes/${GONE}.yaml`, GONE),
      mismatch(`documents/${GONE}/meta.yaml`, GONE),
      mismatch(`jobs/${JOB}/job.yaml`, JOB),
    ]);
  });
});
