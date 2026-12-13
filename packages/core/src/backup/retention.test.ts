import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { BACKUP_REASONS, type BackupInfo, type BackupReason, backupName } from './names';
import { DEFAULT_RETENTION, backupsToKeep, isoWeek } from './retention';

const DAY = 86_400_000;
const START = Date.UTC(2026, 0, 1, 12);

function info(at: Date, reason: BackupReason = 'daily', n = 1): BackupInfo {
  return { name: backupName(at, reason, n), at, reason, n };
}

/** One daily backup per day for `count` days, ending on START + (count - 1) days. */
const dailies = (count: number) =>
  Array.from({ length: count }, (_, i) => info(new Date(START + i * DAY)));

describe('isoWeek', () => {
  it.each([
    ['2026-01-01', '2026-W01'], // a Thursday
    ['2025-12-29', '2026-W01'], // the Monday of that week
    ['2027-01-03', '2026-W53'], // a Sunday; 2026 has 53 weeks
    ['2027-01-04', '2027-W01'],
    ['2021-01-03', '2020-W53'],
    ['2024-12-30', '2025-W01'],
    ['2026-12-13', '2026-W50'],
  ])('%s is in %s', (day, week) => {
    expect(isoWeek(new Date(`${day}T23:59:59Z`))).toBe(week);
  });
});

describe('backupsToKeep', () => {
  it('keeps every backup while there are fewer days than the limit', () => {
    const all = dailies(10);
    expect(backupsToKeep(all, DEFAULT_RETENTION)).toEqual(new Set(all.map((b) => b.name)));
  });

  it('keeps the last 14 days, then one per week for the 4 weeks before', () => {
    // 2026-01-01 … 2026-03-01: the last 14 days are 16 Feb – 1 Mar.
    const all = dailies(60);
    const kept = [...backupsToKeep(all, DEFAULT_RETENTION)].sort();
    expect(kept.slice(4)).toEqual(all.slice(46).map((b) => b.name));
    // 16 Feb is a Monday, so the weeks before end on Sundays 15, 8, 1 Feb and 25 Jan.
    expect(kept.slice(0, 4)).toEqual([
      '2026-01-25T120000Z-daily.zip',
      '2026-02-01T120000Z-daily.zip',
      '2026-02-08T120000Z-daily.zip',
      '2026-02-15T120000Z-daily.zip',
    ]);
  });

  it('keeps only the newest backup of a day', () => {
    const morning = info(new Date(START));
    const evening = info(new Date(START + DAY / 4));
    expect(backupsToKeep([morning, evening], DEFAULT_RETENTION)).toEqual(new Set([evening.name]));
  });

  it('counts days that have a backup, not calendar days', () => {
    const all = [0, 30, 60, 90].map((d) => info(new Date(START + d * DAY)));
    const kept = backupsToKeep(all, { ...DEFAULT_RETENTION, days: 2, weeks: 1 });
    expect([...kept].sort()).toEqual(all.slice(1).map((b) => b.name));
  });

  it('keeps the newest pre-migration and pre-restore zips apart from the dailies', () => {
    const ops = Array.from({ length: 7 }, (_, i) =>
      info(new Date(START + i * 1000), i % 2 ? 'before-migration' : 'before-restore'),
    );
    const daily = info(new Date(START + DAY));
    const kept = backupsToKeep([...ops, daily], DEFAULT_RETENTION);
    expect([...kept].sort()).toEqual([...ops.slice(2).map((b) => b.name), daily.name].sort());
  });

  it('refuses a limit below 1', () => {
    expect(() => backupsToKeep([], { ...DEFAULT_RETENTION, days: 0 })).toThrow(RangeError);
    expect(() => backupsToKeep([], { ...DEFAULT_RETENTION, weeks: 1.5 })).toThrow(RangeError);
  });

  const arbBackups = fc.array(
    fc
      .record({
        offset: fc.integer({ min: 0, max: 400 * DAY }),
        reason: fc.constantFrom(...BACKUP_REASONS),
      })
      .map(({ offset, reason }) =>
        info(new Date(START + Math.floor(offset / 1000) * 1000), reason),
      ),
    { maxLength: 80 },
  );
  const arbPolicy = fc.record({
    days: fc.integer({ min: 1, max: 20 }),
    weeks: fc.integer({ min: 1, max: 8 }),
    beforeOps: fc.integer({ min: 1, max: 8 }),
  });

  it('keeps the newest of each kind, stays within its limits, and is stable', () => {
    fc.assert(
      fc.property(arbBackups, arbPolicy, (raw, policy) => {
        const all = [...new Map(raw.map((b) => [b.name, b])).values()];
        const kept = backupsToKeep(all, policy);
        expect(kept.size).toBeLessThanOrEqual(policy.days + policy.weeks + policy.beforeOps);
        for (const daily of [true, false]) {
          const kind = all.filter((b) => (b.reason === 'daily') === daily);
          const newest = kind.sort((a, b) => b.at.getTime() - a.at.getTime())[0];
          if (newest) expect(kept.has(newest.name)).toBe(true);
        }
        // Pruning twice removes nothing more.
        const again = backupsToKeep(
          all.filter((b) => kept.has(b.name)),
          policy,
        );
        expect(again).toEqual(kept);
      }),
    );
  });
});
