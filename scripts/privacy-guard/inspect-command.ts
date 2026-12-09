// Decides what the Claude Code hook does with one Bash command (decision 0017):
// block it because it skips git hooks, run the guard before a commit, or let it through.

export interface Verdict {
  block?: string;
  mode?: '--staged' | '--worktree';
}

const BYPASS =
  'Skipping git hooks is not allowed here: the privacy guard and commitlint run in them (decision 0017). Fix what they report instead.';

/** Turns lefthook off in any segment: LEFTHOOK=0/false, LEFTHOOK_EXCLUDE=… */
const LEFTHOOK_OFF = /\bLEFTHOOK=(?:0|false)\b|\bLEFTHOOK_EXCLUDE=/;
/** In a git command: --no-verify (git accepts the unambiguous prefixes) or a hooksPath override. */
const GIT_BYPASS =
  /--no-veri(?:fy?)?\b|-c\s*core\.hooksPath=|\bconfig\s+(?!.*--get)(?:--\S+\s+)*core\.hooksPath\s+\S/;
/** `git`, then global options (-C dir, -c k=v, --flag[=v]), then `commit` and its arguments. */
const GIT_COMMIT = /\bgit\b(?:\s+(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?))*\s+commit\b(.*)/s;

export function inspectCommand(command: string): Verdict {
  const bare = command
    // Heredoc bodies are file contents, not commands (the body may be empty).
    .replace(
      /<<-?\s*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n(?:[\s\S]*?\n)??[ \t]*\2[ \t]*(?=\n|$)/g,
      '<<HEREDOC',
    )
    // Quoted text is a message or a path, unless the whole word is a flag the shell will unquote.
    .replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'/gs, (_m, dq?: string, sq?: string) => {
      const word = dq ?? sq ?? '';
      return /^(?:-\S*|LEFTHOOK\S*|core\.hooksPath\S*)$/.test(word) ? word : '""';
    });

  let verdict: Verdict = {};
  for (const segment of bare.split(/&&|\|\||[;|\n]/)) {
    if (LEFTHOOK_OFF.test(segment)) return { block: BYPASS };
    if (!/\bgit\b/.test(segment)) continue;
    if (GIT_BYPASS.test(segment)) return { block: BYPASS };
    const args = GIT_COMMIT.exec(segment)?.[1]?.trim().split(/\s+/);
    if (args === undefined) continue;
    const short = args.filter((a) => /^-[a-zA-Z]+$/.test(a)).join('');
    if (short.includes('n')) return { block: BYPASS };
    const all = short.includes('a') || args.includes('--all');
    verdict = { mode: all || verdict.mode === '--worktree' ? '--worktree' : '--staged' };
  }
  return verdict;
}
