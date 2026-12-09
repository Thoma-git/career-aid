// Claude Code PreToolUse hook for Bash (decision 0017). Coding agents get the
// same privacy guard as the git hooks, and can't commit around it:
//   - a command that skips git hooks is blocked;
//   - before `git commit`, the guard runs on what the commit would contain.
// Exit 2 blocks the tool call and shows stderr to the agent.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Verdict {
  block?: string;
  mode?: '--staged' | '--worktree';
}

const BYPASS =
  'Skipping git hooks is not allowed here: the privacy guard and commitlint run in them (decision 0017). Fix what they report instead.';

export function inspectCommand(command: string): Verdict {
  // Heredoc bodies and quoted text (file contents, commit messages) can't carry flags.
  const bare = command
    .replace(/<<-?\s*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g, '<<HEREDOC')
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/gs, '""');

  let verdict: Verdict = {};
  for (const segment of bare.split(/&&|\|\||[;|\n]/)) {
    if (!/\bgit\b/.test(segment)) continue;
    if (/--no-verify\b|\bLEFTHOOK=0\b|core\.hooksPath/.test(segment)) return { block: BYPASS };
    const args = /\bgit\s+commit\b(.*)/s.exec(segment)?.[1]?.trim().split(/\s+/) ?? null;
    if (args === null) continue;
    const short = args.filter((a) => /^-[a-zA-Z]+$/.test(a)).join('');
    if (short.includes('n')) return { block: BYPASS };
    const all = short.includes('a') || args.includes('--all');
    verdict = { mode: all || verdict.mode === '--worktree' ? '--worktree' : '--staged' };
  }
  return verdict;
}

function main(): number {
  const input = JSON.parse(readFileSync(0, 'utf8')) as {
    cwd?: string;
    tool_input?: { command?: unknown };
  };
  const command = input.tool_input?.command;
  if (typeof command !== 'string') return 0;

  const verdict = inspectCommand(command);
  if (verdict.block) {
    console.error(verdict.block);
    return 2;
  }
  if (!verdict.mode) return 0;

  const result = spawnSync(process.execPath, [join(import.meta.dirname, 'cli.ts'), verdict.mode], {
    cwd: input.cwd ?? process.cwd(),
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  return result.status === 0 ? 0 : 2;
}

if (import.meta.main) process.exitCode = main();
