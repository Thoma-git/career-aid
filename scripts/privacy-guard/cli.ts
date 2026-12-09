// Privacy guard CLI (spec §16, decision 0017). Run by Node directly:
//   node scripts/privacy-guard/cli.ts --staged    lefthook pre-commit: the staged versions
//   node scripts/privacy-guard/cli.ts --worktree  Claude Code hook before `git commit -a`
//   node scripts/privacy-guard/cli.ts --all       every tracked file (CI)
// Exit codes: 0 clean, 1 blocked, 2 usage error.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { checkFile, type Finding } from './rules.ts';

type Mode = '--staged' | '--worktree' | '--all';
const MODES: readonly string[] = ['--staged', '--worktree', '--all'];

// Git prints paths from the repository root, so every call and file read starts there.
const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel']).toString('utf8').trim();
const git = (...args: string[]): Buffer =>
  execFileSync('git', args, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
const paths = (...args: string[]): string[] =>
  git(...args, '-z')
    .toString('utf8')
    .split('\0')
    .filter(Boolean);

/** `read` gives null for a path with nothing to check (deleted, or a submodule folder). */
type Entry = readonly [path: string, read: () => Buffer | null];

function filesFor(mode: Mode): Entry[] {
  const staged = paths('diff', '--cached', '--name-only', '--diff-filter=d');
  const fromIndex = (path: string): Entry => [path, () => git('show', `:${path}`)];
  const fromDisk = (path: string): Entry => [path, () => readIfFile(join(ROOT, path))];
  if (mode === '--staged') return staged.map(fromIndex);
  if (mode === '--all') return paths('ls-files').map(fromDisk);
  const modified = paths('diff', '--name-only', '--diff-filter=d').filter(
    (p) => !staged.includes(p),
  );
  return [...staged.map(fromIndex), ...modified.map(fromDisk)];
}

function readIfFile(path: string): Buffer | null {
  try {
    return readFileSync(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'EISDIR') return null;
    throw error;
  }
}

/** gitleaks adds its full rule set where it is installed; CI always runs it (M0.6). */
function gitleaksStaged(): 'clean' | 'leaks' | 'missing' {
  const result = spawnSync(
    'gitleaks',
    ['git', '--pre-commit', '--staged', '--redact', '--no-banner', '--log-level=warn'],
    { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] },
  );
  if (result.error) return 'missing';
  return result.status === 0 ? 'clean' : 'leaks';
}

function main(argv: string[]): number {
  const [mode, ...rest] = argv;
  if (mode === undefined || !MODES.includes(mode) || rest.length > 0) {
    console.error(`usage: privacy-guard ${MODES.join(' | ')}`);
    return 2;
  }

  const findings: Finding[] = [];
  for (const [path, read] of filesFor(mode as Mode)) {
    const content = read();
    if (content === null) continue;
    const text = content.includes(0) ? '' : content.toString('utf8');
    findings.push(...checkFile(path, text));
  }

  const leaks = mode === '--staged' ? gitleaksStaged() : 'missing';
  if (mode === '--staged' && leaks === 'missing') {
    console.error(
      'privacy-guard: gitleaks not installed; built-in key patterns only (CI runs gitleaks).',
    );
  }

  if (findings.length === 0 && leaks !== 'leaks') return 0;
  console.error(
    `privacy-guard: blocked (${String(findings.length)} finding(s)${leaks === 'leaks' ? ' + gitleaks' : ''}):`,
  );
  for (const f of findings)
    console.error(`  ${f.path}${f.line ? `:${String(f.line)}` : ''}  ${f.message}`);
  console.error(
    'Fix the content: Jane Doe data only, example.com addresses, +44 7700 900xxx numbers, keys in the OS keychain (decision 0017).',
  );
  return 1;
}

process.exitCode = main(process.argv.slice(2));
