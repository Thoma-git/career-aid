// Puts the pinned Typst CLI into apps/desktop/resources/typst/ (gitignored, never committed;
// spec §3, decision 0006). Run before packaging, by `pnpm package` and in CI:
//   node scripts/fetch-typst/cli.ts [--optional]
// --optional (unpacked builds via `pnpm package`): on a platform without a pinned release, warn and
// build without Typst instead of failing. Release builds (`pnpm dist`) never pass it.
// Downloads the official release archive, checks its SHA-256 before extracting anything, and keeps
// the binary with its LICENSE and NOTICE. Does nothing when the stamp shows the pinned release and
// all three files are there.
// Exit codes: 0 in place, 1 failed (unpinned platform, download error or timeout, checksum mismatch).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { assertChecksum, stampFor, typstAsset } from './pin.ts';

const TARGET = join(import.meta.dirname, '../../apps/desktop/resources/typst');
const STAMP = join(TARGET, '.stamp');
const KEEP = ['typst', 'LICENSE', 'NOTICE'];
/** The whole download, body included: a stalled connection fails the build instead of hanging it. */
const DOWNLOAD_TIMEOUT_MS = 120_000;

async function main(): Promise<void> {
  let asset;
  try {
    asset = typstAsset(process.platform, process.arch);
  } catch (error) {
    if (!process.argv.includes('--optional')) throw error;
    console.warn(`fetch-typst: ${(error as Error).message}; building without Typst.`);
    return;
  }
  const stamp = stampFor(asset);
  const inPlace =
    existsSync(STAMP) &&
    readFileSync(STAMP, 'utf8') === stamp &&
    KEEP.every((name) => existsSync(join(TARGET, name)));
  if (inPlace) {
    console.log(`Typst already in place: ${stamp.trim()}`);
    return;
  }

  const archive = await download(asset.url);
  assertChecksum(archive, asset.sha256);

  rmSync(TARGET, { recursive: true, force: true });
  mkdirSync(TARGET, { recursive: true });
  // Only the checked bytes reach tar, and only the three files leave the archive (modes kept).
  execFileSync(
    'tar',
    [
      '-xJ',
      '-C',
      TARGET,
      '--strip-components=1',
      ...KEEP.map((name) => `${asset.archiveDir}/${name}`),
    ],
    { input: archive, stdio: ['pipe', 'inherit', 'inherit'] },
  );
  writeFileSync(STAMP, stamp);
  console.log(`Typst in place: ${stamp.trim()}`);
}

async function download(url: string): Promise<Uint8Array> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (!response.ok)
      throw new Error(`download failed: HTTP ${String(response.status)} for ${url}`);
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'TimeoutError')) throw error;
    const seconds = String(DOWNLOAD_TIMEOUT_MS / 1000);
    throw new Error(`download timed out after ${seconds} s for ${url}`, { cause: error });
  }
}

main().catch((error: unknown) => {
  console.error(`fetch-typst: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
