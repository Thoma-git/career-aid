import { FuseState, FuseV1Options } from '@electron/fuses';
import { describe, expect, it } from 'vitest';

import { E2E_FUSES, RELEASE_FUSES } from '../src/main/fuses';
import { fuseMismatches, fuseOption } from './check-fuses';

/** The fuse wire a correctly fused binary reports for `fuses`. */
function wireFor(fuses: Record<string, boolean>): Partial<Record<FuseV1Options, FuseState>> {
  const wire: Partial<Record<FuseV1Options, FuseState>> = {};
  for (const [name, on] of Object.entries(fuses)) {
    wire[fuseOption(name)] = on ? FuseState.ENABLE : FuseState.DISABLE;
  }
  return wire;
}

describe('fuseMismatches', () => {
  it('accepts a binary fused exactly as configured', () => {
    expect(fuseMismatches(RELEASE_FUSES, wireFor(RELEASE_FUSES))).toEqual([]);
  });

  it('names every fuse that differs, such as the E2E inspect fuse in a release', () => {
    expect(fuseMismatches(RELEASE_FUSES, wireFor(E2E_FUSES))).toEqual([
      'enableNodeCliInspectArguments: expected disabled, found enabled',
    ]);
  });

  it('reports a configured fuse the binary lacks', () => {
    const withoutRunAsNode = Object.entries(RELEASE_FUSES).filter(([name]) => name !== 'runAsNode');
    const wire = wireFor(Object.fromEntries(withoutRunAsNode));
    expect(fuseMismatches(RELEASE_FUSES, wire)).toEqual([
      'runAsNode: expected disabled, found missing',
    ]);
  });
});
