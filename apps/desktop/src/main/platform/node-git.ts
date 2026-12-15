// The system git for version history (spec §4 "Backups", decision 0033). Every call runs `git`
// with a fixed argument list, no shell and a cleaned environment: the user's global and system
// config are ignored, hooks are off, and git runs only in a `.git` whose config holds nothing but
// what `git init` writes, so a data folder from elsewhere can't make git run a program.
import { execFile } from 'node:child_process';
import { lstat, readFile } from 'node:fs/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  type CommitMessage,
  GIT_DIR,
  type GitCommit,
  GitError,
  type GitRepo,
  type GitState,
  assertGitState,
  dataPathSegments,
  isCommitId,
  isOwnGitConfig,
  isSupportedGit,
  parseGitVersion,
} from '@career-aid/core';

import { codeOf } from '../error-tag';

/** Long enough for a commit of a large folder on a slow disk; a hung git doesn't hang history. */
const TIMEOUT_MS = 60_000;
/** Big enough for any document a data folder holds. */
const MAX_OUTPUT = 512 * 1024 * 1024;

/**
 * An empty folder of this process's own (owner-only, removed on exit) that stands in for the
 * user's home: git finds no user config, ignore or attributes file there, and no hooks. The null
 * device can't stand in: git for Windows fails on `\\.\nul/.config/git/config`.
 */
let emptyHome: string | undefined;
function privateHome(): string {
  if (emptyHome === undefined) {
    const dir = mkdtempSync(join(tmpdir(), 'career-aid-git-'));
    process.once('exit', () => {
      rmSync(dir, { recursive: true, force: true });
    });
    emptyHome = dir;
  }
  return emptyHome;
}

/** Settings that win over anything git would read: no hooks, no monitor, no signing. */
const fixedConfig = () =>
  [
    `core.hooksPath=${join(privateHome(), 'no-hooks')}`,
    'core.fsmonitor=false',
    'core.autocrlf=false',
    'core.quotePath=false',
    'commit.gpgSign=false',
    'init.defaultBranch=main',
  ].flatMap((setting) => ['-c', setting]);

/** The author of every commit: the app, never the user's own git identity. */
const AUTHOR = { name: 'career-aid', email: 'career-aid@localhost' };

/** Environment variables a child process needs to start, by OS; everything else is dropped. */
const PASSED_ENV = ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR'];

interface Result {
  code: number;
  stdout: Buffer;
}

export interface GitRunner {
  /** The `git --version` output, or null if git isn't installed. Kept once git has answered. */
  version(): Promise<string | null>;
  run(root: string, args: readonly string[], env?: Record<string, string>): Promise<Result>;
}

/** Runs `git` (or `binary`, for tests) from the PATH. */
export function createGitRunner(binary = 'git'): GitRunner {
  /** Only an answer is kept: a git installed later, or a start that failed, is asked again. */
  let found: string | undefined;
  return {
    async version() {
      if (found !== undefined) return found;
      try {
        const { code, stdout } = await runFile(binary, ['--version'], baseEnv(privateHome()));
        if (code !== 0) return null;
        found = stdout.toString('utf8');
        return found;
      } catch (error) {
        if (codeOf(error) === 'ENOENT') return null;
        throw error;
      }
    },
    run: (root, args, env = {}) =>
      runFile(binary, ['-C', root, ...fixedConfig(), ...args], { ...baseEnv(root), ...env }),
  };
}

function baseEnv(root: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of PASSED_ENV) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  return {
    ...env,
    GIT_DIR: join(root, GIT_DIR),
    GIT_WORK_TREE: root,
    // No system or global config, also for git before 2.32 (which reads $HOME/.gitconfig).
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: join(privateHome(), 'gitconfig'),
    HOME: privateHome(),
    XDG_CONFIG_HOME: privateHome(),
    USERPROFILE: privateHome(),
    GIT_ATTR_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_REPLACE_OBJECTS: '1',
    // Paths are file names, never patterns (`*`, `:(exclude)`).
    GIT_LITERAL_PATHSPECS: '1',
    LC_ALL: 'C',
  };
}

/**
 * Where git starts: the app's own folder, never the data folder. On Windows a program is looked
 * for in the current folder before the PATH, so a `git.exe` in a data folder would run. `-C`
 * moves git into the data folder after it has started.
 */
const NEUTRAL_CWD = dirname(process.execPath);

function runFile(
  binary: string,
  args: readonly string[],
  env: Record<string, string>,
): Promise<Result> {
  return new Promise((resolve, reject) => {
    execFile(
      binary,
      args,
      {
        cwd: NEUTRAL_CWD,
        env,
        encoding: 'buffer',
        maxBuffer: MAX_OUTPUT,
        timeout: TIMEOUT_MS,
        windowsHide: true,
        shell: false,
      },
      (error, stdout) => {
        if (!error) {
          resolve({ code: 0, stdout });
        } else if (typeof error.code === 'number' && !error.killed) {
          // A non-zero exit is an answer (no such object, nothing staged).
          resolve({ code: error.code, stdout });
        } else {
          reject(error instanceof Error ? error : new Error("git didn't run"));
        }
      },
    );
  });
}

/** The git repository at `<root>/.git`. */
export class NodeGit implements GitRepo {
  constructor(
    private readonly root: string,
    private readonly runner: GitRunner,
  ) {}

  async state(): Promise<GitState> {
    const output = await this.runner.version();
    const parsed = output === null ? null : parseGitVersion(output);
    if (output === null || parsed === null) {
      return { state: 'unavailable', reason: 'not-installed' };
    }
    const version = parsed.join('.');
    if (!isSupportedGit(parsed)) return { state: 'unavailable', reason: 'too-old', version };
    const dotGit = await kindAt(join(this.root, GIT_DIR));
    if (dotGit === null) return { state: 'no-repository', version };
    const own = dotGit === 'directory' && (await this.hasOwnConfig());
    return own
      ? { state: 'ready', version }
      : { state: 'unavailable', reason: 'foreign-repository', version };
  }

  async init(): Promise<void> {
    await this.need('no-repository');
    await this.git('init', ['init', '--quiet']);
    // A template directory could have added settings; check what init wrote.
    if (!(await this.hasOwnConfig())) {
      throw new GitError('unavailable', 'foreign-repository', { reason: 'foreign-repository' });
    }
  }

  async commitAll(message: CommitMessage, at: Date): Promise<GitCommit | null> {
    await this.need('ready');
    await this.git('add', ['add', '--all']);
    const staged = (
      await this.git('diff', ['diff', '--cached', '--name-only', '--no-renames', '-z'])
    )
      .split('\0')
      .filter((p) => p !== '')
      .sort();
    if (staged.length === 0) return null;
    const text = typeof message === 'string' ? message : message(staged);
    if (text === null) return null;
    const date = at.toISOString();
    await this.git(
      'commit',
      ['commit', '--quiet', '--no-verify', '--cleanup=verbatim', `--message=${text}`],
      {
        GIT_AUTHOR_NAME: AUTHOR.name,
        GIT_AUTHOR_EMAIL: AUTHOR.email,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_NAME: AUTHOR.name,
        GIT_COMMITTER_EMAIL: AUTHOR.email,
        GIT_COMMITTER_DATE: date,
      },
    );
    const [commit] = await this.commits({ options: ['-1'] });
    if (!commit) throw new GitError('failed', 'commit');
    return commit;
  }

  async log(path?: string): Promise<GitCommit[]> {
    if (path !== undefined) dataPathSegments(path);
    await this.need('ready');
    try {
      return await this.commits({ paths: path === undefined ? [] : ['--', path] });
    } catch (error) {
      // An unborn HEAD fails the log: no commits yet.
      const head = await this.runner.run(this.root, ['rev-parse', '--verify', '--quiet', 'HEAD']);
      if (head.code !== 0) return [];
      throw error;
    }
  }

  async readAt(commit: string, path: string): Promise<Uint8Array> {
    dataPathSegments(path);
    await this.need('ready');
    const spec = `${commit}:${path}`;
    if (!isCommitId(commit)) throw new GitError('not-found', spec);
    const result = await this.runner.run(this.root, ['cat-file', 'blob', spec]);
    if (result.code === 0) return new Uint8Array(result.stdout);
    // Ask why only when it failed: a missing object, or a broken repository.
    if ((await this.typeOf(spec)) !== 'blob') throw new GitError('not-found', spec);
    throw new GitError('failed', 'cat-file');
  }

  async filesAt(commit: string): Promise<string[]> {
    await this.need('ready');
    if (!isCommitId(commit) || (await this.typeOf(commit)) !== 'commit') {
      throw new GitError('not-found', commit);
    }
    const out = await this.git('ls-tree', [
      'ls-tree',
      '-r',
      '-z',
      '--full-tree',
      '--end-of-options',
      commit,
    ]);
    // "<mode> <type> <id>\t<path>": plain and executable files only, no symlinks (120000) and
    // no nested repositories (160000, type commit).
    return out
      .split('\0')
      .flatMap((entry) => {
        const match = /^(100644|100755) blob [0-9a-f]+\t(.+)$/s.exec(entry);
        return match?.[2] === undefined ? [] : [match[2]];
      })
      .sort();
  }

  /** `HEAD`'s commits, newest first; `paths` (after `--`) limits them to those files. */
  private async commits({
    options = [],
    paths = [],
  }: {
    options?: string[];
    paths?: string[];
  }): Promise<GitCommit[]> {
    const out = await this.git('log', [
      'log',
      '-z',
      '--format=%H%x1f%aI%x1f%s',
      ...options,
      '--end-of-options',
      'HEAD',
      ...paths,
    ]);
    return out
      .split('\0')
      .filter((record) => record !== '')
      .map((record) => {
        const [id = '', at = '', ...subject] = record.split('\x1f');
        return { id, at: new Date(at), subject: subject.join('\x1f') };
      });
  }

  /** The object type of a revision (`commit`, `blob`, `tree`), or null if there is none. */
  private async typeOf(spec: string): Promise<string | null> {
    const result = await this.runner.run(this.root, ['cat-file', '-t', '--end-of-options', spec]);
    return result.code === 0 ? result.stdout.toString('utf8').trim() : null;
  }

  private async git(name: string, args: string[], env?: Record<string, string>): Promise<string> {
    let result: Result;
    try {
      result = await this.runner.run(this.root, args, env);
    } catch (cause) {
      throw new GitError('failed', name, { cause });
    }
    if (result.code !== 0) throw new GitError('failed', name);
    return result.stdout.toString('utf8');
  }

  private async need(wanted: 'ready' | 'no-repository'): Promise<void> {
    assertGitState(await this.state(), wanted);
  }

  /** `.git/config` is a plain file holding only what `git init` writes, and nothing is shared. */
  private async hasOwnConfig(): Promise<boolean> {
    const gitDir = join(this.root, GIT_DIR);
    if ((await kindAt(join(gitDir, 'commondir'))) !== null) return false;
    if ((await kindAt(join(gitDir, 'config'))) !== 'file') return false;
    return isOwnGitConfig(await readFile(join(gitDir, 'config'), 'utf8'));
  }
}

async function kindAt(abs: string): Promise<'file' | 'directory' | 'other' | null> {
  try {
    const s = await lstat(abs);
    return s.isFile() ? 'file' : s.isDirectory() ? 'directory' : 'other';
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw error;
  }
}
