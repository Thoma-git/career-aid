import { describe, expect, it } from 'vitest';

import { Id } from '../schema/shared';
import { InMemoryPlatform } from './in-memory-platform';
import { newId } from './platform';
import { describeDataFolderContract } from './testing/data-folder-contract';
import { describeGitRepoContract } from './testing/git-repo-contract';
import { describeWatchContract } from './testing/watch-contract';

describeDataFolderContract('InMemoryPlatform', () =>
  Promise.resolve(new InMemoryPlatform().folder('/data')),
);
describeGitRepoContract('InMemoryPlatform', () =>
  Promise.resolve(new InMemoryPlatform().folder('/data')),
);

describeWatchContract('InMemoryPlatform', () => {
  const platform = new InMemoryPlatform();
  return Promise.resolve({
    folder: platform.folder('/data'),
    removeTree: (path: string) => {
      platform.removeTree(`/data/${path}`);
      return Promise.resolve();
    },
    wait: () => Promise.resolve(),
  });
});

describe('InMemoryPlatform', () => {
  it('has a settable clock that only moves when told', () => {
    const p = new InMemoryPlatform({ now: '2026-12-13T10:00:00Z' });
    expect(p.now().toISOString()).toBe('2026-12-13T10:00:00.000Z');
    p.advance(1500);
    expect(p.now().toISOString()).toBe('2026-12-13T10:00:01.500Z');
  });

  it('gives the same random bytes and ids for the same seed', () => {
    const a = new InMemoryPlatform({ seed: 7 });
    const b = new InMemoryPlatform({ seed: 7 });
    const c = new InMemoryPlatform({ seed: 8 });
    expect(a.randomBytes(16)).toEqual(b.randomBytes(16));
    expect(newId(a)).toBe(newId(b));
    expect(newId(a)).not.toBe(newId(c));
    expect(Id.safeParse(newId(a)).success).toBe(true);
  });

  it('needs an absolute folder path and ignores a trailing slash', async () => {
    const p = new InMemoryPlatform();
    expect(() => p.folder('data')).toThrow(/absolute/);
    await p.folder('/data/').writeAtomic('a.yaml', 'x');
    expect(await p.folder('/data').readText('a.yaml')).toBe('x');
  });

  it('shares files between folder handles on the same root, and keeps roots apart', async () => {
    const p = new InMemoryPlatform();
    await p.folder('/data').writeAtomic('a.yaml', 'x');
    expect(await p.folder('/data').readText('a.yaml')).toBe('x');
    expect(await p.folder('/other').kindOf('a.yaml')).toBeNull();
  });
});
