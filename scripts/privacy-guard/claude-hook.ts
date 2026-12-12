// Claude Code PreToolUse hook for Bash (decision 0017). Coding agents get the
// same privacy guard as the git hooks, and can't commit around it.
// Exit 2 blocks the tool call and shows stderr to the agent. Any other non-zero exit lets the
// call run, so every failure here exits 2 (fail closed).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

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
  const { mode } = verdict;
  if (!mode) return 0;

  // The guard runs in each repository a commit targets. A folder that doesn't exist or isn't a
  // repository fails the guard, so the call is blocked; the commit would fail there anyway.
  const start = input.cwd ?? process.cwd();
  const dirs = new Set(
    (verdict.dirs ?? ['.']).map((dir) => resolve(start, dir.replace(/^~(?=\/|$)/, homedir()))),
  );
  for (const cwd of dirs) {
    const result = spawnSync(process.execPath, [join(import.meta.dirname, 'cli.ts'), mode], {
      cwd,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    if (result.status !== 0) return 2;
  }
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(
    `privacy-guard hook failed, so the command is blocked: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 2;
}
