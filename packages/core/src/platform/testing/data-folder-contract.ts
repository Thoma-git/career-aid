// The behaviour every DataFolder must have, run against InMemoryPlatform (core) and NodePlatform
// (desktop main) so the in-memory double can't drift from the real thing.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { DataFolder, FileErrorCode } from '../platform';

const BAD_PATHS = ['../x', 'a/../../x', '/abs', 'a\\b', 'C:x', 'a//b', './a', 'a/', 'a\nb'];
// Names Windows rewrites or sends to a device: they would alias another file or none at all.
const WINDOWS_BAD_PATHS = [
  'notes.md.',
  'jobs /a.yaml',
  '...',
  'CON',
  'jobs/nul.yaml',
  'Com1',
  'LPT9.txt',
];

async function expectCode(promise: Promise<unknown>, code: FileErrorCode): Promise<void> {
  await expect(promise).rejects.toMatchObject({ name: 'FileError', code });
}

/** Register the shared DataFolder tests. `open` returns an empty folder for each test. */
export function describeDataFolderContract(name: string, open: () => Promise<DataFolder>): void {
  describe(`${name}: DataFolder contract`, () => {
    it('reads back what it wrote, and an overwrite replaces the file', async () => {
      const f = await open();
      await f.writeAtomic('profile.yaml', 'a: 1\n');
      await f.writeAtomic('profile.yaml', 'a: 2\n');
      expect(await f.readText('profile.yaml')).toBe('a: 2\n');
    });

    it('round-trips any text as UTF-8', async () => {
      const f = await open();
      await fc.assert(
        fc.asyncProperty(fc.string({ unit: 'grapheme' }), async (text) => {
          await f.writeAtomic('notes.md', text);
          expect(await f.readText('notes.md')).toBe(text);
        }),
        { numRuns: 30 },
      );
    });

    it('leaves no temp file behind', async () => {
      const f = await open();
      await f.mkdir('jobs');
      await f.writeAtomic('jobs/job.yaml', 'x\n');
      await f.writeAtomic('jobs/job.yaml', 'y\n');
      expect(await f.list('jobs')).toEqual([{ name: 'job.yaml', kind: 'file' }]);
    });

    it('reports a missing file, a folder read as a file, and a missing parent', async () => {
      const f = await open();
      await f.mkdir('jobs');
      await expectCode(f.readText('missing.yaml'), 'not-found');
      await expectCode(f.readText('jobs'), 'not-a-file');
      await expectCode(f.writeAtomic('nope/job.yaml', 'x'), 'not-found');
      await expectCode(f.writeAtomic('jobs', 'x'), 'not-a-file');
    });

    it('lists a folder sorted by name, with kinds', async () => {
      const f = await open();
      await f.mkdir('b');
      await f.writeAtomic('c.yaml', '');
      await f.writeAtomic('a.yaml', '');
      expect(await f.list('')).toEqual([
        { name: 'a.yaml', kind: 'file' },
        { name: 'b', kind: 'directory' },
        { name: 'c.yaml', kind: 'file' },
      ]);
      await expectCode(f.list('missing'), 'not-found');
      await expectCode(f.list('a.yaml'), 'not-a-directory');
    });

    it('creates nested folders, accepts an existing one, and refuses a file in the way', async () => {
      const f = await open();
      await f.mkdir('jobs/01J0000000000000000000000A/snapshots');
      await f.mkdir('jobs');
      expect(await f.kindOf('jobs/01J0000000000000000000000A/snapshots')).toBe('directory');
      await f.writeAtomic('file', '');
      await expectCode(f.mkdir('file'), 'not-a-directory');
      await expectCode(f.mkdir('file/sub'), 'not-a-directory');
    });

    it('tells what is at a path', async () => {
      const f = await open();
      await f.writeAtomic('a.yaml', '');
      expect(await f.kindOf('')).toBe('directory');
      expect(await f.kindOf('a.yaml')).toBe('file');
      expect(await f.kindOf('b.yaml')).toBeNull();
      expect(await f.kindOf('a.yaml/x')).toBeNull();
    });

    it('drops a leading byte order mark and writes lone surrogates as U+FFFD, like UTF-8 on disk', async () => {
      const f = await open();
      await f.writeAtomic('a.md', '\uFEFFx');
      expect(await f.readText('a.md')).toBe('x');
      await f.writeAtomic('a.md', 'a\uD800b');
      expect(await f.readText('a.md')).toBe('a\uFFFDb');
    });

    it.each([...BAD_PATHS, ...WINDOWS_BAD_PATHS])(
      'refuses the path %j everywhere',
      async (path) => {
        const f = await open();
        await expectCode(f.readText(path), 'invalid-path');
        await expectCode(f.writeAtomic(path, ''), 'invalid-path');
        await expectCode(f.list(path), 'invalid-path');
        await expectCode(f.kindOf(path), 'invalid-path');
        await expectCode(f.mkdir(path), 'invalid-path');
        await expectCode(f.createExclusive(path, ''), 'invalid-path');
        await expectCode(f.removeIfUnchanged(path, ''), 'invalid-path');
      },
    );

    it('needs a file path, not the folder itself, to read or write', async () => {
      const f = await open();
      await expectCode(f.readText(''), 'invalid-path');
      await expectCode(f.writeAtomic('', ''), 'invalid-path');
      await expectCode(f.createExclusive('', ''), 'invalid-path');
      await expectCode(f.removeIfUnchanged('', ''), 'invalid-path');
    });

    it('creates a file exclusively, once', async () => {
      const f = await open();
      await f.createExclusive('.lock', 'mine');
      expect(await f.readText('.lock')).toBe('mine');
      await expectCode(f.createExclusive('.lock', 'theirs'), 'exists');
      expect(await f.readText('.lock')).toBe('mine');
      await f.mkdir('jobs');
      await expectCode(f.createExclusive('jobs', 'x'), 'exists');
      await expectCode(f.createExclusive('missing/.lock', 'x'), 'not-found');
      expect(await f.list('')).toEqual([
        { name: '.lock', kind: 'file' },
        { name: 'jobs', kind: 'directory' },
      ]);
    });

    it('removes a file only while its text is unchanged', async () => {
      const f = await open();
      await f.createExclusive('.lock', 'theirs');
      expect(await f.removeIfUnchanged('.lock', 'mine')).toBe(false);
      expect(await f.readText('.lock')).toBe('theirs');
      expect(await f.removeIfUnchanged('.lock', 'theirs')).toBe(true);
      expect(await f.kindOf('.lock')).toBeNull();
      expect(await f.removeIfUnchanged('.lock', 'theirs')).toBe(false);
      await f.mkdir('jobs');
      await expectCode(f.removeIfUnchanged('jobs', ''), 'not-a-file');
    });
  });
}
