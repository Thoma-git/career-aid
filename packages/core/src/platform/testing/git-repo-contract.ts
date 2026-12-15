// The behaviour every GitRepo must have, run against InMemoryPlatform (core) and NodePlatform with
// the system git (desktop main), so the in-memory double can't drift from the real thing.
import { describe, expect, it } from 'vitest';

import type { GitErrorCode } from '../git';
import type { DataFolder } from '../platform';

const AT = new Date('2026-12-15T10:00:00Z');
const later = (s: number) => new Date(AT.getTime() + s * 1000);
const bytes = (...values: number[]) => new Uint8Array(values);

async function expectGitError(promise: Promise<unknown>, code: GitErrorCode): Promise<void> {
  await expect(promise).rejects.toMatchObject({ name: 'GitError', code });
}

/** The ignore file version history writes (decision 0033), as the contract's tests need it. */
const GITIGNORE = `/.lock\n*.tmp-${'?'.repeat(26)}\n/.quarantine/\n/.backups/\n`;

/** Register the shared GitRepo tests. `open` returns an empty folder for each test. */
export function describeGitRepoContract(name: string, open: () => Promise<DataFolder>): void {
  async function repo() {
    const folder = await open();
    await folder.git().init();
    await folder.writeAtomic('.gitignore', GITIGNORE);
    return { folder, git: folder.git() };
  }

  describe(`${name}: GitRepo contract`, () => {
    it('has no repository in a new folder, and one after init', async () => {
      const folder = await open();
      const before = await folder.git().state();
      expect(before).toMatchObject({ state: 'no-repository' });
      await folder.git().init();
      expect(await folder.git().state()).toMatchObject({ state: 'ready' });
      expect(await folder.kindOf('.git')).toBe('directory');
      expect(await folder.git().log()).toEqual([]);
    });

    it('refuses a second init, and every other call before the first', async () => {
      const folder = await open();
      await expectGitError(folder.git().changedPaths(), 'repository-state');
      await expectGitError(folder.git().log(), 'repository-state');
      await folder.git().init();
      await expectGitError(folder.git().init(), 'repository-state');
    });

    it('treats a .git it did not make as foreign, and runs nothing there', async () => {
      const asFile = await open();
      await asFile.writeAtomic('.git', 'gitdir: /elsewhere\n');
      expect(await asFile.git().state()).toMatchObject({
        state: 'unavailable',
        reason: 'foreign-repository',
      });
      await expectGitError(asFile.git().init(), 'unavailable');

      const empty = await open();
      await empty.mkdir('.git');
      expect(await empty.git().state()).toMatchObject({ reason: 'foreign-repository' });
      await expectGitError(empty.git().log(), 'unavailable');
    });

    it('commits every change, with its date and subject, and null when nothing changed', async () => {
      const { folder, git } = await repo();
      await folder.mkdir('jobs');
      await folder.writeAtomic('jobs/job.yaml', 'title: A\n');
      expect(await git.changedPaths()).toEqual(['.gitignore', 'jobs/job.yaml']);

      const staged: string[][] = [];
      const first = await git.commitAll((paths) => {
        staged.push(paths);
        return 'Created job\n\nBody line';
      }, AT);
      expect(staged).toEqual([['.gitignore', 'jobs/job.yaml']]);
      expect(first).toMatchObject({ subject: 'Created job', at: AT });
      expect(first?.id).toMatch(/^[0-9a-f]{40}$/);
      expect(await git.changedPaths()).toEqual([]);
      expect(await git.commitAll('Nothing', later(1))).toBeNull();
      await folder.writeAtomic('jobs/job.yaml', 'title: B\n');
      expect(await git.commitAll(() => null, later(2))).toBeNull();
      expect(await git.log()).toEqual([first]);
    });

    it('leaves out what .gitignore names: the lock, temp files, quarantine and zips', async () => {
      const { folder, git } = await repo();
      await folder.writeAtomic('.lock', '{}');
      await folder.mkdir('.backups');
      await folder.writeAtomicBytes('.backups/x.zip', bytes(1));
      await folder.mkdir('.quarantine/t');
      await folder.writeAtomic('.quarantine/t/reason.json', '{}');
      await folder.writeAtomic('notes.md.tmp-01JF0000000000000000000000', 'x');
      await folder.writeAtomic('notes.md', 'x');
      await folder.writeAtomic('offer.tmp-final.md', 'x');
      expect(await git.changedPaths()).toEqual(['.gitignore', 'notes.md', 'offer.tmp-final.md']);
    });

    it('lists changed and deleted files against the last commit', async () => {
      const { folder, git } = await repo();
      await folder.writeAtomic('a.md', 'a');
      await folder.writeAtomic('b.md', 'b');
      await git.commitAll('First', AT);
      await folder.writeAtomic('b.md', 'B');
      await folder.writeAtomic('c.md', 'c');
      expect(await git.changedPaths()).toEqual(['b.md', 'c.md']);
    });

    it('keeps history per file, newest first, and reads any version back as bytes', async () => {
      const { folder, git } = await repo();
      await folder.writeAtomicBytes('photo.png', bytes(0, 255, 10, 13));
      await folder.writeAtomic('a.md', 'one\n');
      const c1 = await git.commitAll('One', AT);
      await folder.writeAtomic('a.md', 'two\n');
      const c2 = await git.commitAll('Two', later(60));
      await folder.writeAtomic('b.md', 'b\n');
      const c3 = await git.commitAll('Three', later(120));
      if (!c1 || !c2 || !c3) throw new Error('expected commits');

      expect((await git.log()).map((c) => c.subject)).toEqual(['Three', 'Two', 'One']);
      expect((await git.log('a.md')).map((c) => c.id)).toEqual([c2.id, c1.id]);
      expect(await git.log('missing.md')).toEqual([]);
      expect(new TextDecoder().decode(await git.readAt(c1.id, 'a.md'))).toBe('one\n');
      expect(await git.readAt(c3.id, 'photo.png')).toEqual(bytes(0, 255, 10, 13));
      expect(await git.filesAt(c1.id)).toEqual(['.gitignore', 'a.md', 'photo.png']);
      expect(await git.filesAt(c3.id)).toEqual(['.gitignore', 'a.md', 'b.md', 'photo.png']);
    });

    it('reports an unknown commit or file as not found, and refuses bad ids and paths', async () => {
      const { folder, git } = await repo();
      await folder.writeAtomic('a.md', 'a');
      const c = await git.commitAll('One', AT);
      if (!c) throw new Error('expected a commit');
      await expectGitError(git.readAt(c.id, 'b.md'), 'not-found');
      await expectGitError(git.readAt('0'.repeat(40), 'a.md'), 'not-found');
      await expectGitError(git.filesAt('0'.repeat(40)), 'not-found');
      for (const id of ['HEAD', '--output=x', c.id.slice(0, 7), c.id.toUpperCase()]) {
        await expectGitError(git.readAt(id, 'a.md'), 'not-found');
      }
      await expect(git.readAt(c.id, '../a.md')).rejects.toMatchObject({ code: 'invalid-path' });
      await expect(git.log('-p')).resolves.toEqual([]);
    });
  });
}
