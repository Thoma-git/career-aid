// Checks a packaged binary's fuses against the configuration in src/main/fuses.ts (spec §3, MUST),
// so the release gate and the config can't drift apart. Used by the release workflow, and by CI
// on the E2E build of every push:
//   node scripts/check-fuses.ts <path to the career-aid binary> [release|e2e]
// Exit codes: 0 fused as configured, 1 a fuse differs or is missing.
import { FuseState, FuseV1Options, getCurrentFuseWire } from '@electron/fuses';

import { E2E_FUSES, RELEASE_FUSES } from '../src/main/fuses.ts';

const STATE: Partial<Record<FuseState, string>> = {
  [FuseState.ENABLE]: 'enabled',
  [FuseState.DISABLE]: 'disabled',
};

/** The wire index of a config key: `runAsNode` → `FuseV1Options.RunAsNode`. */
export function fuseOption(name: string): FuseV1Options {
  return FuseV1Options[
    (name.charAt(0).toUpperCase() + name.slice(1)) as keyof typeof FuseV1Options
  ];
}

/** One line per configured fuse the wire doesn't match; empty when all match. */
export function fuseMismatches(
  expected: Record<string, boolean>,
  wire: Partial<Record<FuseV1Options, FuseState>>,
): string[] {
  return Object.entries(expected).flatMap(([name, on]) => {
    const state = wire[fuseOption(name)];
    const found = state === undefined ? 'missing' : (STATE[state] ?? `state ${String(state)}`);
    const want = on ? 'enabled' : 'disabled';
    return found === want ? [] : [`${name}: expected ${want}, found ${found}`];
  });
}

if (import.meta.main) {
  const [binary, build = 'release'] = process.argv.slice(2);
  if (!binary || (build !== 'release' && build !== 'e2e')) {
    console.error('usage: check-fuses.ts <binary> [release|e2e]');
    process.exit(1);
  }
  const mismatches = fuseMismatches(
    build === 'e2e' ? E2E_FUSES : RELEASE_FUSES,
    await getCurrentFuseWire(binary),
  );
  for (const line of mismatches) console.error(`check-fuses: ${line}`);
  if (mismatches.length > 0) process.exit(1);
  console.log(`check-fuses: ${binary} is fused as the ${build} configuration says`);
}
