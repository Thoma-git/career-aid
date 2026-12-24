// Roadmap M1.8: a folder with 500 jobs loads into the index in under 2 s (spec §4, spike S6).
import { describe, expect, it } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { createRepository } from '../repository/repository';
import { loadIndex } from './load';
import { S6_SCALE, writeScaleFolder } from './testing/scale-folder';
import { expectWithinBudget } from './testing/time-budget';

describe('loadIndex at scale', () => {
  it('loads and indexes 500 jobs in under 2 s', { timeout: 60_000 }, async ({ annotate }) => {
    const repository = createRepository(new InMemoryPlatform().folder('/data'));
    await writeScaleFolder(repository);

    const start = Date.now();
    const { index, skipped } = await loadIndex(repository);
    const ms = Date.now() - start;
    await annotate(`${String(S6_SCALE.jobs)} jobs loaded and indexed in ${String(ms)} ms`);

    expect(skipped).toEqual([]);
    expect(index.jobs.size).toBe(S6_SCALE.jobs);
    expect(index.evaluations.size).toBe(450);
    expect(index.applications.size).toBe(S6_SCALE.applications);
    expect(index.search('kafka luzern', { kinds: ['job'] }).length).toBeGreaterThan(0);
    expectWithinBudget(ms, 2000);
  });
});
