// Roadmap M1.9a and M1.9b on a real disk: validation on open through NodePlatform (spec §4). The
// example folder opens clean; a broken file is moved to quarantine with its reason, and nothing is
// deleted; a tampered snapshot file is reported with a restore.
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { QuarantineReason, openDataFolder, stringifyYaml } from '@career-aid/core';
import { sampleValue } from '@career-aid/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createNodePlatform } from './node-platform';

/** These tests never use the app's config folder. */
const UNUSED_CONFIG_DIR = '/nonexistent/career-aid-config';

const EXAMPLE = join(import.meta.dirname, '../../../../../examples/jane-doe');

let dir = '';
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'career-aid-open-'));
  await cp(EXAMPLE, dir, { recursive: true });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('openDataFolder on NodePlatform', () => {
  it('opens the Jane Doe example clean, and releases the lock', async () => {
    const result = await openDataFolder(
      createNodePlatform({ appDirs: [], appConfigDir: UNUSED_CONFIG_DIR }),
      dir,
    );
    expect(result).toMatchObject({
      outcome: 'opened',
      issues: [],
      references: [],
      conflicts: [],
      quarantine: null,
    });
    if (result.outcome !== 'opened' || result.lock.mode !== 'write')
      throw new Error(result.outcome);
    // Jane's profile and criteria (M1.17) passed validation and reached the index.
    expect(result.index.profile?.person.lastName).toBe('Doe');
    expect(result.index.criteria?.location.origin).toBe('Luzern, Pilatusplatz');
    expect(await readdir(dir)).toContain('.lock');
    expect(await result.lock.release()).toBe(true);
    expect(await readdir(dir)).not.toContain('.lock');
  });

  it('moves a broken file to quarantine with reason.json', async () => {
    await writeFile(join(dir, 'profile', 'criteria.yaml'), 'weights: [\n');
    const result = await openDataFolder(
      createNodePlatform({ appDirs: [], appConfigDir: UNUSED_CONFIG_DIR }),
      dir,
    );
    if (result.outcome !== 'opened' || result.lock.mode !== 'write')
      throw new Error(result.outcome);
    await result.lock.release();

    const [issue] = result.issues;
    expect(issue).toMatchObject({ path: 'profile/criteria.yaml', code: 'parse' });
    expect(await readdir(join(dir, 'profile'))).not.toContain('criteria.yaml');
    const moved = join(dir, ...(issue?.quarantinedTo ?? '').split('/'));
    expect(await readFile(moved, 'utf8')).toBe('weights: [\n');
    const reason = QuarantineReason.parse(
      JSON.parse(
        await readFile(
          join(dir, ...(result.quarantine?.dir ?? '').split('/'), 'reason.json'),
          'utf8',
        ),
      ),
    );
    expect(reason.files).toMatchObject([{ path: 'profile/criteria.yaml', error: 'parse' }]);
  });

  it('reports a snapshot file whose hash changed, and leaves it as it is', async () => {
    const job = '01JF0000000000000000000001';
    const app = '01JF0000000000000000000002';
    const sent = '01JF0000000000000000000003';
    // SHA-256 of "abc": the file as it was sent.
    const sha256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    const snapshot = join(dir, 'applications', app, 'snapshots', sent);
    await mkdir(join(dir, 'jobs', job), { recursive: true });
    await mkdir(snapshot, { recursive: true });
    await writeFile(
      join(dir, 'jobs', job, 'job.yaml'),
      stringifyYaml(sampleValue('job', { id: job })),
    );
    const files = [{ path: 'cv.pdf', sha256, role: 'cv' }];
    const submission = { ...sampleValue('application').submissions[0], id: sent, files };
    await writeFile(
      join(dir, 'applications', app, 'application.yaml'),
      stringifyYaml(sampleValue('application', { id: app, jobId: job, submissions: [submission] })),
    );
    await writeFile(join(snapshot, 'cv.pdf'), 'abd');

    const result = await openDataFolder(
      createNodePlatform({ appDirs: [], appConfigDir: UNUSED_CONFIG_DIR }),
      dir,
    );
    if (result.outcome !== 'opened' || result.lock.mode !== 'write')
      throw new Error(result.outcome);
    await result.lock.release();
    const path = `applications/${app}/snapshots/${sent}/cv.pdf`;
    expect(result.references).toEqual([
      {
        kind: 'snapshot-file-changed',
        path,
        application: `applications/${app}/application.yaml`,
        submissionId: sent,
        sha256,
        fix: { kind: 'restore-file', path },
      },
    ]);
    expect(await readFile(join(snapshot, 'cv.pdf'), 'utf8')).toBe('abd');
  });
});
