// Licence check (decision 0007, 0020). Run by CI and by hand:
//   node scripts/licence-check/cli.ts
// Reads `pnpm -r licenses list --json` for the whole workspace. Every app dependency is a
// devDependency (electron-vite bundles them), so pnpm can't tell shipped packages from build tools:
// every installed package is checked, and build-only tools outside the allowlist are listed below,
// as are bundled fonts, which decision 0007 allows under OFL-1.1.
// Exit codes: 0 clean, 1 a licence problem.
import { execFileSync } from 'node:child_process';

import { checkLicences, type Exception, type Report } from './policy.ts';

const BUILD_TOOL = 'build or dev tool only, never in the app bundle';

/** Reviewed one by one; a new entry is added in the PR that brings the package (decision 0020). */
const EXCEPTIONS: Exception[] = [
  // BlueOak-1.0.0 is a permissive licence; these come with typescript-eslint, knip, electron-builder
  // and i18next-cli (glob, lru-cache, path-scurry; M0.9, none in the renderer bundle).
  ...[
    '@isaacs/nonrecursive-glob-match',
    'chownr',
    'glob',
    'graceful-fs',
    'isexe',
    'lru-cache',
    'minimatch',
    'minipass',
    'path-scurry',
    'sax',
    'tar',
    'yallist',
  ].map((name) => ({ name, licence: 'BlueOak-1.0.0', reason: BUILD_TOOL })),
  { name: 'argparse', licence: 'Python-2.0', reason: `${BUILD_TOOL} (js-yaml CLI)` },
  {
    // js-yaml 5 is a runtime dependency of core (decision 0026); only its bin/ imports argparse.
    name: 'argparse',
    licence: 'PSF-2.0',
    reason: "js-yaml's CLI only; the library entry never imports it, so it stays out of the bundle",
  },
  { name: 'caniuse-lite', licence: 'CC-BY-4.0', reason: `${BUILD_TOOL} (browser data for Vite)` },
  {
    name: 'language-subtag-registry',
    licence: 'CC0-1.0',
    reason: `${BUILD_TOOL} (eslint-plugin-jsx-a11y-x)`,
  },
  // Unlicense is a public-domain dedication. TanStack Router uses isbot only for server rendering;
  // the renderer bundle doesn't contain it (checked in M0.8b, decision 0023).
  {
    name: 'isbot',
    licence: 'Unlicense',
    reason: 'dependency of @tanstack/react-router, tree-shaken out of the app bundle',
  },
  { name: 'truncate-utf8-bytes', licence: 'WTFPL', reason: `${BUILD_TOOL} (electron-builder)` },
  // Ships: decision 0007 allows OFL-1.1 for bundled fonts; listed in THIRD_PARTY_NOTICES.md.
  {
    name: '@fontsource-variable/inter',
    licence: 'OFL-1.1',
    reason: 'bundled font (decision 0007)',
  },
];

const json = execFileSync('pnpm', ['-r', 'licenses', 'list', '--json'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  shell: process.platform === 'win32',
});
const report = JSON.parse(json) as Report;
const problems = checkLicences(report, EXCEPTIONS);
const count = Object.values(report).reduce((sum, packages) => sum + packages.length, 0);

if (problems.length > 0) {
  console.error(
    `licence check: ${String(problems.length)} problem(s) in ${String(count)} packages`,
  );
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(
  `licence check: ${String(count)} packages OK (${String(EXCEPTIONS.length)} reviewed exceptions)`,
);
