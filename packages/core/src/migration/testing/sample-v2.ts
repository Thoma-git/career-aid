// The sample v1 → v2 migration (spec §17 M1, decision 0034). It lives in tests only: the app's
// format stays at version 1 until a real change needs a migration. In this imagined version 2 a
// job's `location` text becomes `{ place }`, and a usage line's `local` flag becomes `runsOn`.
import type { Migration } from '../migration';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const SAMPLE_V2: Migration = {
  to: 2,
  description: "A job's location becomes { place }; a usage line's local flag becomes runsOn.",
  files: {
    job(value) {
      if (!isRecord(value) || typeof value['location'] !== 'string') return value;
      return { ...value, location: { place: value['location'] } };
    },
    usage(value) {
      if (!isRecord(value) || typeof value['local'] !== 'boolean') return value;
      const { local, ...rest } = value;
      return { ...rest, runsOn: local ? 'local' : 'cloud' };
    },
  },
};
