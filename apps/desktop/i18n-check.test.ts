// Proves that `pnpm lint`'s i18n check (i18next.config.ts, decision 0024) really fails: on a
// hard-coded UI string and on a key the translation files lack. Runs the real CLI with the real
// config on a throwaway renderer folder.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

const CONFIG = join(import.meta.dirname, 'i18next.config.ts');
// The CLI's own entry run by Node: the .bin shim is a .cmd file on Windows, which needs a shell.
const manifest = createRequire(import.meta.url).resolve('i18next-cli/package.json');
const CLI = join(dirname(manifest), 'dist/esm/cli.js');

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

/** A renderer with one page and both translation files holding `{ page: { title } }`. */
function renderer(page: string): string {
  dir = mkdtempSync(join(tmpdir(), 'career-aid-i18n-'));
  const src = join(dir, 'src/renderer/src');
  mkdirSync(join(src, 'locales'), { recursive: true });
  writeFileSync(join(src, 'page.tsx'), page);
  for (const [language, title] of [
    ['en', 'Title'],
    ['de', 'Titel'],
  ] as const) {
    writeFileSync(
      join(src, `locales/${language}.json`),
      `${JSON.stringify({ page: { title } }, null, 2)}\n`,
    );
  }
  return dir;
}

/** Exit status of one check, as `pnpm lint` runs it. */
function check(cwd: string, args: string[]): number {
  try {
    execFileSync(process.execPath, [CLI, '-c', CONFIG, ...args], { cwd, stdio: 'pipe' });
    return 0;
  } catch (error) {
    return (error as { status: number }).status;
  }
}
const lint = (cwd: string) => check(cwd, ['lint', '--quiet']);
const keys = (cwd: string) => check(cwd, ['extract', '--ci', '--dry-run']);

const page = (body: string) => `import { useTranslation } from 'react-i18next';
export function Page() {
  const { t } = useTranslation();
  return ${body};
}
`;

describe('i18n check', { timeout: 30_000 }, () => {
  it('passes a page whose strings are all known keys (the control)', () => {
    const cwd = renderer(page(`<h1>{t('page.title')}</h1>`));
    expect(lint(cwd)).toBe(0);
    expect(keys(cwd)).toBe(0);
  });

  it('fails on a hard-coded string', () => {
    const cwd = renderer(page(`<h1>{t('page.title')}<p>Your applications</p></h1>`));
    expect(lint(cwd)).not.toBe(0);
  });

  it('fails on a key missing from the translation files', () => {
    const cwd = renderer(page(`<h1>{t('page.title')}{t('page.subtitle')}</h1>`));
    expect(keys(cwd)).not.toBe(0);
  });
});
