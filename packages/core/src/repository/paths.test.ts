import { describe, expect, expectTypeOf, it } from 'vitest';

import { DATA_FILES } from '../schema/files';
import { type FileKey, matchPath, pathFor } from './paths';

const ID = '01JF0000000000000000000000';

describe('pathFor', () => {
  it('fills the placeholders of a kind', () => {
    expect(pathFor('profile', {})).toBe('profile/profile.yaml');
    expect(pathFor('job', { 'job-id': ID })).toBe(`jobs/${ID}/job.yaml`);
    expect(pathFor('run-log', { 'yyyy-mm-dd': '2026-12-13', 'run-id': ID })).toBe(
      `searches/runs/2026-12-13-${ID}.yaml`,
    );
    expect(pathFor('usage', { 'yyyy-mm': '2026-12' })).toBe('usage/2026-12.jsonl');
  });

  it('refuses a key part that does not fit its placeholder', () => {
    expect(() => pathFor('job', { 'job-id': '../../etc' })).toThrow(/job-id/);
    expect(() => pathFor('job', { 'job-id': ID.toLowerCase() })).toThrow(/job-id/);
    expect(() => pathFor('usage', { 'yyyy-mm': '2026-13' })).toThrow(/yyyy-mm/);
    expect(() => pathFor('run-log', { 'yyyy-mm-dd': '2026-12', 'run-id': ID })).toThrow();
  });

  it('types the key from the path template', () => {
    expectTypeOf<FileKey<'job'>>().toEqualTypeOf<{ 'job-id': string }>();
    expectTypeOf<FileKey<'run-log'>>().toEqualTypeOf<{ 'yyyy-mm-dd': string; 'run-id': string }>();
  });
});

describe('matchPath', () => {
  it('reads the key back from a path, for every kind', () => {
    for (const kind of Object.keys(DATA_FILES) as (keyof typeof DATA_FILES)[]) {
      const key = Object.fromEntries(
        [...DATA_FILES[kind].path.matchAll(/<([^>]+)>/g)].map(([, name]) => [
          name,
          name === 'yyyy-mm-dd' ? '2026-12-13' : name === 'yyyy-mm' ? '2026-12' : ID,
        ]),
      ) as FileKey<typeof kind>;
      expect(matchPath(kind, pathFor(kind, key))).toEqual(key);
    }
  });

  it('returns null for a path of another shape', () => {
    expect(matchPath('job', `jobs/${ID}/evaluation.yaml`)).toBeNull();
    expect(matchPath('job', 'jobs/not-an-id/job.yaml')).toBeNull();
    expect(matchPath('theme', `cv/themes/${ID}.yml`)).toBeNull();
  });
});
