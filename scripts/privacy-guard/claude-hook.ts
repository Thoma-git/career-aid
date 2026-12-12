// Claude Code PreToolUse hook for Bash (decision 0017). Coding agents get the
// same privacy guard as the git hooks, and can't commit around it.
// Exit 2 blocks the tool call and shows stderr to the agent. Any other non-zero exit lets the
// call run, so every failure here exits 2 (fail closed).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { inspectCommand } from './inspect-command.ts';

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

try {
  process.exitCode = main();
} catch (error) {
  console.error(
    `privacy-guard hook failed, so the command is blocked: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 2;
}
