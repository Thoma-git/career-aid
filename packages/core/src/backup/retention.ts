// Which zip backups to keep (spec §4 "Backups", decision 0032). Daily zips: the newest of each of
// the last `days` days that have one, then the newest of each of the `weeks` ISO weeks before
// those. Zips made before a migration or a restore are kept apart: the newest `beforeOps`.
import { type BackupInfo, newestFirst, utcDay } from './names';

export interface RetentionPolicy {
  days: number;
  weeks: number;
  beforeOps: number;
}

/** Spec §4: 14 days and 4 weeks; decision 0032: 5 pre-migration and pre-restore zips. */
export const DEFAULT_RETENTION: RetentionPolicy = { days: 14, weeks: 4, beforeOps: 5 };

/** The names of the backups to keep. Every limit must be at least 1, so the newest stays. */
export function backupsToKeep(
  backups: readonly BackupInfo[],
  policy: RetentionPolicy,
): Set<string> {
  for (const [key, value] of Object.entries(policy)) {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new RangeError(`Retention ${key} must be a whole number of at least 1`);
    }
  }
  const sorted = [...backups].sort(newestFirst);
  const daily = sorted.filter((b) => b.reason === 'daily');
  const keep = new Set<string>();

  const days = newestPer(daily, utcDay);
  const keptDays = days.slice(0, policy.days);
  for (const b of keptDays) keep.add(b.name);
  const oldestKept = keptDays.at(-1);
  if (oldestKept) {
    // Only days before the kept ones: an earlier zip of a kept day is not a weekly one.
    const before = utcDay(oldestKept.at);
    const older = daily.filter((b) => utcDay(b.at) < before);
    for (const b of newestPer(older, isoWeek).slice(0, policy.weeks)) keep.add(b.name);
  }

  for (const b of sorted.filter((b) => b.reason !== 'daily').slice(0, policy.beforeOps)) {
    keep.add(b.name);
  }
  return keep;
}

/** The first (newest) backup of each group, newest group first; `sorted` is newest first. */
function newestPer(sorted: readonly BackupInfo[], group: (at: Date) => string): BackupInfo[] {
  const seen = new Set<string>();
  return sorted.filter((b) => {
    const key = group(b.at);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The ISO 8601 week of a UTC date, `yyyy-Www` (weeks start on Monday; week 1 holds 4 January). */
export function isoWeek(at: Date): string {
  const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  // The Thursday of this week decides the year.
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const year = d.getUTCFullYear();
  // Week 1 is the one whose Thursday falls on 1–7 January.
  const week = Math.floor((d.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 / 7) + 1;
  return `${String(year)}-W${String(week).padStart(2, '0')}`;
}
