// Roadmap M1.8 on a real disk: a folder with 500 jobs loads into the index in under 2 s through
// NodePlatform (spec §4 "Validation on open", step 6; spike S6).
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

import { createRepository, loadIndex } from '@career-aid/core';
import { S6_SCALE, expectWithinBudget, writeScaleFolder } from '@career-aid/core/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createNodePlatform } from './node-platform';

/** These tests never use the app's config folder. */
const UNUSED_CONFIG_DIR = '/nonexistent/career-aid-config';

let dir = '';
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'career-aid-load-index-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('loadIndex on NodePlatform', () => {
  it(
    'loads and indexes 500 jobs from disk in under 2 s',
    { timeout: 120_000 },
    async ({ annotate }) => {
      const platform = createNodePlatform({ appDirs: [], appConfigDir: UNUSED_CONFIG_DIR });
      await writeScaleFolder(createRepository(platform.folder(dir)));

      // A fresh folder handle, as on open.
      const start = performance.now();
      const { index, skipped } = await loadIndex(createRepository(platform.folder(dir)));
      const ms = Math.round(performance.now() - start);
      await annotate(
        `${String(S6_SCALE.jobs)} jobs loaded and indexed from disk in ${String(ms)} ms`,
      );

      expect(skipped).toEqual([]);
      expect(index.jobs.size).toBe(S6_SCALE.jobs);
      expect(index.search('kafka', { kinds: ['job'] }).length).toBe(S6_SCALE.jobs);
      expectWithinBudget(ms, 2000);
    },
  );
});
