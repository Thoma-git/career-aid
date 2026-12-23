import { beforeEach, describe, expect, it, vi } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { acquireLock } from '../platform/lock';
import { wrapRepo } from '../platform/git';
import { type DataFolder, wrapFolder } from '../platform/platform';
import { createRepository } from '../repository/repository';
import { GITIGNORE, type History, createHistory } from './history';

const ROOT = '/data';
const JOB = 'jobs/01M8R9W90068460E9K0C5E11NM/job.yaml';
const NOTES = 'jobs/01M8R9W90068460E9K0C5E11NM/notes.md';
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const MANIFEST = {
  app: 'career-aid',
  schemaVersion: 1,
  createdAt: '2026-12-01T09:00:00+01:00',
  createdWithAppVersion: '0.2.0',
  profileName: 'Jane Doe',
  defaultDocumentLanguage: 'de',
  locale: 'de-CH',
  defaultThemeId: '01M8R9W90068460E9K0C5E11NM',
} as const;

let platform: InMemoryPlatform;
let folder: DataFolder;
let history: History;

async function save(path: string, content: string, title?: string): Promise<void> {
  const existed = (await folder.kindOf(path)) !== null;
  await folder.mkdir(path.slice(0, path.lastIndexOf('/')));
  await folder.writeAtomic(path, content);
  history.noteSave({ path, action: existed ? 'updated' : 'created', ...(title && { title }) });
}

const subjects = async () => (await folder.git().log()).map((c) => c.subject);
const manifest = () => createRepository(folder).read('manifest', {});

beforeEach(async () => {
  platform = new InMemoryPlatform({ now: '2026-12-15T10:00:00Z' });
  folder = platform.folder(ROOT);
  await createRepository(folder).write('manifest', {}, MANIFEST);
  history = createHistory(platform, folder);
});

describe('status and turning history on', () => {
  it('is off in a new folder, and on once enabled', async () => {
    expect(await history.status()).toEqual({ state: 'off' });
    const first = await history.enable();
    expect(first?.subject).toBe('Turned on version history');
    expect(await history.status()).toEqual({ state: 'on' });
    expect((await manifest()).versionHistory).toBe(true);
    expect(await folder.readText('.gitignore')).toBe(GITIGNORE);
    expect(await folder.git().filesAt(first?.id ?? '')).toEqual(['.gitignore', 'career-aid.json']);
  });

  it('says why it is unavailable, and that the folder wants it', async () => {
    const noGit = new InMemoryPlatform({ gitVersion: null });
    noGit.shareFilesWith(platform);
    const h = createHistory(noGit, noGit.folder(ROOT));
    expect(await h.status()).toEqual({
      state: 'unavailable',
      reason: 'not-installed',
      wanted: false,
    });
    await expect(h.enable()).rejects.toMatchObject({ name: 'GitError', code: 'unavailable' });
    expect((await manifest()).versionHistory).toBeUndefined();

    await history.enable();
    expect(await h.status()).toMatchObject({ state: 'unavailable', wanted: true });
  });

  it('reads an older manifest that no longer fits today’s schema', async () => {
    const old: Partial<Record<keyof typeof MANIFEST, unknown>> = { ...MANIFEST };
    delete old.locale;
    await folder.writeAtomic('career-aid.json', JSON.stringify({ ...old, versionHistory: true }));
    expect(await history.status()).toEqual({ state: 'on' });
  });

  it('can be turned off while git is unavailable', async () => {
    await history.enable();
    const noGit = new InMemoryPlatform({ gitVersion: null });
    noGit.shareFilesWith(platform);
    const h = createHistory(noGit, noGit.folder(ROOT));
    expect(await h.open()).toMatchObject({ state: 'unavailable', wanted: true });
    await h.disable();
    expect((await manifest()).versionHistory).toBe(false);
  });

  it('is not active after an open that failed', async () => {
    await history.enable();
    const other = new InMemoryPlatform({ pid: 2000 });
    other.shareFilesWith(platform);
    other.setAlive(1000, true);
    await acquireLock(platform, folder);
    const lock = await acquireLock(other, other.folder(ROOT));
    await other.folder(ROOT).writeAtomic('notes.md', 'x');
    const h = createHistory(other, lock.folder);
    await expect(h.open()).rejects.toMatchObject({ code: 'read-only' });
    h.noteSave({ path: 'notes.md', action: 'updated' });
    expect(other.pendingTimers()).toBe(0);
    await expect(h.backupBefore('before-migration')).rejects.toMatchObject({ code: 'off' });
  });

  it('is unavailable in a folder with a .git it did not make', async () => {
    await folder.mkdir('.git');
    expect(await history.status()).toMatchObject({ reason: 'foreign-repository' });
  });

  it('enabling twice makes no second commit', async () => {
    await history.enable();
    expect(await history.enable()).toBeNull();
    expect(await subjects()).toEqual(['Turned on version history']);
  });

  it('turns off without deleting .git, and on again in the same repository', async () => {
    await history.enable();
    await history.disable();
    expect(await history.status()).toEqual({ state: 'off' });
    expect((await manifest()).versionHistory).toBe(false);
    expect(await folder.kindOf('.git')).toBe('directory');
    expect(await subjects()).toEqual(['Turned off version history', 'Turned on version history']);

    await save(JOB, 'a\n');
    platform.advance(120_000);
    expect(await subjects()).toHaveLength(2); // off: saves make no commits

    await history.enable();
    expect(await subjects()).toEqual([
      'Turned on version history',
      'Turned off version history',
      'Turned on version history',
    ]);
  });

  it('needs the write lock: a read-only folder commits nothing', async () => {
    await history.enable();
    const other = new InMemoryPlatform({ pid: 2000 });
    other.shareFilesWith(platform);
    other.setAlive(1000, true);
    await acquireLock(platform, folder);
    const lock = await acquireLock(other, other.folder(ROOT));
    expect(lock.mode).toBe('read-only');
    const readOnly = createHistory(other, lock.folder);
    await other.folder(ROOT).writeAtomic('notes.md', 'x');
    await expect(readOnly.open()).rejects.toMatchObject({ code: 'read-only' });
    expect(await subjects()).toEqual(['Turned on version history']);
  });
});

describe('commits after saves', () => {
  beforeEach(async () => {
    await history.enable();
    platform.advance(60_000); // the first commit is a minute old
  });

  it('waits a minute after the last commit', async () => {
    await history.disable();
    await history.enable();
    await save(JOB, 'a\n');
    platform.advance(59_999);
    await history.flushed();
    expect((await subjects())[0]).toBe('Turned on version history');
    platform.advance(1);
    await history.flushed();
    expect((await subjects())[0]).toBe('Created job');
  });

  it('commits a save 5 s later, with a readable message', async () => {
    await save(JOB, 'title: A\n', 'Data Engineer');
    platform.advance(4_999);
    await history.flushed();
    expect(await subjects()).toHaveLength(1);
    platform.advance(1);
    await history.flushed();
    expect((await subjects())[0]).toBe("Created job 'Data Engineer'");
  });

  it('makes at most one commit a minute, carrying every save since', async () => {
    await save(JOB, 'a\n', 'A');
    platform.advance(5_000);
    await history.flushed();
    platform.advance(10_000); // 10:01:15, 10 s after the commit at 10:01:05
    await save(JOB, 'b\n', 'B');
    await save(NOTES, 'n\n');
    platform.advance(30_000);
    await history.flushed();
    expect(await subjects()).toHaveLength(2);
    platform.advance(20_000); // to 10:02:05, 60 s after the commit at 10:01:05
    await history.flushed();
    const log = await folder.git().log();
    expect(log[0]?.subject).toBe('Saved 2 items');
    expect((log[0]?.at.getTime() ?? 0) - (log[1]?.at.getTime() ?? 0)).toBe(60_000);
  });

  it('commits right away on flush, and then has nothing waiting', async () => {
    await save(JOB, 'a\n', 'A');
    const commit = await history.flush();
    expect(commit?.subject).toBe("Created job 'A'");
    expect(platform.pendingTimers()).toBe(0);
    expect(await history.flush()).toBeNull();
  });

  it('commits changes made outside the app on open', async () => {
    await folder.writeAtomic('notes.md', 'edited by hand\n');
    const reopened = createHistory(platform, folder);
    expect(await reopened.open()).toEqual({ state: 'on' });
    expect((await subjects())[0]).toBe('Changes made outside the app');
  });

  it('starts a new repository on open if .git went missing', async () => {
    const empty = new InMemoryPlatform();
    const f = empty.folder(ROOT);
    await createRepository(f).write('manifest', {}, { ...MANIFEST, versionHistory: true });
    const h = createHistory(empty, f);
    expect(await h.open()).toEqual({ state: 'on' });
    expect((await f.git().log()).map((c) => c.subject)).toEqual(['Changes made outside the app']);
    expect(await f.readText('.gitignore')).toBe(GITIGNORE);
  });

  it('adds missing lines to a .gitignore the user changed, keeping theirs', async () => {
    await folder.writeAtomic('.gitignore', 'drafts/\n/.lock\n');
    await createHistory(platform, folder).open();
    expect(await folder.readText('.gitignore')).toBe(
      `drafts/\n/.lock\n*.tmp-${'?'.repeat(26)}\n/.quarantine/\n/.backups/\n`,
    );
  });

  it('ignores saves while closed, and does nothing on open when off', async () => {
    const off = new InMemoryPlatform();
    const f = off.folder(ROOT);
    await createRepository(f).write('manifest', {}, MANIFEST);
    const h = createHistory(off, f);
    expect(await h.open()).toEqual({ state: 'off' });
    h.noteSave({ path: JOB, action: 'created' });
    expect(off.pendingTimers()).toBe(0);
    expect(await f.kindOf('.git')).toBeNull();
  });

  it('reports a failed timed commit and keeps the saves for the next one', async () => {
    const onError = vi.fn();
    let failNext = false;
    const flaky = wrapFolder(folder, {
      git() {
        const repo = folder.git();
        return wrapRepo(repo, {
          commitAll(message, at) {
            if (failNext) {
              failNext = false;
              return Promise.reject(new Error('disk full'));
            }
            return repo.commitAll(message, at);
          },
        });
      },
    });
    const h = createHistory(platform, flaky, { onError });
    await h.open();
    failNext = true;
    await folder.mkdir('jobs/01M8R9W90068460E9K0C5E11NM');
    await folder.writeAtomic(JOB, 'a\n');
    h.noteSave({ path: JOB, action: 'created', title: 'A' });
    platform.advance(5_000);
    await h.flushed();
    expect(onError).toHaveBeenCalledOnce();
    expect((await h.flush())?.subject).toBe("Created job 'A'");
  });
});

describe('history per file and restore', () => {
  let v1: string;
  let v2: string;

  beforeEach(async () => {
    await history.enable();
    await save(JOB, 'title: One\n', 'One');
    v1 = (await history.flush())?.id ?? '';
    platform.advance(60_000);
    await save(JOB, 'title: Two\n', 'Two');
    await save(NOTES, 'notes\n');
    v2 = (await history.flush())?.id ?? '';
    platform.advance(60_000);
  });

  it('lists the commits that changed a file, newest first', async () => {
    expect((await history.fileHistory(JOB)).map((c) => c.id)).toEqual([v2, v1]);
    expect((await history.fileHistory(NOTES)).map((c) => c.id)).toEqual([v2]);
  });

  it('reads a file as a commit holds it, without writing', async () => {
    await folder.writeAtomic(JOB, 'title: Three\n');
    expect(text(await history.readAt(v1, JOB))).toBe('title: One\n');
    expect(await folder.readText(JOB)).toBe('title: Three\n');
    await expect(history.readAt(v1, NOTES)).rejects.toMatchObject({ code: 'not-found' });
  });

  it('restores one file: commits the current state first, then the restore', async () => {
    await folder.writeAtomic(JOB, 'title: Three\n');
    const result = await history.restoreFile(v1, JOB);
    expect(await folder.readText(JOB)).toBe('title: One\n');
    expect(result.before?.subject).toBe('Saved before restore');
    expect(result.restored?.subject).toBe('Restored job from 2026-12-15 10:00 UTC');
    expect(text(await folder.git().readAt(result.before?.id ?? '', JOB))).toBe('title: Three\n');
  });

  it('refuses a file or commit that is not in history, and changes nothing', async () => {
    await expect(history.restoreFile(v1, NOTES)).rejects.toMatchObject({ code: 'not-found' });
    await expect(history.restoreFile('f'.repeat(40), JOB)).rejects.toMatchObject({
      code: 'not-found',
    });
    expect(await subjects()).toHaveLength(3);
  });

  it('restores the folder, leaves newer files in place and lists them', async () => {
    await folder.writeAtomic(JOB, 'title: Three\n');
    const result = await history.restoreFolder(v1);
    expect(await folder.readText(JOB)).toBe('title: One\n');
    expect(await folder.readText(NOTES)).toBe('notes\n');
    expect(result.notInCommit).toEqual([NOTES]);
    expect(result.restored).toEqual(['.gitignore', 'career-aid.json', JOB]);
    expect(result.after?.subject).toBe('Restored the folder from 2026-12-15 10:00 UTC');
  });

  it('keeps history on when the restored manifest has it off', async () => {
    await history.disable();
    const off = (await folder.git().log())[0]?.id ?? '';
    await history.enable();
    await history.restoreFolder(off);
    expect((await manifest()).versionHistory).toBe(true);
    await history.restoreFile(off, 'career-aid.json');
    expect((await manifest()).versionHistory).toBe(true);
  });

  it('commits what a failed folder restore wrote, then reports the failure', async () => {
    await folder.writeAtomic(JOB, 'title: Three\n');
    const doc = 'documents/01M8R9W90068460E9K0C5E11NP/meta.yaml';
    await folder.mkdir(doc.slice(0, doc.lastIndexOf('/')));
    await folder.writeAtomic(doc, 'x\n');
    const withDoc = (await history.flush())?.id ?? '';
    await folder.writeAtomic(doc, 'y\n');
    // A folder where the commit has the job: the write fails after the document was restored.
    const blocked = wrapFolder(folder, {
      writeAtomicBytes: (path, bytes) =>
        path === JOB
          ? Promise.reject(new Error('a folder is in the way'))
          : folder.writeAtomicBytes(path, bytes),
    });
    const h = createHistory(platform, blocked);
    await h.open();
    await expect(h.restoreFolder(withDoc)).rejects.toThrow('a folder is in the way');
    expect((await subjects())[0]).toMatch(/^Partly restored the folder from /);
    expect(await folder.readText(doc)).toBe('x\n');
  });

  it('needs history on to restore', async () => {
    await history.disable();
    await expect(history.restoreFile(v1, JOB)).rejects.toMatchObject({
      name: 'HistoryError',
      code: 'off',
    });
  });

  it('makes the backup before a migration a commit, or names the last one', async () => {
    await folder.writeAtomic(NOTES, 'changed\n');
    const before = await history.backupBefore('before-migration');
    expect(before.subject).toBe('Saved before migration');
    expect((await history.backupBefore('before-migration')).id).toBe(before.id);
  });
});
