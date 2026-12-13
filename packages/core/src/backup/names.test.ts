import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { BACKUP_REASONS, backupName, newestFirst, parseBackupName } from './names';

describe('backup names', () => {
  it('names a backup by its UTC time and reason', () => {
    const at = new Date('2026-03-04T05:06:07.890+01:00');
    expect(backupName(at, 'daily')).toBe('2026-03-04T040607Z-daily.zip');
    expect(backupName(at, 'before-restore', 2)).toBe('2026-03-04T040607Z-before-restore-2.zip');
  });

  it('reads back every name it writes', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('1980-01-01'), max: new Date('9999-12-31'), noInvalidDate: true }),
        fc.constantFrom(...BACKUP_REASONS),
        fc.integer({ min: 1, max: 999 }),
        (date, reason, n) => {
          const at = new Date(Math.floor(date.getTime() / 1000) * 1000);
          const name = backupName(at, reason, n);
          expect(parseBackupName(name)).toEqual({ name, at, reason, n });
        },
      ),
    );
  });

  it.each([
    'notes.md',
    '2026-03-04T040607Z-manual.zip',
    '2026-03-04T040607Z-daily.ZIP',
    '2026-02-30T000000Z-daily.zip',
    '2026-03-04T250000Z-daily.zip',
    '2026-03-04T040607Z-daily-1.zip',
    '2026-03-04T040607Z-daily-01.zip',
    '2026-03-04T040607-daily.zip',
  ])('ignores %j', (name) => {
    expect(parseBackupName(name)).toBeNull();
  });

  it('sorts newest first, a later counter first', () => {
    const names = [
      '2026-03-04T040607Z-daily.zip',
      '2026-03-05T000000Z-daily.zip',
      '2026-03-04T040607Z-daily-2.zip',
    ];
    const sorted = names.flatMap((n) => parseBackupName(n) ?? []).sort(newestFirst);
    expect(sorted.map((b) => b.name)).toEqual([
      '2026-03-05T000000Z-daily.zip',
      '2026-03-04T040607Z-daily-2.zip',
      '2026-03-04T040607Z-daily.zip',
    ]);
  });
});
