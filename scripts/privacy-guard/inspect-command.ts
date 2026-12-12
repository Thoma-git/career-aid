// Decides what the Claude Code hook does with one Bash command (decision 0017):
// block it because it skips git hooks, run the guard before a commit, or let it through.
// A commit in another repository (`git -C dir commit`, `cd dir && git commit`) is checked there.
// It catches accidents and the usual wrappers (`bash -c`, `eval`, a script piped or fed to a shell,
// git aliases, GIT_CONFIG_*),
// not deliberate obfuscation: CI runs the guard and gitleaks over every file again.

export interface Verdict {
  block?: string;
  mode?: '--staged' | '--worktree';
  /**
   * Where the guard runs, relative to the command's starting folder ('.' for it), when a commit
   * targets another folder. Absent when every commit runs where the command starts.
   */
  dirs?: string[];
}

const BYPASS =
  'Skipping git hooks is not allowed here: the privacy guard and commitlint run in them (decision 0017). Fix what they report instead.';

/** Turns lefthook off in any segment: LEFTHOOK=0/false, LEFTHOOK_EXCLUDE=… */
const LEFTHOOK_OFF = /\bLEFTHOOK=(?:0|false)\b|\bLEFTHOOK_EXCLUDE=/;
/** Git config from the environment or another config file, which can point core.hooksPath anywhere. */
const GIT_CONFIG_ENV = /\bGIT_CONFIG(?:_COUNT|_PARAMETERS|_KEY_\d+|_GLOBAL|_SYSTEM)?=/;
/** `git config [set] [--opts] <key> <value>`: setting a key, in the old and the git 2.46 form. */
const setsConfig = (key: string) =>
  new RegExp(String.raw`\bconfig\s+(?!.*--get)(?:(?:set|--\S+)\s+)*${key}\S*\s+\S`);
/** A config key set for one command (`-c`, `--config-env`) or in a config file. */
const overrides = (key: string) =>
  String.raw`(?:-c|--config-env[=\s])\s*${key}|` + setsConfig(key).source;
/** In a git command: --no-verify (git accepts the unambiguous prefixes) or a hooksPath override. */
const GIT_BYPASS = new RegExp(
  String.raw`--no-veri(?:fy?)?\b|` + overrides(String.raw`core\.hooksPath`),
);
/** A git alias, set for one command or in the config: it can hide `commit --no-verify`. */
const GIT_ALIAS = new RegExp(overrides(String.raw`alias\.`));
/** `git`, then global options (-C dir, -c k=v, --flag[=v]), then `commit` and its arguments. */
const GIT_COMMIT = /\bgit\b((?:\s+(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?))*)\s+commit\b(.*)/s;
/** A segment that changes folder (`cd`, `pushd`, `popd`), possibly opening a subshell `( cd …`. */
const CHANGES_DIR = /^\s*(\()?\s*(?:cd|pushd|popd)(?=\s|\)|$)/;
/** The one form the hook follows: `cd dir`, `pushd dir` or bare `cd`, outside a subshell. */
const PLAIN_CHANGE_DIR = /^\s*(?:cd|pushd)(?:\s+(\S+))?\s*$/;
/** A folder the hook can find without a shell: no variables, substitutions or `cd -`. */
const PLAIN_DIR = /^(?!-)[\w./~@+:,-]+$/;
const UNKNOWN_DIR =
  'The privacy guard cannot tell which repository this commit goes to: the folder comes from a variable, a quoted path with spaces, `cd -`, `popd`, a subshell or a script run after a `cd`. Name the folder plainly (`git -C dir commit` or `cd dir && git commit`).';

/** A folder not known without running the shell. */
const UNKNOWN = '?';

/**
 * Where `cd to` leads from `from` (relative to the start, absolute, or UNKNOWN). An absolute or
 * ~ path leads there from anywhere; a folder that isn't plain makes the result unknown.
 */
function joinDir(from: string, to: string): string {
  if (!PLAIN_DIR.test(to)) return UNKNOWN;
  if (/^(?:[/~]|[A-Za-z]:)/.test(to) || from === '.') return to;
  return from === UNKNOWN ? UNKNOWN : `${from}/${to}`;
}
const SHELL = String.raw`\b(?:ba|z|da|k)?sh`;
/** Text before a quoted string that the shell runs as a command: `eval "…"`, `bash -c '…'`. */
const WRAPPER = new RegExp(String.raw`(?:\beval|${SHELL}(?:\s+-\w+)*\s+-\w*c(?:\s+--)?)\s+$`);
/** A shell reading its script from standard input: `bash <<EOF`, `sh -s <<EOF`. */
const SHELL_STDIN = new RegExp(String.raw`${SHELL}(?:\s+-\S+)*\s*$`);
/** Text piped into a shell, which runs it: `echo "…" | bash`. */
const PIPE_TO_SHELL = new RegExp(String.raw`\|\s*${SHELL}\b`);
/** The wrapper or shell before a script is short: only this much text before it is tested. */
const PREFIX = 80;
const before = (text: string, offset: number) => text.slice(Math.max(0, offset - PREFIX), offset);

export function inspectCommand(command: string): Verdict {
  const nested: string[] = [];
  const pipedToShell = PIPE_TO_SHELL.test(command);
  // Heredoc bodies are file contents, not commands (the body may be empty), unless a shell
  // reads them as its script.
  const text = command.replace(
    /<<-?\s*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n((?:[\s\S]*?\n)??)[ \t]*\2[ \t]*(?=\n|$)/g,
    (_m, _q, _tag, body: string, offset: number) => {
      if (SHELL_STDIN.test(before(command, offset))) nested.push(body);
      return '<<HEREDOC';
    },
  );

  const bare = text
    // A quoted script is checked on its own. Other quoted text is a message or a path, unless it
    // is one word, which the shell unquotes (`"git"`, `'-n'`, `'core.hooksPath=…'`).
    .replace(
      /"((?:[^"\\]|\\.)*)"|'([^']*)'/gs,
      (_m, dq: string | undefined, sq: string | undefined, offset: number) => {
        const word = dq === undefined ? (sq ?? '') : dq.replace(/\\(.)/g, '$1');
        if (pipedToShell || WRAPPER.test(before(text, offset))) {
          nested.push(word);
          return '""';
        }
        return /^\S+$/.test(word) ? word : '""';
      },
    )
    // `g\it` is `git` to the shell.
    .replace(/\\(?=\w)/g, '');

  // The commits found here and in nested scripts: the working copy is checked if any uses -a.
  const modes = new Set<Verdict['mode']>();
  const dirs = new Set<string>();
  let nestedCommits = false;
  for (const inner of nested) {
    const result = inspectCommand(inner);
    if (result.block) return result;
    modes.add(result.mode);
    if (result.mode) {
      nestedCommits = true;
      for (const dir of result.dirs ?? ['.']) dirs.add(dir);
    }
  }
  // The folder each segment runs in, as the shell would have it after earlier `cd`s. Anything
  // the hook can't follow (a subshell's scope, popd, `cd` with more than one plain word) makes it
  // unknown, which blocks a commit after it.
  let cwd = '.';
  for (const segment of bare.split(/&&|\|\||[;|\n]/)) {
    if (LEFTHOOK_OFF.test(segment) || GIT_CONFIG_ENV.test(segment)) return { block: BYPASS };
    const isGit = /\bgit\b/.test(segment);
    if (isGit && (GIT_BYPASS.test(segment) || GIT_ALIAS.test(segment))) return { block: BYPASS };
    if (CHANGES_DIR.test(segment)) {
      const plain = PLAIN_CHANGE_DIR.exec(segment);
      cwd = plain ? joinDir(cwd, plain[1] ?? '~') : UNKNOWN;
      if (plain) continue;
    }
    if (!isGit) continue;
    const match = GIT_COMMIT.exec(segment);
    if (!match) continue;
    const args = (match[2] ?? '').trim().split(/\s+/);
    const short = args.filter((a) => /^-[a-zA-Z]+$/.test(a)).join('');
    if (short.includes('n')) return { block: BYPASS };
    const all = short.includes('a') || args.includes('--all');
    modes.add(all ? '--worktree' : '--staged');
    // `git -C a -C b` means a/b.
    let dir = cwd;
    for (const [, target = ''] of (match[1] ?? '').matchAll(/-C\s+(\S+)/g)) {
      dir = joinDir(dir, target);
    }
    if (dir === UNKNOWN) return { block: UNKNOWN_DIR };
    dirs.add(dir);
  }
  // A nested script's folders count from the start, so a `cd` before it hides where it commits.
  if (nestedCommits && cwd !== '.') return { block: UNKNOWN_DIR };
  const mode = modes.has('--worktree')
    ? '--worktree'
    : modes.has('--staged')
      ? '--staged'
      : undefined;
  if (!mode) return {};
  return [...dirs].every((dir) => dir === '.') ? { mode } : { mode, dirs: [...dirs] };
}
