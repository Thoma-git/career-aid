// The git port of a data folder (spec §4 "Backups", decision 0033): the few fixed operations
// version history needs. NodePlatform runs the system `git` with fixed argument lists;
// InMemoryPlatform keeps commits in memory. Both follow the same contract
// (`describeGitRepoContract`).

/** The oldest git that works: `--end-of-options` arrived in 2.24. */
const MIN_GIT_VERSION = [2, 24] as const;

/** Where git keeps its repository inside the data folder. */
export const GIT_DIR = '.git';

/** Why history can't run in this folder. */
export type GitUnavailableReason =
  /** No `git` on the PATH. */
  | 'not-installed'
  /** A git older than {@link MIN_GIT_VERSION}. */
  | 'too-old'
  /**
   * `.git` isn't a plain folder this app could have made: a file or symlink in its place, a
   * shared repository (`commondir`), or a config with settings the app doesn't write. Such
   * settings can make git run programs (`core.fsmonitor`, filter drivers), so git isn't run.
   */
  | 'foreign-repository';

export type GitState =
  | { state: 'ready'; version: string }
  | { state: 'no-repository'; version: string }
  | { state: 'unavailable'; reason: GitUnavailableReason; version?: string };

export interface GitCommit {
  /** The full commit id, lowercase hex. */
  id: string;
  /** The author date. */
  at: Date;
  /** The first line of the message. */
  subject: string;
}

/**
 * The git repository of one data folder, `.git/` at its root. Writes (`init`, `commitAll`) pass
 * the lock's write check like every other write. Every call except `state` needs a state of
 * `ready` (`init`: `no-repository`), or fails with a {@link GitError}.
 */
export interface GitRepo {
  /** Whether git can run here, checked again on each call (the folder may change underneath). */
  state(): Promise<GitState>;
  /** Create the repository, with no remote and no commits. */
  init(): Promise<void>;
  /**
   * Stage every change and commit it; null if nothing changed. A message function gets the
   * staged paths, sorted, so the message names exactly what the commit holds; null from it
   * commits nothing.
   */
  commitAll(message: CommitMessage, at: Date): Promise<GitCommit | null>;
  /** Commits, newest first; with a path, only those that changed it. */
  log(path?: string): Promise<GitCommit[]>;
  /** A file's bytes as a commit holds it. */
  readAt(commit: string, path: string): Promise<Uint8Array>;
  /**
   * Every regular file a commit holds, sorted. Symlinks and nested repositories, which git
   * records as links rather than files, are left out: a restore can't write them back.
   */
  filesAt(commit: string): Promise<string[]>;
}

export type CommitMessage = string | ((staged: string[]) => string | null);

/** A GitRepo that forwards every method to `repo`, except those in `overrides`. */
export function wrapRepo(repo: GitRepo, overrides: Partial<GitRepo> = {}): GitRepo {
  return {
    state: () => repo.state(),
    init: () => repo.init(),
    commitAll: (message, at) => repo.commitAll(message, at),
    log: (path) => repo.log(path),
    readAt: (commit, path) => repo.readAt(commit, path),
    filesAt: (commit) => repo.filesAt(commit),
    ...overrides,
  };
}

/** Fail unless git is in the `wanted` state: unavailable, or the wrong repository state. */
export function assertGitState(state: GitState, wanted: 'ready' | 'no-repository'): void {
  if (state.state === 'unavailable') {
    throw new GitError('unavailable', state.reason, { reason: state.reason });
  }
  if (state.state !== wanted) throw new GitError('repository-state', state.state);
}

export type GitErrorCode =
  /** git can't run here; `reason` says why. */
  | 'unavailable'
  /** `init` found a repository, or another call found none. */
  | 'repository-state'
  /** No such commit, or the commit doesn't hold that file. */
  | 'not-found'
  /** git ran and failed. */
  | 'failed';

/** A failed git operation. Messages hold no file content and no git output. */
export class GitError extends Error {
  override readonly name = 'GitError';

  constructor(
    readonly code: GitErrorCode,
    readonly detail: string,
    options?: { cause?: unknown; reason?: GitUnavailableReason },
  ) {
    super(`${code}: ${detail}`, options);
    this.reason = options?.reason;
  }

  readonly reason: GitUnavailableReason | undefined;
}

/** A full commit id: 40 hex digits (SHA-1) or 64 (SHA-256). */
export const isCommitId = (id: string): boolean => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(id);

/** The version in `git --version` output ("git version 2.43.0" …), or null. */
export function parseGitVersion(output: string): [number, number, number] | null {
  const match = /^git version (\d+)\.(\d+)(?:\.(\d+))?/.exec(output.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

export function isSupportedGit([major, minor]: readonly number[]): boolean {
  const [minMajor, minMinor] = MIN_GIT_VERSION;
  return (major ?? 0) > minMajor || ((major ?? 0) === minMajor && (minor ?? 0) >= minMinor);
}

/**
 * Settings `git init` writes on some OS, with the values it may write. Anything else in
 * `.git/config` makes the repository foreign (decision 0033).
 */
const ALLOWED_CONFIG: Record<string, RegExp> = {
  'core.repositoryformatversion': /^[01]$/,
  'core.filemode': /^(?:true|false)$/,
  'core.bare': /^false$/,
  'core.logallrefupdates': /^(?:true|false)$/,
  'core.ignorecase': /^(?:true|false)$/,
  'core.precomposeunicode': /^(?:true|false)$/,
  'core.symlinks': /^(?:true|false)$/,
  'extensions.objectformat': /^(?:sha1|sha256)$/,
  'extensions.refstorage': /^(?:files|reftable)$/,
};

/**
 * Whether the text of `.git/config` holds only what `git init` writes. Read strictly, without
 * running git: `[section]` headers, `key = value` lines with plain words for values, bare keys
 * (true), blank lines and comments. Anything else (subsections such as `[remote "x"]`, includes,
 * quotes, continued lines) makes the repository foreign.
 */
export function isOwnGitConfig(text: string): boolean {
  let section: string | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#') || line.startsWith(';')) continue;
    const header = /^\[([A-Za-z0-9-]+)\]$/.exec(line);
    if (header) {
      section = (header[1] ?? '').toLowerCase();
      continue;
    }
    const entry = /^([A-Za-z][A-Za-z0-9-]*)(?:\s*=\s*([A-Za-z0-9]+))?$/.exec(line);
    if (!entry || section === null) return false;
    const key = `${section}.${(entry[1] ?? '').toLowerCase()}`;
    const value = (entry[2] ?? 'true').toLowerCase();
    if (!(ALLOWED_CONFIG[key]?.test(value) ?? false)) return false;
  }
  return true;
}
