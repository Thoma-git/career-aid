import { execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createHistory, createRepository } from '@career-aid/core';
import { afterEach, describe, expect, it } from 'vitest';

import { createGitRunner } from './node-git';
import { createNodePlatform } from './node-platform';

/** These tests never use the app's config folder. */
const UNUSED_CONFIG_DIR = '/nonexistent/career-aid-config';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'career-aid-node-git-'));
  made.push(dir);
  return dir;
}

const platform = createNodePlatform({ appDirs: [], appConfigDir: UNUSED_CONFIG_DIR });
const AT = new Date('2026-12-15T10:00:00Z');
const onWindows = process.platform === 'win32';

/** A shell script that creates `marker` when run: proof that git ran a program. */
async function markerScript(dir: string, marker: string): Promise<string> {
  const script = join(dir, 'run-me.sh');
  await writeFile(script, `#!/bin/sh\ntouch '${marker}'\n`);
  await chmod(script, 0o755);
  return script;
}

const exists = (path: string) =>
  readFile(path).then(
    () => true,
    () => false,
  );

describe('NodeGit', () => {
  it('runs nothing in a .git whose config names a program', async () => {
    const root = await tempDir();
    const outside = await tempDir();
    const marker = join(outside, 'ran');
    const script = await markerScript(outside, marker);
    await mkdir(join(root, '.git'));
    await writeFile(
      join(root, '.git', 'config'),
      `[core]\n\trepositoryformatversion = 0\n\tfsmonitor = ${script}\n`,
    );
    const git = platform.folder(root).git();
    expect(await git.state()).toMatchObject({ state: 'unavailable', reason: 'foreign-repository' });
    await expect(git.log()).rejects.toMatchObject({ code: 'unavailable' });
    await expect(git.commitAll('x', AT)).rejects.toMatchObject({ code: 'unavailable' });
    expect(await exists(marker)).toBe(false);
  });

  it('refuses a shared repository (commondir)', async () => {
    const root = await tempDir();
    const folder = platform.folder(root);
    await folder.git().init();
    await writeFile(join(root, '.git', 'commondir'), '../elsewhere\n');
    expect(await folder.git().state()).toMatchObject({ reason: 'foreign-repository' });
  });

  it.skipIf(onWindows)('runs no hooks, also post-commit', async () => {
    const root = await tempDir();
    const outside = await tempDir();
    const marker = join(outside, 'ran');
    const folder = platform.folder(root);
    await folder.git().init();
    const script = await markerScript(outside, marker);
    await mkdir(join(root, '.git', 'hooks'), { recursive: true });
    for (const hook of ['pre-commit', 'commit-msg', 'post-commit']) {
      await writeFile(join(root, '.git', 'hooks', hook), await readFile(script));
      await chmod(join(root, '.git', 'hooks', hook), 0o755);
    }
    await folder.writeAtomic('a.md', 'a');
    expect(await folder.git().commitAll('One', AT)).not.toBeNull();
    expect(await exists(marker)).toBe(false);
  });

  it('commits as the app, with the given date, whatever the user configured', async () => {
    const root = await tempDir();
    const folder = platform.folder(root);
    await folder.git().init();
    await folder.writeAtomic('a.md', 'a');
    const commit = await folder.git().commitAll('One', AT);
    const show = execFileSync(
      'git',
      ['--git-dir', join(root, '.git'), 'log', '-1', '--format=%an <%ae>|%cn|%aI|%B'],
      { encoding: 'utf8' },
    );
    expect(show).toBe('career-aid <career-aid@localhost>|career-aid|2026-12-15T10:00:00Z|One\n\n');
    expect(commit?.at).toEqual(AT);
  });

  it('keeps a message as written, lines starting with # included', async () => {
    const root = await tempDir();
    const folder = platform.folder(root);
    await folder.git().init();
    await folder.writeAtomic('a.md', 'a');
    await folder.git().commitAll('Updated job\n\n# not a comment\n', AT);
    const body = execFileSync(
      'git',
      ['--git-dir', join(root, '.git'), 'log', '-1', '--format=%B'],
      {
        encoding: 'utf8',
      },
    );
    expect(body).toBe('Updated job\n\n# not a comment\n\n');
  });

  it.skipIf(onWindows)(
    'lists regular files only: no symlinks, no nested repositories',
    async () => {
      const root = await tempDir();
      const folder = platform.folder(root);
      await folder.git().init();
      await folder.writeAtomic('a.md', 'a');
      await symlink('a.md', join(root, 'link.md'));
      await mkdir(join(root, 'documents', 'side'), { recursive: true });
      await writeFile(join(root, 'documents', 'side', 'x.md'), 'x');
      execFileSync('git', ['init', '--quiet'], { cwd: join(root, 'documents', 'side') });
      execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.com',
          'commit',
          '--quiet',
          '--allow-empty',
          '-m',
          'x',
        ],
        {
          cwd: join(root, 'documents', 'side'),
        },
      );
      const commit = await folder.git().commitAll('One', AT);
      expect(await folder.git().filesAt(commit?.id ?? '')).toEqual(['a.md']);
    },
  );

  it('takes paths literally, never as patterns', async () => {
    const root = await tempDir();
    const folder = platform.folder(root);
    await folder.git().init();
    await folder.writeAtomic('a.md', 'a');
    await folder.writeAtomic('b.md', 'b');
    await folder.git().commitAll('One', AT);
    expect(await folder.git().log('*.md')).toEqual([]);
  });

  it('says when git is not installed', async () => {
    const p = createNodePlatform({
      appDirs: [],
      appConfigDir: UNUSED_CONFIG_DIR,
      git: createGitRunner('career-aid-no-such-git'),
    });
    const git = p.folder(await tempDir()).git();
    expect(await git.state()).toEqual({ state: 'unavailable', reason: 'not-installed' });
    await expect(git.init()).rejects.toMatchObject({
      code: 'unavailable',
      reason: 'not-installed',
    });
  });

  it.skipIf(onWindows)('says when git is too old', async () => {
    const dir = await tempDir();
    const fake = join(dir, 'old-git');
    await writeFile(fake, '#!/bin/sh\necho "git version 2.20.1"\n');
    await chmod(fake, 0o755);
    const p = createNodePlatform({
      appDirs: [],
      appConfigDir: UNUSED_CONFIG_DIR,
      git: createGitRunner(fake),
    });
    expect(
      await p
        .folder(await tempDir())
        .git()
        .state(),
    ).toEqual({
      state: 'unavailable',
      reason: 'too-old',
      version: '2.20.1',
    });
  });
});

describe('version history on the system git', () => {
  it('turns on, commits a save, and restores a file from history', async () => {
    const folder = platform.folder(await tempDir());
    await createRepository(folder).write(
      'manifest',
      {},
      {
        app: 'career-aid',
        schemaVersion: 1,
        createdAt: '2026-12-01T09:00:00+01:00',
        createdWithAppVersion: '0.2.0',
        profileName: 'Jane Doe',
        defaultDocumentLanguage: 'de',
        locale: 'de-CH',
        defaultThemeId: '01M8R9W90068460E9K0C5E11NM',
      },
    );
    const history = createHistory(platform, folder);
    await history.enable();
    await folder.writeAtomic('.lock', '{}');
    await folder.mkdir('profile');
    await folder.writeAtomic('profile/profile.yaml', 'name: Jane\n');
    history.noteSave({ path: 'profile/profile.yaml', action: 'created' });
    const first = await history.flush();
    expect(first?.subject).toBe('Created master profile');
    await folder.writeAtomic('profile/profile.yaml', 'name: Jane Doe\n');
    history.noteSave({ path: 'profile/profile.yaml', action: 'updated' });

    const result = await history.restoreFile(first?.id ?? '', 'profile/profile.yaml');
    expect(await folder.readText('profile/profile.yaml')).toBe('name: Jane\n');
    expect(result.before?.subject).toBe('Saved before restore');
    expect((await history.fileHistory('profile/profile.yaml')).length).toBe(3);
    expect(await folder.git().filesAt(first?.id ?? '')).not.toContain('.lock');
  });
});
