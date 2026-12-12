// Decides what the Claude Code hook does with one Bash command (decision 0017):
// block it because it skips git hooks, run the guard before a commit, or let it through.
// It catches accidents and the usual wrappers (`bash -c`, `eval`, git aliases, GIT_CONFIG_*),
// not deliberate obfuscation: CI runs the guard and gitleaks over every file again.

export interface Verdict {
  block?: string;
  mode?: '--staged' | '--worktree';
}

const BYPASS =
  'Skipping git hooks is not allowed here: the privacy guard and commitlint run in them (decision 0017). Fix what they report instead.';

/** Turns lefthook off in any segment: LEFTHOOK=0/false, LEFTHOOK_EXCLUDE=… */
const LEFTHOOK_OFF = /\bLEFTHOOK=(?:0|false)\b|\bLEFTHOOK_EXCLUDE=/;
/** Git config from the environment, which can point core.hooksPath anywhere. */
const GIT_CONFIG_ENV = /\bGIT_CONFIG_(?:COUNT|PARAMETERS|KEY_\d+)=/;
/** In a git command: --no-verify (git accepts the unambiguous prefixes) or a hooksPath override. */
const GIT_BYPASS =
  /--no-veri(?:fy?)?\b|-c\s*core\.hooksPath=|\bconfig\s+(?!.*--get)(?:--\S+\s+)*core\.hooksPath\s+\S/;
/** A git alias, set for one command or in the config: it can hide `commit --no-verify`. */
const GIT_ALIAS = /-c\s*alias\.|\bconfig\s+(?!.*--get)(?:--\S+\s+)*alias\.\S+\s+\S/;
/** `git`, then global options (-C dir, -c k=v, --flag[=v]), then `commit` and its arguments. */
const GIT_COMMIT = /\bgit\b(?:\s+(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?))*\s+commit\b(.*)/s;
/** Text before a quoted string that the shell runs as a command: `eval "…"`, `bash -c '…'`. */
const WRAPPER = /(?:\beval|\b(?:ba|z|da|k)?sh(?:\s+-\w+)*\s+-\w*c)\s+$/;

export function inspectCommand(command: string): Verdict {
  // Heredoc bodies are file contents, not commands (the body may be empty).
  const text = command.replace(
    /<<-?\s*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n(?:[\s\S]*?\n)??[ \t]*\2[ \t]*(?=\n|$)/g,
    '<<HEREDOC',
  );

  const nested: string[] = [];
  const bare = text
    // A quoted script is checked on its own. Other quoted text is a message or a path, unless it
    // is one word, which the shell unquotes (`"git"`, `'-n'`, `'core.hooksPath=…'`).
    .replace(
      /"((?:[^"\\]|\\.)*)"|'([^']*)'/gs,
      (_m, dq: string | undefined, sq: string | undefined, offset: number) => {
        const word = dq === undefined ? (sq ?? '') : dq.replace(/\\(.)/g, '$1');
        if (WRAPPER.test(text.slice(0, offset))) {
          nested.push(word);
          return '""';
        }
        return /^\S+$/.test(word) ? word : '""';
      },
    )
    // `g\it` is `git` to the shell.
    .replace(/\\(?=\w)/g, '');

  let verdict: Verdict = {};
  for (const inner of nested) {
    const result = inspectCommand(inner);
    if (result.block) return result;
    verdict = merge(verdict, result);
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
    verdict = merge(verdict, { mode: all ? '--worktree' : '--staged' });
  }
  return verdict;
}

function merge(a: Verdict, b: Verdict): Verdict {
  if (!a.mode) return b;
  if (!b.mode) return a;
  return { mode: a.mode === '--worktree' || b.mode === '--worktree' ? '--worktree' : '--staged' };
}
