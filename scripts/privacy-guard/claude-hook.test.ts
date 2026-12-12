import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const HOOK = join(import.meta.dirname, 'claude-hook.ts');
// Without GIT_* variables, so a git hook's index can't leak into the temporary repository.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')),
);
const fakeKey = ['sk', 'ant', 'api03'].join('-') + '-' + 'A1b2C3d4E5'.repeat(4);

let repo: string;
const hook = (stdin: string) =>
  spawnSync(process.execPath, [HOOK], { cwd: repo, env, input: stdin, encoding: 'utf8' });
const bash = (command: string) => hook(JSON.stringify({ cwd: repo, tool_input: { command } }));

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'claude-hook-'));
  execFileSync('git', ['init', '-q'], { cwd: repo, env });
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe('claude-hook (exit 2 blocks the Bash call)', () => {
  it('lets a command that does not commit through', () => {
    expect(bash('ls -la').status).toBe(0);
  });

  it('blocks a command that skips the git hooks', () => {
    const result = bash('bash -c "git commit --no-verify -m x"');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/hooks/);
  });

  it('blocks a commit whose staged files hold a key', () => {
    writeFileSync(join(repo, 'config.ts'), `export const key = '${fakeKey}';\n`);
    execFileSync('git', ['add', 'config.ts'], { cwd: repo, env });
    const result = bash('git commit -m "feat: x"');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('config.ts');
  });

  it('fails closed when it cannot read its input', () => {
    const result = hook('not json');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/privacy-guard hook failed/);
  });
});
