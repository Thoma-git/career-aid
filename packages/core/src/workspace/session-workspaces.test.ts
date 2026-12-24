// The session's workspaces (decision 0044): switching between known folders, forgetting one, the
// accent and the sync note, and the watcher that runs while a folder is open.
import { describe, expect, it, vi } from 'vitest';

import { type AppConfigStore, loadAppConfig } from '../app-config/app-config';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { LOCK_PATH } from '../platform/lock';
import { FileError, wrapFolder } from '../platform/platform';
import { createDataFolder } from '../repository/create';
import { createRepository } from '../repository/repository';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '../repository/testing/manifest-fields';
import { sampleValue } from '../schema/testing/sample';
import { lockByOther } from '../validation/testing/helpers';
import { stringifyYaml } from '../yaml';
import { createWorkspaceSession } from './session';
import type { WorkspaceChange } from './state';

const NOW = '2026-12-23T10:00:00Z';
const A = '/home/jane/career-aid';
const B = '/home/jane/friend';
const SYNCED = '/home/jane/Dropbox/career-aid';
const DEMO = '/tmp/career-aid-demo-1';
const JOB = `01JF${'1'.padStart(22, '0')}`;
const JOB_PATH = `jobs/${JOB}/job.yaml`;
const COPY = 'profile/profile (conflicted copy).yaml';

/** The host's timer: core's own types leave it out, since core reaches time through `Platform`. */
const { setTimeout: hostTimer } = globalThis as unknown as {
  setTimeout: (run: () => void, ms: number) => void;
};

/**
 * Let everything pending run: promise callbacks, and the hashing, which the host does off the
 * microtask queue. The in-memory platform's own clock only moves with `advance`.
 */
async function flush(): Promise<void> {
  for (let i = 0; i < 3; i++)
    await new Promise<void>((done) => {
      hostTimer(done, 0);
    });
}

async function existing(platform: InMemoryPlatform, root: string, profileName: string) {
  const made = await createDataFolder(platform, root, { ...FIELDS, profileName });
  await made.lock.release();
  await createRepository(platform.folder(root)).write(
    'job',
    { 'job-id': JOB },
    sampleValue('job', { id: JOB }),
  );
}

interface Setup {
  /** Wraps the app config the session gets; the test still reads the real one. */
  config?: (store: AppConfigStore) => AppConfigStore;
  /** Wait for each open's background part (recording it, the backup); default true. */
  wait?: boolean;
}

async function setup({ config: wrap = (store) => store, wait = true }: Setup = {}) {
  const platform = new InMemoryPlatform({ now: NOW });
  await existing(platform, A, 'Jane Doe');
  await existing(platform, B, 'Max Muster');
  await existing(platform, SYNCED, 'Jane in Dropbox');
  const config = await loadAppConfig(platform);
  const picks: string[] = [];
  const log = vi.fn<(line: string) => void>();
  const showFolder = vi.fn<(root: string) => Promise<boolean>>(() => Promise.resolve(true));
  const session = createWorkspaceSession({
    platform,
    config: wrap(config),
    appVersion: '0.2.0',
    userName: 'jane',
    pickFolder: () => Promise.resolve(picks.shift() ?? null),
    demo: {
      create: async () => {
        await existing(platform, DEMO, 'Jane Doe (example)');
        return DEMO;
      },
      discard: (root) => {
        platform.removeTree(root);
        return Promise.resolve();
      },
    },
    log,
    reveal: () => Promise.resolve(true),
    showFolder,
  });
  const changes: WorkspaceChange['changed'][] = [];
  session.onChange(({ changed }) => changes.push(changed));
  /** Open `root` through the picker, as the welcome screen does. */
  const open = async (root: string) => {
    picks.push(root);
    const result = await session.open();
    if (result.outcome !== 'opened') throw new Error(result.outcome);
    // The background part (recording it, the backup) is done once close or the next call waits.
    if (wait) await session.known();
    return result.state;
  };
  /** Another program's change: let the event arrive, the debounce run out, the check finish. */
  const outside = async (change: () => unknown) => {
    await change();
    await flush();
    platform.advance(150);
    await flush();
    // The update is applied in the session's queue: a call behind it waits for it.
    await session.state();
    await flush();
    await session.state();
  };
  return { platform, config, session, changes, open, outside, log, showFolder };
}

const hasLock = (platform: InMemoryPlatform, root: string) =>
  platform.folder(root).kindOf(LOCK_PATH);

describe('workspaces: accent and known folders', () => {
  it('gives each folder its accent, and the demo graphite', async () => {
    const { session, open, platform } = await setup();
    expect(await open(A)).toMatchObject({ accent: 'indigo', syncNote: null });
    platform.advance(1_000);
    expect(await open(B)).toMatchObject({ accent: 'teal' });
    const demo = await session.openDemo();
    expect(demo).toMatchObject({ outcome: 'opened', state: { demo: true, accent: 'graphite' } });
    // The demo is never listed.
    expect((await session.known()).map((k) => k.path)).toEqual([B, A]);
  });

  it('saves the accent the open showed, even when another folder was opened meanwhile', async () => {
    const { promise: gate, resolve: letGo } = Promise.withResolvers<undefined>();
    const { session, config, open } = await setup({
      // Recording waits, as a slow disk would: both opens happen before either is saved.
      config: (store) => ({
        ...store,
        recordOpen: (...args) => gate.then(() => store.recordOpen(...args)),
      }),
      wait: false,
    });
    const shownA = await open(A);
    // B's accent is chosen before A's record is saved; closing A then waits for that save.
    const openingB = open(B);
    await flush();
    letGo(undefined);
    const shownB = await openingB;
    await session.close();
    const saved = new Map(config.folders().map((f) => [f.path, f.accent]));
    expect(saved.get(A)).toBe(shownA.accent);
    expect(saved.get(B)).toBe(shownB.accent);
  });

  it('lists a folder just opened even when recording it is slow', async () => {
    const { promise: gate, resolve: letGo } = Promise.withResolvers<undefined>();
    const { session, open } = await setup({
      config: (store) => ({
        ...store,
        recordOpen: (...args) => gate.then(() => store.recordOpen(...args)),
      }),
      wait: false,
    });
    await open(A);
    // The open has returned; the list it leads to must not miss the folder.
    let answered = false;
    const listing = session.known().then((known) => {
      answered = true;
      return known;
    });
    await flush();
    expect(answered).toBe(false);
    letGo(undefined);
    expect((await listing).map((k) => [k.path, k.open])).toEqual([[A, true]]);
  });

  it('lists the known folders, newest first, with the open one marked', async () => {
    const { session, open, platform } = await setup();
    await open(A);
    platform.advance(1_000);
    await open(B);
    const known = await session.known();
    expect(known.map(({ path, name, accent, open }) => ({ path, name, accent, open }))).toEqual([
      { path: B, name: 'Max Muster', accent: 'teal', open: true },
      { path: A, name: 'Jane Doe', accent: 'indigo', open: false },
    ]);
    expect(Date.parse(known[0]?.lastOpenedAt ?? '')).toBeGreaterThan(
      Date.parse(known[1]?.lastOpenedAt ?? ''),
    );
  });
});

describe('workspaces: switching', () => {
  it('opens a known folder and releases the lock of the one before', async () => {
    const { session, open, platform } = await setup();
    await open(A);
    await open(B);
    expect(await hasLock(platform, B)).toBe('file');
    const result = await session.switchTo(A);
    expect(result).toMatchObject({ outcome: 'opened', state: { root: A, name: 'Jane Doe' } });
    expect(await hasLock(platform, B)).toBeNull();
    expect(await hasLock(platform, A)).toBe('file');
    expect((await session.known()).find((k) => k.open)?.path).toBe(A);
  });

  it('answers not-known for a path the app config does not list, and stays put', async () => {
    const { session, open } = await setup();
    await open(A);
    await expect(session.switchTo(B)).resolves.toEqual({ outcome: 'not-known' });
    await expect(session.state()).resolves.toMatchObject({ root: A });
  });

  it('answers opened, unchanged, for the folder already open', async () => {
    const { session, open, platform } = await setup();
    await open(A);
    await expect(session.switchTo(A)).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: A, readOnly: null },
    });
    expect(await hasLock(platform, A)).toBe('file');
  });

  it('stays on the open folder when the next one does not open', async () => {
    const { session, open, platform } = await setup();
    await open(B);
    await open(A);
    platform.removeTree(`${B}/career-aid.json`);
    await expect(session.switchTo(B)).resolves.toMatchObject({ outcome: 'manifest-missing' });
    await expect(session.state()).resolves.toMatchObject({ root: A, readOnly: null });
    expect(await hasLock(platform, A)).toBe('file');
  });
});

describe('workspaces: forgetting', () => {
  it('removes a folder from the list and never touches its files', async () => {
    const { session, open, platform } = await setup();
    await open(B);
    await open(A);
    await expect(session.forget(B)).resolves.toBe('forgotten');
    expect((await session.known()).map((k) => k.path)).toEqual([A]);
    expect(await platform.folder(B).kindOf('career-aid.json')).toBe('file');
    expect(await platform.folder(B).kindOf(JOB_PATH)).toBe('file');
  });

  it('refuses the open folder, and answers not-known for an unlisted one', async () => {
    const { session, open } = await setup();
    await open(A);
    await expect(session.forget(A)).resolves.toBe('is-open');
    await expect(session.forget(B)).resolves.toBe('not-known');
    expect((await session.known()).map((k) => k.path)).toEqual([A]);
  });
});

describe('workspaces: showing a folder', () => {
  it('shows a known folder in the file manager, open or not', async () => {
    const { session, open, showFolder } = await setup();
    await open(B);
    await open(A);
    await expect(session.show(B)).resolves.toBe('shown');
    await expect(session.show(A)).resolves.toBe('shown');
    expect(showFolder.mock.calls).toEqual([[B], [A]]);
  });

  it('answers not-known for an unlisted path, and show-failed when the system could not', async () => {
    const { session, open, showFolder, log } = await setup();
    await open(A);
    await expect(session.show(B)).resolves.toBe('not-known');
    expect(showFolder).not.toHaveBeenCalled();
    showFolder.mockResolvedValueOnce(false);
    await expect(session.show(A)).resolves.toBe('show-failed');
    showFolder.mockRejectedValueOnce(new Error('no file manager'));
    await expect(session.show(A)).resolves.toBe('show-failed');
    expect(log.mock.calls.flat().join('\n')).not.toContain(A);
  });
});

describe('workspaces: the sync note', () => {
  it('is in the state until dismissed, and stays dismissed', async () => {
    const { session, open, config } = await setup();
    expect(await open(SYNCED)).toMatchObject({ syncNote: 'dropbox' });
    await session.dismissSyncNote();
    await expect(session.state()).resolves.toMatchObject({ syncNote: null });
    expect(config.folders()[0]?.syncNoteShownAt).toBeDefined();
    await open(A);
    await expect(session.switchTo(SYNCED)).resolves.toMatchObject({ state: { syncNote: null } });
  });

  it('comes back at the next open if it was not dismissed', async () => {
    const { session, open } = await setup();
    await open(SYNCED);
    await open(A);
    await expect(session.switchTo(SYNCED)).resolves.toMatchObject({
      state: { syncNote: 'dropbox' },
    });
  });
});

describe('workspaces: the watcher', () => {
  it('lists a broken outside edit, left in place, and drops it once fixed', async () => {
    const { session, open, outside, platform, changes } = await setup();
    await open(A);
    const folder = platform.folder(A);
    const good = await folder.readText(JOB_PATH);
    await outside(() => folder.writeAtomic(JOB_PATH, good.replace(/^title: .*$/m, 'title: 42')));
    const { issues } = await session.repair.list();
    expect(issues).toMatchObject([{ kind: 'invalid-file', path: JOB_PATH, quarantinedTo: null }]);
    await expect(session.state()).resolves.toMatchObject({ issues: { files: 1 } });
    expect(changes).toContain('issues');
    expect(changes).toContain('state');
    // The file left the index, so what shows it is stale.
    expect(changes).toContain('data');
    // Still in place: the watcher never quarantines.
    expect(await folder.kindOf(JOB_PATH)).toBe('file');

    changes.length = 0;
    await outside(() => folder.writeAtomic(JOB_PATH, good.replace(/^title: .*$/m, 'title: Fixed')));
    await expect(session.repair.list()).resolves.toMatchObject({ issues: [] });
    expect(changes).toContain('data');
    expect(changes).toContain('issues');
  });

  it('shows a broken file again after its issue was discarded and the file fixed', async () => {
    const { session, open, outside, platform } = await setup();
    await open(A);
    const folder = platform.folder(A);
    const good = await folder.readText(JOB_PATH);
    const broken = good.replace(/^title: .*$/m, 'title: 42');
    await outside(() => folder.writeAtomic(JOB_PATH, broken));
    const [issue] = (await session.repair.list()).issues;
    await session.repair.discard(issue?.id ?? '');
    await outside(() => folder.writeAtomic(JOB_PATH, good));
    await outside(() => folder.writeAtomic(JOB_PATH, broken));
    await expect(session.repair.list()).resolves.toMatchObject({
      issues: [{ kind: 'invalid-file', path: JOB_PATH }],
    });
  });

  it('signals data for a valid outside edit, and lists conflict copies as they come and go', async () => {
    const { session, open, outside, platform, changes } = await setup();
    await open(A);
    const folder = platform.folder(A);
    const job = await folder.readText(JOB_PATH);
    await outside(() => folder.writeAtomic(JOB_PATH, `${job}\n`));
    expect(changes).toEqual(['data']);

    await outside(() => folder.writeAtomic(COPY, stringifyYaml({})));
    await expect(session.repair.list()).resolves.toMatchObject({
      issues: [{ kind: 'conflict-copy', path: COPY }],
    });
    await expect(session.state()).resolves.toMatchObject({ issues: { conflicts: 1 } });
    await outside(() => folder.removeIfUnchanged(COPY, stringifyYaml({})));
    await expect(session.repair.list()).resolves.toMatchObject({ issues: [] });
  });

  it('takes its lock again when .lock is removed by hand', async () => {
    const { session, open, outside, platform, changes } = await setup();
    await open(A);
    const folder = platform.folder(A);
    const lock = await folder.readText(LOCK_PATH);
    await outside(() => folder.removeIfUnchanged(LOCK_PATH, lock));
    expect(await hasLock(platform, A)).toBe('file');
    await expect(session.state()).resolves.toMatchObject({ root: A, readOnly: null });
    expect(changes).toContain('state');
  });

  it('opens read-only when another process took the lock over', async () => {
    const { session, open, outside, platform } = await setup();
    await open(A);
    const folder = platform.folder(A);
    const lock = await folder.readText(LOCK_PATH);
    await outside(async () => {
      await folder.removeIfUnchanged(LOCK_PATH, lock);
      await lockByOther(platform, A);
    });
    await expect(session.state()).resolves.toMatchObject({
      root: A,
      readOnly: { kind: 'held-here' },
    });
    // The other process's lock is left alone.
    expect(await hasLock(platform, A)).toBe('file');
  });

  it('closes the folder, and says why, when opening it again fails', async () => {
    const { session, open, outside, platform, changes } = await setup();
    await open(A);
    const folder = platform.folder(A);
    const lock = await folder.readText(LOCK_PATH);
    const real = platform.folder.bind(platform);
    vi.spyOn(platform, 'folder').mockImplementation((root) =>
      root === A
        ? wrapFolder(real(root), {
            readText: (path) => Promise.reject(new FileError('io', path)),
            readBytes: (path) => Promise.reject(new FileError('io', path)),
          })
        : real(root),
    );
    await outside(() => folder.removeIfUnchanged(LOCK_PATH, lock));
    await expect(session.state()).resolves.toEqual({
      status: 'none',
      lastFolder: { name: 'Jane Doe', path: A, problem: 'failed' },
    });
    expect(changes).toContain('state');
  });

  it('closes the folder when its manifest is removed, and says why', async () => {
    const { session, open, outside, platform, changes } = await setup();
    await open(A);
    await outside(() => {
      platform.removeTree(`${A}/career-aid.json`);
    });
    await expect(session.state()).resolves.toMatchObject({
      status: 'none',
      lastFolder: { path: A, problem: 'manifest-missing' },
    });
    expect(changes).toContain('state');
  });

  it('stops watching the folder it closes', async () => {
    const { session, open, outside, platform, changes } = await setup();
    await open(A);
    await open(B);
    changes.length = 0;
    const folder = platform.folder(A);
    const job = await folder.readText(JOB_PATH);
    await outside(() => folder.writeAtomic(JOB_PATH, job.replace(/^title: .*$/m, 'title: 42')));
    expect(changes).toEqual([]);
    await expect(session.repair.list()).resolves.toMatchObject({ issues: [] });
    await session.close();
    await outside(() => platform.folder(B).writeAtomic(JOB_PATH, 'not: [valid'));
    expect(changes).toEqual([]);
  });

  it('lets a listener go', async () => {
    const { session, open, outside, platform } = await setup();
    await open(A);
    const seen = vi.fn();
    const stop = session.onChange(seen);
    stop();
    const folder = platform.folder(A);
    const job = await folder.readText(JOB_PATH);
    await outside(() => folder.writeAtomic(JOB_PATH, `${job}\n`));
    expect(seen).not.toHaveBeenCalled();
  });
});
