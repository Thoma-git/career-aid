// Zip backup names (decision 0032): `<yyyy-mm-dd>T<hhmmss>Z-<reason>[-<n>].zip` in `.backups/`,
// in UTC. The name is the backup's only metadata, so it sorts by time and says why it was made.

export const BACKUP_REASONS = ['daily', 'before-migration', 'before-restore'] as const;
export type BackupReason = (typeof BACKUP_REASONS)[number];

export interface BackupInfo {
  /** The file name inside `.backups/`. */
  name: string;
  /** When it was made, to the second. */
  at: Date;
  reason: BackupReason;
  /** 1, or 2, 3 … for a second backup with the same time and reason. */
  n: number;
}

const NAME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})Z-(daily|before-migration|before-restore)(?:-([2-9]|[1-9]\d+))?\.zip$/;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** `yyyy-mm-ddThhmmssZ` in UTC, milliseconds dropped: safe in a file name on every OS. */
export function utcStamp(at: Date): string {
  const day = `${pad(at.getUTCFullYear(), 4)}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
  const time = `${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}${pad(at.getUTCSeconds())}`;
  return `${day}T${time}Z`;
}

/** The name of a backup made at `at` (milliseconds are dropped). */
export function backupName(at: Date, reason: BackupReason, n = 1): string {
  return `${utcStamp(at)}-${reason}${n > 1 ? `-${String(n)}` : ''}.zip`;
}

/** A backup's time and reason from its name, or null for any other file. */
export function parseBackupName(name: string): BackupInfo | null {
  const m = NAME.exec(name);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const reason = m[7] as BackupReason;
  const n = m[8];
  const at = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  // Date.UTC rolls 2026-02-30 over to March: such a name isn't one this app writes.
  const stamp = name.slice(0, 'yyyy-mm-ddThhmmssZ'.length);
  if (!backupName(at, 'daily').startsWith(stamp)) return null;
  return { name, at, reason, n: n === undefined ? 1 : Number(n) };
}

/** Newest first: by time, then by the collision counter. */
export const newestFirst = (a: BackupInfo, b: BackupInfo): number =>
  b.at.getTime() - a.at.getTime() || b.n - a.n;

/** The UTC day, `yyyy-mm-dd`. */
export const utcDay = (at: Date): string => at.toISOString().slice(0, 10);
