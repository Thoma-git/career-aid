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
        await expectCode(f.readBytes(path), 'invalid-path');
        await expectCode(f.writeAtomicBytes(path, new Uint8Array()), 'invalid-path');
        await expectCode(f.sha256(path), 'invalid-path');
      },
    );

    it('needs a file path, not the folder itself, to read or write', async () => {
      const f = await open();
      await expectCode(f.readText(''), 'invalid-path');
      await expectCode(f.writeAtomic('', ''), 'invalid-path');
      await expectCode(f.createExclusive('', ''), 'invalid-path');
      await expectCode(f.removeIfUnchanged('', ''), 'invalid-path');
      await expectCode(f.readBytes(''), 'invalid-path');
      await expectCode(f.writeAtomicBytes('', new Uint8Array()), 'invalid-path');
      await expectCode(f.sha256(''), 'invalid-path');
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

    it('round-trips any bytes, and text and bytes are the same file', async () => {
      const f = await open();
      await fc.assert(
        fc.asyncProperty(fc.uint8Array({ maxLength: 512 }), async (bytes) => {
          await f.writeAtomicBytes('photo.jpg', bytes);
          expect(await f.readBytes('photo.jpg')).toEqual(bytes);
        }),
        { numRuns: 30 },
      );
      await f.writeAtomic('a.md', 'ä\n');
      expect(await f.readBytes('a.md')).toEqual(new Uint8Array([0xc3, 0xa4, 0x0a]));
      await f.writeAtomicBytes('b.md', new Uint8Array([0x68, 0x69]));
      expect(await f.readText('b.md')).toBe('hi');
    });

    it('reads bytes that are not UTF-8, which readText refuses', async () => {
      const f = await open();
      await f.writeAtomicBytes('page.pdf', new Uint8Array([0xff, 0xfe, 0x00]));
      expect(await f.readBytes('page.pdf')).toEqual(new Uint8Array([0xff, 0xfe, 0x00]));
      await expectCode(f.readText('page.pdf'), 'not-utf8');
    });

    it('reports the same errors for bytes as for text', async () => {
      const f = await open();
      await f.mkdir('jobs');
      await expectCode(f.readBytes('missing.pdf'), 'not-found');
      await expectCode(f.readBytes('jobs'), 'not-a-file');
      await expectCode(f.writeAtomicBytes('nope/a.pdf', new Uint8Array()), 'not-found');
      await expectCode(f.writeAtomicBytes('jobs', new Uint8Array()), 'not-a-file');
      await f.writeAtomicBytes('jobs/a.pdf', new Uint8Array([1]));
      expect(await f.list('jobs')).toEqual([{ name: 'a.pdf', kind: 'file' }]);
    });

    it('hashes a file with SHA-256, as lowercase hex', async () => {
      const f = await open();
      await f.writeAtomicBytes('empty.pdf', new Uint8Array());
      expect(await f.sha256('empty.pdf')).toBe(
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      );
      await f.writeAtomic('abc.md', 'abc');
      expect(await f.sha256('abc.md')).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
      // One million "a": larger than one read, so a reader in chunks must join them right.
      await f.writeAtomicBytes('big.pdf', new Uint8Array(1_000_000).fill(0x61));
      expect(await f.sha256('big.pdf')).toBe(
        'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
      );
    });

    it('reports the same errors for a hash as for a read', async () => {
      const f = await open();
      await f.mkdir('jobs');
      await expectCode(f.sha256('missing.pdf'), 'not-found');
      await expectCode(f.sha256('jobs'), 'not-a-file');
    });

    it('removes a backup zip, and nothing else', async () => {
      const f = await open();
      await f.mkdir('.backups');
      await f.writeAtomicBytes('.backups/2026-01-01T000000Z-daily.zip', new Uint8Array([1]));
      expect(await f.removeBackup('.backups/2026-01-01T000000Z-daily.zip')).toBe(true);
      expect(await f.removeBackup('.backups/2026-01-01T000000Z-daily.zip')).toBe(false);
      expect(await f.list('.backups')).toEqual([]);
      await f.writeAtomic('profile.yaml', 'x');
      await f.writeAtomic('.backups/notes.md', 'x');
      await f.mkdir('.backups/sub.zip');
      for (const path of [
        'profile.yaml',
        '.backups/notes.md',
        '.backups/x/a.zip',
        '.backups',
        'jobs/.backups/a.zip',
        '.backups/.zip',
      ]) {
        await expectCode(f.removeBackup(path), 'invalid-path');
      }
      await expectCode(f.removeBackup('.backups/sub.zip'), 'not-a-file');
      expect(await f.readText('profile.yaml')).toBe('x');
    });

    it('moves a file into quarantine, creating the folders on the way', async () => {
      const f = await open();
      await f.mkdir('jobs/a');
      await f.writeAtomicBytes('jobs/a/job.yaml', new Uint8Array([0xff, 0x0a]));
      await f.moveToQuarantine('jobs/a/job.yaml', '.quarantine/2026-01-01T000000Z/jobs/a/job.yaml');
      expect(await f.kindOf('jobs/a/job.yaml')).toBeNull();
      expect(await f.list('jobs/a')).toEqual([]);
      expect(await f.readBytes('.quarantine/2026-01-01T000000Z/jobs/a/job.yaml')).toEqual(
        new Uint8Array([0xff, 0x0a]),
      );
    });

    it('moves only a file, never over another, and only into quarantine', async () => {
      const f = await open();
      await f.mkdir('jobs');
      await f.mkdir('.quarantine/s');
      await f.writeAtomic('profile.yaml', 'x');
      await f.writeAtomic('.quarantine/s/taken.yaml', 'old');
      await expectCode(f.moveToQuarantine('missing.yaml', '.quarantine/s/m.yaml'), 'not-found');
      await expectCode(f.moveToQuarantine('jobs', '.quarantine/s/jobs'), 'not-a-file');
      await expectCode(f.moveToQuarantine('profile.yaml', '.quarantine/s/taken.yaml'), 'exists');
      expect(await f.readText('.quarantine/s/taken.yaml')).toBe('old');
      for (const [from, to] of [
        ['profile.yaml', 'jobs/profile.yaml'],
        ['profile.yaml', '.quarantine/profile.yaml'],
        ['profile.yaml', '.quarantine'],
        ['profile.yaml', 'jobs/.quarantine/s/profile.yaml'],
        ['profile.yaml', '.quarantine/../profile.yaml'],
        ['.quarantine/s/taken.yaml', '.quarantine/t/taken.yaml'],
        ['', '.quarantine/s/root'],
      ] as const) {
        await expectCode(f.moveToQuarantine(from, to), 'invalid-path');
      }
      expect(await f.readText('profile.yaml')).toBe('x');
    });
  });
}
