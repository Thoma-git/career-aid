// Decides what the Claude Code hook does with one Bash command (decision 0017):
// block it because it skips git hooks, run the guard before a commit, or let it through.
// It catches accidents and the usual wrappers (`bash -c`, `eval`, a script piped or fed to a shell,
// git aliases, GIT_CONFIG_*),
// not deliberate obfuscation: CI runs the guard and gitleaks over every file again.

export interface Verdict {
  block?: string;
  mode?: '--staged' | '--worktree';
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
const GIT_COMMIT = /\bgit\b(?:\s+(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?))*\s+commit\b(.*)/s;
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
  for (const inner of nested) {
    const result = inspectCommand(inner);
    if (result.block) return result;
    modes.add(result.mode);
  }
  for (const segment of bare.split(/&&|\|\||[;|\n]/)) {
    if (LEFTHOOK_OFF.test(segment) || GIT_CONFIG_ENV.test(segment)) return { block: BYPASS };
    if (!/\bgit\b/.test(segment)) continue;
    if (GIT_BYPASS.test(segment) || GIT_ALIAS.test(segment)) return { block: BYPASS };
    const args = GIT_COMMIT.exec(segment)?.[1]?.trim().split(/\s+/);
    if (args === undefined) continue;
    const short = args.filter((a) => /^-[a-zA-Z]+$/.test(a)).join('');
    if (short.includes('n')) return { block: BYPASS };
    const all = short.includes('a') || args.includes('--all');
    modes.add(all ? '--worktree' : '--staged');
  }
  if (modes.has('--worktree')) return { mode: '--worktree' };
  return modes.has('--staged') ? { mode: '--staged' } : {};
}
