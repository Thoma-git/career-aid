import { describe, expect, it } from 'vitest';

import { assertChecksum, sha256Hex, stampFor, TYPST_VERSION, typstAsset } from './pin.ts';

describe('typstAsset', () => {
  it('pins the official Linux x64 release with its SHA-256', () => {
    const asset = typstAsset('linux', 'x64');
    expect(asset.url).toBe(
      `https://github.com/typst/typst/releases/download/v${TYPST_VERSION}/typst-x86_64-unknown-linux-musl.tar.xz`,
    );
    expect(asset.archiveDir).toBe('typst-x86_64-unknown-linux-musl');
    expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses a platform without a pinned sum instead of downloading something unchecked', () => {
    expect(() => typstAsset('win32', 'x64')).toThrow(/no pinned Typst release for win32-x64/);
    expect(() => typstAsset('linux', 'arm64')).toThrow(/linux-arm64/);
  });
});

describe('assertChecksum', () => {
  const bytes = new TextEncoder().encode('typst');

  it('accepts bytes whose SHA-256 matches', () => {
    expect(() => {
      assertChecksum(bytes, sha256Hex(bytes));
    }).not.toThrow();
  });

  it('rejects bytes whose SHA-256 differs, naming both sums', () => {
    const wrong = '0'.repeat(64);
    expect(() => {
      assertChecksum(bytes, wrong);
    }).toThrow(new RegExp(`expected ${wrong}, got ${sha256Hex(bytes)}`));
  });
});

describe('stampFor', () => {
  it('changes when the version or the sum changes, so a re-pin downloads again', () => {
    const asset = typstAsset('linux', 'x64');
    expect(stampFor(asset)).toContain(TYPST_VERSION);
    expect(stampFor({ ...asset, sha256: '1'.repeat(64) })).not.toBe(stampFor(asset));
  });
});
