// The Typst CLI the app bundles (decision 0006): official release, pinned version, pinned SHA-256.
// Bumping Typst means changing the version and every sum together, by hand; the sums are the
// `digest` GitHub lists for each release asset:
//   gh api repos/typst/typst/releases/tags/v<version> --jq '.assets[] | [.name, .digest] | @tsv'
// Only Linux x64 is pinned until the macOS and Windows builds start in M9 (decision 0012).
import { createHash } from 'node:crypto';

export const TYPST_VERSION = '0.15.1';

const SHA256: Record<string, { target: string; sha256: string }> = {
  'linux-x64': {
    target: 'x86_64-unknown-linux-musl',
    sha256: 'a6d077d0a95eed5a2eba715b2dae06be954f624ccbf85758a03f389ded33118c',
  },
};

export interface TypstAsset {
  url: string;
  sha256: string;
  /** The folder inside the archive that holds `typst`, `LICENSE` and `NOTICE`. */
  archiveDir: string;
}

export function typstAsset(platform: string, arch: string): TypstAsset {
  const pin = SHA256[`${platform}-${arch}`];
  if (!pin) throw new Error(`no pinned Typst release for ${platform}-${arch}`);
  const archiveDir = `typst-${pin.target}`;
  return {
    url: `https://github.com/typst/typst/releases/download/v${TYPST_VERSION}/${archiveDir}.tar.xz`,
    sha256: pin.sha256,
    archiveDir,
  };
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function assertChecksum(bytes: Uint8Array, expected: string): void {
  const actual = sha256Hex(bytes);
  if (actual !== expected) {
    throw new Error(`Typst archive checksum mismatch: expected ${expected}, got ${actual}`);
  }
}

/** Written beside the binary; a matching stamp means the right release is already in place. */
export function stampFor(asset: TypstAsset): string {
  return `typst ${TYPST_VERSION} ${asset.sha256}\n`;
}
