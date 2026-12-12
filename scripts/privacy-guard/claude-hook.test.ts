import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fakeKey, gitEnv as env } from './test-support.ts';

const HOOK = join(import.meta.dirname, 'claude-hook.ts');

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

  describe('a commit into another repository', () => {
    let other: string;
    beforeEach(() => {
      // Forward slashes: a shell reads a Windows backslash as an escape.
      other = mkdtempSync(join(tmpdir(), 'claude-hook-other-')).replaceAll('\\', '/');
      execFileSync('git', ['init', '-q'], { cwd: other, env });
      writeFileSync(join(other, 'config.ts'), `export const key = '${fakeKey}';\n`);
      execFileSync('git', ['add', 'config.ts'], { cwd: other, env });
    });
    afterEach(() => {
      rmSync(other, { recursive: true, force: true });
    });

    it.each([
      ['git -C', (dir: string) => `git -C ${dir} commit -m "feat: x"`],
      ['cd', (dir: string) => `cd ${dir} && git commit -m "feat: x"`],
    ])('checks the staged files there (%s)', (_name, command) => {
      const result = bash(command(other));
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('config.ts');
    });

    it('lets a clean commit there through', () => {
      execFileSync('git', ['rm', '-q', '--cached', 'config.ts'], { cwd: other, env });
      expect(bash(`git -C ${other} commit -m "feat: x"`).status).toBe(0);
    });

    it('blocks when the folder is not a repository', () => {
      expect(bash(`git -C ${other}/missing commit -m x`).status).toBe(2);
    });
  });

  it('fails closed when it cannot read its input', () => {
    const result = hook('not json');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/privacy-guard hook failed/);
  });
});
