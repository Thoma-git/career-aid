import { describe, expect, it, vi } from 'vitest';

import { loadAppConfig } from '../app-config/app-config';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { LOCK_PATH, lockText } from '../platform/lock';
import { createDataFolder } from '../repository/create';
import { emptyCriteria } from '../schema/criteria';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '../repository/testing/manifest-fields';
import { DEFAULT_THEME_ID } from '../schema/cv';
import { SCHEMA_VERSION } from '../schema/manifest';
import { lockByOther } from '../validation/testing/helpers';
import { type FolderPurpose, type WorkspaceDeps, createWorkspaceSession } from './session';

const NOW = '2026-12-19T10:15:03Z';
const DEMO = '/tmp/career-aid-demo-1';

interface Setup {
  platform?: InMemoryPlatform;
  picks?: (string | null)[];
  openOptions?: WorkspaceDeps['openOptions'];
}

async function setup({
  platform = new InMemoryPlatform({ now: NOW }),
  picks = [],
  openOptions,
}: Setup = {}) {
  const config = await loadAppConfig(platform);
  const log = vi.fn<(line: string) => void>();
  const pickFolder = vi.fn<(purpose: FolderPurpose) => Promise<string | null>>(() =>
    Promise.resolve(picks.shift() ?? null),
  );
  const reveal = vi.fn<WorkspaceDeps['reveal']>(() => Promise.resolve(true));
  const discard = vi.fn((root: string) => {
    platform.removeTree(root);
    return Promise.resolve();
  });
  const deps: WorkspaceDeps = {
    platform,
    config,
    appVersion: '0.2.0',
    userName: 'jane',
    pickFolder,
    demo: {
      create: async () => {
        await createDataFolder(platform, DEMO, FIELDS).then((made) => made.lock.release());
        return DEMO;
      },
      discard,
    },
    log,
    reveal,
    showFolder: () => Promise.resolve(true),
    ...(openOptions && { openOptions }),
  };
  return {
    platform,
    config,
    log,
    pickFolder,
    discard,
    reveal,
    session: createWorkspaceSession(deps),
  };
}

/** A data folder at `root`, made the way the app makes one, unlocked again. */
async function existing(platform: InMemoryPlatform, root: string, profileName = 'Jane Doe') {
  const made = await createDataFolder(platform, root, { ...FIELDS, profileName });
  await made.lock.release();
  return platform.folder(root);
}

const lines = (log: ReturnType<typeof vi.fn>) => log.mock.calls.map(([line]) => String(line));

describe('workspace session: nothing open', () => {
  it('starts with nothing open and no last folder when none is known', async () => {
    const { session } = await setup();
    await session.start();
    await expect(session.state()).resolves.toEqual({ status: 'none', lastFolder: null });
  });

  it('returns cancelled, and changes nothing, when the picker is cancelled', async () => {
    const { session, platform } = await setup({ picks: [null, null] });
    await expect(session.create('en')).resolves.toEqual({ outcome: 'cancelled' });
    await expect(session.open()).resolves.toEqual({ outcome: 'cancelled' });
    expect((await platform.folder('/').list('')).map((entry) => entry.name)).toEqual(['config']);
  });
});

describe('workspace session: create', () => {
  it('creates a folder with defaults from the UI language, opens it and remembers it', async () => {
    const { session, platform, config, pickFolder } = await setup({ picks: ['/home/jane/cv'] });
    const result = await session.create('en');
    expect(pickFolder).toHaveBeenCalledWith('create');
    expect(result).toEqual({
      outcome: 'opened',
      warnings: [],
      state: {
        status: 'open',
        root: '/home/jane/cv',
        name: 'jane',
        demo: false,
        readOnly: null,
        issues: { files: 0, references: 0, conflicts: 0 },
        accent: 'indigo',
        syncNote: null,
      },
    });
    const manifest = JSON.parse(
      await platform.folder('/home/jane/cv').readText('career-aid.json'),
    ) as Record<string, unknown>;
    expect(manifest).toMatchObject({
      schemaVersion: SCHEMA_VERSION,
      createdWithAppVersion: '0.2.0',
      profileName: 'jane',
      locale: 'en-international',
      defaultDocumentLanguage: 'en',
      defaultThemeId: DEFAULT_THEME_ID,
    });
    expect(manifest).not.toHaveProperty('versionHistory');
    await expect(session.state()).resolves.toMatchObject({ status: 'open', root: '/home/jane/cv' });
    // Remembered after the open returns; close waits for that.
    await session.close();
    expect(config.lastOpened()).toMatchObject({ path: '/home/jane/cv', displayName: 'jane' });
  });

  it('writes de-CH for German', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await session.create('de');
    const manifest = JSON.parse(await platform.folder('/d').readText('career-aid.json')) as Record<
      string,
      unknown
    >;
    expect(manifest).toMatchObject({ locale: 'de-CH', defaultDocumentLanguage: 'de' });
  });

  it('makes the first daily backup of a new folder after the open, before the lock goes', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await session.create('en');
    await session.close();
    const backups = await platform.folder('/d').list('.backups');
    expect(backups.map((entry) => entry.name)).toEqual([expect.stringMatching(/daily\.zip$/)]);
  });

  it('refuses a folder inside the app and says why', async () => {
    const platform = new InMemoryPlatform({ now: NOW, appDirs: ['/opt/career-aid'] });
    const { session, log } = await setup({ platform, picks: ['/opt/career-aid/data'] });
    await expect(session.create('en')).resolves.toEqual({
      outcome: 'refused',
      code: 'inside-app',
      path: '/opt/career-aid/data',
    });
    await expect(session.state()).resolves.toMatchObject({ status: 'none' });
    expect(lines(log)).toContain('data folder create refused: inside-app');
  });

  it('refuses an existing data folder: open it instead', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await existing(platform, '/d');
    await expect(session.create('en')).resolves.toMatchObject({
      outcome: 'refused',
      code: 'already-data-folder',
    });
  });

  it('passes on the git-remote warning', async () => {
    const platform = new InMemoryPlatform({ now: NOW, gitRemoteRepos: ['/repo'] });
    const { session } = await setup({ platform, picks: ['/repo/data'] });
    await expect(session.create('en')).resolves.toMatchObject({
      outcome: 'opened',
      warnings: ['git-remote'],
    });
  });
});

describe('workspace session: open', () => {
  it('opens an existing folder and remembers it under its profile name', async () => {
    const { session, platform, config, pickFolder } = await setup({ picks: ['/d'] });
    await existing(platform, '/d');
    await expect(session.open()).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: '/d', name: 'Jane Doe', readOnly: null },
    });
    expect(pickFolder).toHaveBeenCalledWith('open');
    expect(await platform.folder('/d').kindOf(LOCK_PATH)).toBe('file');
    await session.close();
    expect(config.lastOpened()).toMatchObject({ path: '/d', displayName: 'Jane Doe' });
  });

  it('counts what validation found', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    const folder = await existing(platform, '/d');
    await folder.writeAtomic('profile/criteria.yaml', 'weights: [\n');
    await folder.writeAtomic('profile/profile-DESKTOP-1.yaml', 'x: 1\n');
    await expect(session.open()).resolves.toMatchObject({
      state: { issues: { files: 1, references: 0, conflicts: 1 } },
    });
  });

  it('says a folder is not a data folder', async () => {
    const { session, platform } = await setup({ picks: ['/empty'] });
    await platform.folder('/empty').mkdir('');
    await expect(session.open()).resolves.toEqual({
      outcome: 'not-a-data-folder',
      path: '/empty',
    });
  });

  it('closes the open folder before opening another', async () => {
    const { session, platform } = await setup({ picks: ['/a', '/b'] });
    await existing(platform, '/a');
    await existing(platform, '/b', 'Other');
    await session.open();
    await session.open();
    expect(await platform.folder('/a').kindOf(LOCK_PATH)).toBeNull();
    await expect(session.state()).resolves.toMatchObject({ root: '/b', name: 'Other' });
  });

  it('keeps the open folder when create refuses the picked one', async () => {
    const { session, platform } = await setup({ picks: ['/a', '/a'] });
    await existing(platform, '/a');
    await session.open();
    await expect(session.create('en')).resolves.toMatchObject({ outcome: 'refused' });
    await expect(session.state()).resolves.toMatchObject({ root: '/a', readOnly: null });
    expect(await platform.folder('/a').kindOf(LOCK_PATH)).toBe('file');
  });

  it('keeps the open folder when the picked one does not open', async () => {
    const { session, platform } = await setup({ picks: ['/a', '/empty'] });
    await existing(platform, '/a');
    await platform.folder('/empty').mkdir('');
    await session.open();
    await expect(session.open()).resolves.toMatchObject({ outcome: 'not-a-data-folder' });
    await expect(session.state()).resolves.toMatchObject({ root: '/a', readOnly: null });
  });

  it('opening the open folder again keeps it writable', async () => {
    const { session, platform } = await setup({ picks: ['/a', '/a'] });
    await existing(platform, '/a');
    await session.open();
    await expect(session.open()).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: '/a', readOnly: null },
    });
  });

  it('closes while the folder picker is still open', async () => {
    const platform = new InMemoryPlatform({ now: NOW });
    await existing(platform, '/a');
    const { session, pickFolder } = await setup({ platform, picks: ['/a'] });
    await session.open();
    let answer: (path: string | null) => void = () => undefined;
    pickFolder.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const picking = session.open();
    await session.close();
    expect(await platform.folder('/a').kindOf(LOCK_PATH)).toBeNull();
    answer(null);
    await expect(picking).resolves.toEqual({ outcome: 'cancelled' });
  });

  it('logs a cleared stale lock with why, pid, host and start time', async () => {
    const { session, platform, log } = await setup({ picks: ['/d'] });
    const folder = await existing(platform, '/d');
    const host = platform.process().hostname;
    await folder.writeAtomic(
      LOCK_PATH,
      lockText({
        app: 'career-aid',
        pid: 999,
        hostname: host,
        startedAt: '2026-12-01T09:00:00.000Z',
      }),
    );
    await session.open();
    expect(lines(log)).toContain(
      `lock cleared (dead-process): pid 999 on ${host}, started 2026-12-01T09:00:00.000Z`,
    );
  });

  it('never logs a path', async () => {
    const { session, platform, log } = await setup({
      picks: ['/home/jane/secret', '/home/jane/x'],
    });
    await existing(platform, '/home/jane/secret');
    await session.open();
    await session.open();
    expect(lines(log).join('\n')).not.toContain('/home/jane');
  });
});

describe('workspace session: recreate manifest', () => {
  it('recreates a missing manifest when asked, then opens the folder', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    const folder = await existing(platform, '/d');
    platform.removeTree('/d/career-aid.json');
    await expect(session.open()).resolves.toEqual({ outcome: 'manifest-missing', path: '/d' });
    await expect(session.recreateManifest('de')).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: '/d', name: 'jane' },
    });
    expect(await folder.kindOf('career-aid.json')).toBe('file');
  });

  it('recreates a manifest a migration broke, then opens the folder', async () => {
    const { session, platform } = await setup({
      picks: ['/d'],
      openOptions: {
        target: SCHEMA_VERSION + 1,
        migrations: [
          {
            to: SCHEMA_VERSION + 1,
            description: 'test',
            manifest: (m) => ({ ...(m as object), locale: 'xx' }),
          },
        ],
      },
    });
    await existing(platform, '/d');
    await expect(session.open()).resolves.toMatchObject({ outcome: 'manifest-invalid' });
    // The migration wrote the broken manifest at the new version, so recreating replaces it.
    await expect(session.recreateManifest('en')).resolves.toMatchObject({ outcome: 'opened' });
    await expect(session.recreateManifest('en')).resolves.toEqual({ outcome: 'nothing-to-do' });
  });

  it('says the folder is in use, with nothing to take over, when another process locked it', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await existing(platform, '/d');
    platform.removeTree('/d/career-aid.json');
    await session.open();
    await lockByOther(platform, '/d');
    await expect(session.recreateManifest('en')).resolves.toMatchObject({
      outcome: 'in-use',
      reason: { kind: 'held-here', holder: { pid: 4242 } },
    });
    await expect(session.takeOver('offered')).resolves.toEqual({ outcome: 'nothing-to-do' });
  });

  it('has nothing to recreate without such an open first', async () => {
    const { session } = await setup();
    await expect(session.recreateManifest('en')).resolves.toEqual({ outcome: 'nothing-to-do' });
  });
});

describe('workspace session: a held lock', () => {
  it('opens read-only with the reason, and takes over into a full open', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await existing(platform, '/d');
    await lockByOther(platform, '/d');
    await expect(session.open()).resolves.toMatchObject({
      outcome: 'opened',
      state: { readOnly: { kind: 'held-here', holder: { pid: 4242 } } },
    });
    await expect(session.takeOver('open')).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: '/d', readOnly: null },
    });
    const lock = JSON.parse(await platform.folder('/d').readText(LOCK_PATH)) as { pid: number };
    expect(lock.pid).toBe(platform.process().pid);
  });

  it('takes over a folder that needs a migration and migrates it', async () => {
    const { session, platform } = await setup({
      picks: ['/d'],
      openOptions: {
        target: SCHEMA_VERSION + 1,
        migrations: [
          { to: SCHEMA_VERSION + 1, description: 'test', manifest: (m) => m, files: {} },
        ],
      },
    });
    await existing(platform, '/d');
    await lockByOther(platform, '/d');
    await expect(session.open()).resolves.toMatchObject({
      outcome: 'locked-needs-migration',
      reason: { kind: 'held-here' },
      found: SCHEMA_VERSION,
      supported: SCHEMA_VERSION + 1,
    });
    await expect(session.takeOver('offered')).resolves.toMatchObject({
      outcome: 'opened',
      state: { readOnly: null },
    });
  });

  it('takes over the folder offered, or the read-only folder open, as asked', async () => {
    const { session, platform } = await setup({
      picks: ['/r', '/d', '/r', '/d'],
      openOptions: {
        target: SCHEMA_VERSION + 1,
        migrations: [
          { to: SCHEMA_VERSION + 1, description: 'test', manifest: (m) => m, files: {} },
        ],
      },
    });
    // /r is already at the target version, so its held lock only makes it read-only.
    const r = await existing(platform, '/r', 'Read only');
    const manifest = JSON.parse(await r.readText('career-aid.json')) as Record<string, unknown>;
    await r.writeAtomic(
      'career-aid.json',
      JSON.stringify({ ...manifest, schemaVersion: SCHEMA_VERSION + 1 }),
    );
    await lockByOther(platform, '/r');
    await existing(platform, '/d');
    await lockByOther(platform, '/d');
    await expect(session.open()).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: '/r', readOnly: { kind: 'held-here' } },
    });
    await expect(session.open()).resolves.toMatchObject({ outcome: 'locked-needs-migration' });
    // The banner of the folder still open asks for that folder, even with an offer waiting.
    await expect(session.takeOver('open')).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: '/r', readOnly: null },
    });
    await lockByOther(platform, '/r');
    await session.close();
    await expect(session.open()).resolves.toMatchObject({ state: { root: '/r' } });
    await expect(session.open()).resolves.toMatchObject({ outcome: 'locked-needs-migration' });
    await expect(session.takeOver('offered')).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: '/d', readOnly: null },
    });
  });

  it('stays read-only when the lock changed since it was shown', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    const folder = await existing(platform, '/d');
    await lockByOther(platform, '/d');
    await session.open();
    const other = { app: 'career-aid', pid: 5151, hostname: 'elsewhere', startedAt: NOW } as const;
    await folder.writeAtomic(LOCK_PATH, lockText(other));
    await expect(session.takeOver('open')).resolves.toMatchObject({
      outcome: 'still-locked',
      reason: { kind: 'held-elsewhere', holder: { pid: 5151 } },
    });
    await expect(session.state()).resolves.toMatchObject({
      readOnly: { kind: 'held-elsewhere' },
    });
  });

  it('has nothing to take over when the folder is writable', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await existing(platform, '/d');
    await session.open();
    await expect(session.takeOver('open')).resolves.toEqual({ outcome: 'nothing-to-do' });
  });
});

describe('workspace session: a newer folder', () => {
  it('opens read-only with "update the app", named from its manifest', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    const folder = await existing(platform, '/d');
    const manifest = JSON.parse(await folder.readText('career-aid.json')) as object;
    await folder.writeAtomic(
      'career-aid.json',
      JSON.stringify({ ...manifest, schemaVersion: SCHEMA_VERSION + 1, newField: true }),
    );
    await expect(session.open()).resolves.toMatchObject({
      outcome: 'opened',
      state: {
        name: 'Jane Doe',
        readOnly: { kind: 'newer-schema', found: SCHEMA_VERSION + 1, supported: SCHEMA_VERSION },
      },
    });
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
  });
});

describe('workspace session: the demo', () => {
  it('opens the example copy marked as demo, without remembering or backing it up', async () => {
    const { session, platform, config } = await setup();
    await expect(session.openDemo()).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: DEMO, demo: true, readOnly: null },
    });
    expect(config.folders()).toEqual([]);
    expect(await platform.folder(DEMO).kindOf('.backups')).toBeNull();
  });

  it('discards a copy that does not open, and offers nothing to recreate', async () => {
    const platform = new InMemoryPlatform({ now: NOW });
    const { discard } = await setup({ platform });
    const broken = createWorkspaceSession({
      platform,
      config: await loadAppConfig(platform),
      appVersion: '0.2.0',
      userName: 'jane',
      pickFolder: () => Promise.resolve(null),
      demo: {
        create: async () => {
          await platform.folder(DEMO).mkdir('profile');
          return DEMO;
        },
        discard,
      },
      log: () => undefined,
      reveal: () => Promise.resolve(true),
      showFolder: () => Promise.resolve(true),
    });
    await expect(broken.openDemo()).resolves.toMatchObject({ outcome: 'manifest-missing' });
    expect(discard).toHaveBeenCalledWith(DEMO);
    await expect(broken.recreateManifest('en')).resolves.toEqual({ outcome: 'nothing-to-do' });
  });

  it('discards the copy on close', async () => {
    const { session, platform, discard } = await setup();
    await session.openDemo();
    await session.close();
    expect(discard).toHaveBeenCalledWith(DEMO);
    expect(await platform.folder(DEMO).kindOf('career-aid.json')).toBeNull();
    await expect(session.state()).resolves.toEqual({ status: 'none', lastFolder: null });
  });

  it('discards the copy when another folder is opened', async () => {
    const { session, platform, discard } = await setup({ picks: ['/d'] });
    await existing(platform, '/d');
    await session.openDemo();
    await session.open();
    expect(discard).toHaveBeenCalledWith(DEMO);
  });
});

describe('workspace session: close and start', () => {
  it('releases the lock on close', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await existing(platform, '/d');
    await session.open();
    await session.close();
    expect(await platform.folder('/d').kindOf(LOCK_PATH)).toBeNull();
    await expect(session.state()).resolves.toMatchObject({ status: 'none' });
  });

  it('reopens the last folder at start', async () => {
    const platform = new InMemoryPlatform({ now: NOW });
    await existing(platform, '/d');
    const first = await setup({ platform, picks: ['/d'] });
    await first.session.open();
    await first.session.close();

    const second = await setup({ platform });
    await second.session.start();
    await expect(second.session.state()).resolves.toMatchObject({ status: 'open', root: '/d' });
  });

  it('says why the last folder did not open at start', async () => {
    const platform = new InMemoryPlatform({ now: NOW });
    await existing(platform, '/d');
    const first = await setup({ platform, picks: ['/d'] });
    await first.session.open();
    await first.session.close();
    platform.removeTree('/d');

    const second = await setup({ platform });
    await second.session.start();
    await expect(second.session.state()).resolves.toEqual({
      status: 'none',
      lastFolder: { name: 'Jane Doe', path: '/d', problem: 'not-a-data-folder' },
    });
  });

  it('calls a failed reopen failed, and keeps going', async () => {
    const platform = new InMemoryPlatform({ now: NOW });
    await existing(platform, '/d');
    const first = await setup({ platform, picks: ['/d'] });
    await first.session.open();
    await first.session.close();

    const second = await setup({ platform });
    vi.spyOn(platform, 'folder').mockImplementation(() => {
      throw new Error('disk');
    });
    await second.session.start();
    await expect(second.session.state()).resolves.toMatchObject({
      lastFolder: { problem: 'failed' },
    });
    expect(lines(second.log)).toContain('reopening the last folder failed: Error');
  });
});

describe('workspace session: profile', () => {
  const person = { firstName: 'Jane', lastName: 'Doe' };

  it('edits the profile of the open folder and refuses with none open', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await expect(session.profile.get()).resolves.toEqual({ outcome: 'refused', code: 'no-folder' });
    await existing(platform, '/d');
    await session.open();
    await expect(session.profile.edit({ op: 'set-person', person })).resolves.toMatchObject({
      outcome: 'saved',
    });
    await expect(session.profile.get()).resolves.toMatchObject({ profile: { person } });
    await session.close();
    await expect(session.profile.edit({ op: 'set-person', person })).resolves.toMatchObject({
      code: 'no-folder',
    });
  });

  it('saves the criteria and the writing style of the open folder', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await existing(platform, '/d');
    await session.open();
    await session.criteria.save(emptyCriteria());
    await session.writingStyle.save({ text: 'Short.', base: null });
    await expect(session.criteria.get()).resolves.toMatchObject({ criteria: emptyCriteria() });
    await expect(session.writingStyle.get()).resolves.toMatchObject({ text: 'Short.' });
    await session.close();
    await expect(session.criteria.get()).resolves.toMatchObject({ code: 'no-folder' });
    await expect(session.writingStyle.get()).resolves.toMatchObject({ code: 'no-folder' });
  });

  it('refuses edits while the folder is open read-only', async () => {
    const { session, platform } = await setup({ picks: ['/d'] });
    await existing(platform, '/d');
    await lockByOther(platform, '/d');
    await session.open();
    await expect(session.profile.get()).resolves.toEqual({ outcome: 'loaded', profile: null });
    await expect(session.profile.edit({ op: 'set-person', person })).resolves.toMatchObject({
      code: 'read-only',
    });
  });
});
