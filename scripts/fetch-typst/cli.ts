// Puts the pinned Typst CLI into apps/desktop/resources/typst/ (gitignored, never committed;
// spec §3, decision 0006). Run before packaging, by `pnpm package` and in CI:
//   node scripts/fetch-typst/cli.ts [--optional]
// --optional (unpacked builds via `pnpm package`): on a platform without a pinned release, warn and
// build without Typst instead of failing. Release builds (`pnpm dist`) never pass it.
// Downloads the official release archive, checks its SHA-256 before extracting anything, and keeps
// the binary with its LICENSE and NOTICE. Does nothing when the stamp shows the pinned release and
// all three files are there.
// Exit codes: 0 in place, 1 failed (unpinned platform, download error, checksum mismatch).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assertChecksum, stampFor, typstAsset } from './pin.ts';

const TARGET = join(import.meta.dirname, '../../apps/desktop/resources/typst');
const STAMP = join(TARGET, '.stamp');
const KEEP = ['typst', 'LICENSE', 'NOTICE'];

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

  const response = await fetch(asset.url);
  if (!response.ok)
    throw new Error(`download failed: HTTP ${String(response.status)} for ${asset.url}`);
  const archive = new Uint8Array(await response.arrayBuffer());
  assertChecksum(archive, asset.sha256);

  const work = mkdtempSync(join(tmpdir(), 'typst-'));
  try {
    const file = join(work, 'typst.tar.xz');
    writeFileSync(file, archive);
    execFileSync('tar', ['-xJf', file, '-C', work], { stdio: 'inherit' });
    rmSync(TARGET, { recursive: true, force: true });
    mkdirSync(TARGET, { recursive: true });
    for (const name of KEEP) {
      writeFileSync(join(TARGET, name), readFileSync(join(work, asset.archiveDir, name)), {
        mode: name === 'typst' ? 0o755 : 0o644,
      });
    }
    writeFileSync(STAMP, stamp);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  console.log(`Typst in place: ${stamp.trim()}`);
}

main().catch((error: unknown) => {
  console.error(`fetch-typst: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
