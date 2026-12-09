import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const CLI = join(import.meta.dirname, 'cli.ts');
// A plain PATH keeps the test independent of a locally installed gitleaks.
const PATH = [dirname(process.execPath), '/usr/bin', '/bin'].join(':');
const fakeKey = ['sk', 'ant', 'api03'].join('-') + '-' + 'A1b2C3d4E5'.repeat(4);

let repo: string;

const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, env: { PATH } });
const write = (path: string, content: string | Buffer) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), content);
};
const guard = (...args: string[]) =>
  spawnSync(process.execPath, [CLI, ...args], { cwd: repo, env: { PATH }, encoding: 'utf8' });

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'privacy-guard-'));
  git('init', '-q');
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe('privacy-guard --staged', () => {
  it('blocks a PDF outside examples/ and a fake API key (spec §17 M0)', () => {
    write('docs/my-cv.pdf', Buffer.from('%PDF-1.7\n\0binary'));
    write('packages/ai/src/config.ts', `export const key = '${fakeKey}';\n`);
    git('add', '.');

    const result = guard('--staged');

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('docs/my-cv.pdf');
    expect(result.stderr).toContain('packages/ai/src/config.ts:1');
    expect(result.stderr).not.toContain(fakeKey);
  });

  it('passes clean staged files, and checks the staged version, not the working copy', () => {
    write('examples/jane-doe/cv.pdf', Buffer.from('%PDF-1.7\n\0'));
    write('notes.md', 'Contact jane.doe@example.com\n');
    git('add', '.');
    write('notes.md', `unstaged ${fakeKey}\n`);

    expect(guard('--staged').status).toBe(0);
  });

  it('ignores deleted files', () => {
    write('docs/old.pdf', Buffer.from('%PDF'));
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x', '--no-verify');
    git('rm', '-q', 'docs/old.pdf');

    expect(guard('--staged').status).toBe(0);
  });
});

describe('privacy-guard --worktree', () => {
  it('also checks modified tracked files, as `git commit -a` would stage them', () => {
    write('notes.md', 'fine\n');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x', '--no-verify');
    write('notes.md', `now ${fakeKey}\n`);

    expect(guard('--staged').status).toBe(0);
    expect(guard('--worktree').status).toBe(1);
  });
});

describe('privacy-guard --all', () => {
  it('checks every tracked file', () => {
    write('a/career-aid.json', '{}');
    git('add', '.');

    const result = guard('--all');

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('a/career-aid.json');
  });
});

describe('repository paths', () => {
  it('reads files from the repository root when run from a subfolder', () => {
    write('notes.md', 'fine\n');
    write('sub/x.md', 'fine\n');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x', '--no-verify');
    write('notes.md', `now ${fakeKey}\n`);

    const result = spawnSync(process.execPath, [CLI, '--worktree'], {
      cwd: join(repo, 'sub'),
      env: { PATH },
      encoding: 'utf8',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('notes.md:1');
  });

  it('skips tracked files that are gone from the working tree', () => {
    write('gone.md', 'x\n');
    git('add', '.');
    rmSync(join(repo, 'gone.md'));

    expect(guard('--all').status).toBe(0);
  });
});

describe('usage', () => {
  it('rejects a missing or unknown mode', () => {
    expect(guard().status).toBe(2);
    expect(guard('--everything').status).toBe(2);
  });
});
