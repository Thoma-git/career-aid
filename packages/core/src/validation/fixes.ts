// Applying the suggested fixes of the reference checks (spec §4 step 5, decisions 0037 and 0042).
// Each fix re-reads what it changes, since the file may have changed since the check, and answers
// `stale` when the issue no longer holds as found. Fixes write through the write lock's folder: a
// restore goes through the backups or the version history, which save the current state first; the
// other fixes are ordinary saves, noted for the next history commit.
import { BackupError, type Backups } from '../backup/backups';
import type { History } from '../history/history';
import { GitError } from '../platform/git';
import type { WriteLock } from '../platform/lock';
import { type Platform, sha256Hex } from '../platform/platform';
import { dataKindOf, matchPath, pathFor, snapshotPath } from '../repository/paths';
import { type FileValue, type Repository, RepositoryError } from '../repository/repository';
import type { CvVariant } from '../schema/cv';
import type { DataFileKindName } from '../schema/files';
import type { MasterProfile } from '../schema/profile';
import { type ReferenceIssue, type RestoreFileFix, profileItems } from './references';

export interface FixDeps {
  /** For a variant's `updatedAt`. */
  platform: Pick<Platform, 'now'>;
  /** Fixes write, so they need the write lock (decision 0030); a read-only folder has none. */
  lock: WriteLock;
  /** On the lock's folder. The watcher's repository (M1.16) keeps the index in step. */
  repository: Repository;
  backups: Backups;
  history: History;
}

/** Names a restore source: a zip in `.backups/` or a version-history commit. */
export type RestoreSourceRef = { kind: 'backup'; name: string } | { kind: 'commit'; id: string };

/** Where a file can be restored from, and when that copy was made. */
export type RestoreSource = RestoreSourceRef & { at: Date };

export type FixResult =
  /**
   * Written: `path` is the file the issue names; `alsoWritten` the files whose reference to an
   * old id was changed with it (`set-id` on a job).
   */
  | { outcome: 'applied'; path: string; alsoWritten: string[] }
  /** The issue no longer holds as it was found: nothing was written; check again. */
  | { outcome: 'stale' }
  /** A restore found no backup or commit holding the file (with the recorded hash). */
  | { outcome: 'no-source' }
  /** A folder or link is where the restore would write `path`; it stays for the person to move. */
  | { outcome: 'blocked'; path: string };

export type RestoreIssue = Extract<ReferenceIssue, { fix: RestoreFileFix }>;

/** A reference issue whose fix is a restore. */
export const isRestoreIssue = (issue: { kind: string }): issue is RestoreIssue =>
  issue.kind === 'missing-job' ||
  issue.kind === 'snapshot-file-missing' ||
  issue.kind === 'snapshot-file-changed';

const STALE = { outcome: 'stale' } as const;

/**
 * The backups and commits that hold the file a restore fix names, newest first. For a snapshot
 * file only those whose copy has the recorded hash: anything else isn't what was sent (spec §9).
 * Commits count only while the version history is on. Writes nothing.
 */
export async function restoreSources(
  deps: Pick<FixDeps, 'backups' | 'history'>,
  issue: RestoreIssue,
): Promise<RestoreSource[]> {
  return holding(deps, issue.fix.path, expectedHash(issue));
}

/** Which copies a restore may use, by their SHA-256; null takes any. */
type Accept = ((sha256: string) => boolean) | null;

/**
 * The backups and commits that hold `path`, newest first, for a file that isn't a reference
 * issue's: one the quarantine took, or one left in place broken (Repair Center, decision 0043).
 * A copy with the same bytes as the file now at `path` isn't one: it would restore the same
 * broken file. Writes nothing.
 */
export async function pathRestoreSources(
  deps: Pick<FixDeps, 'backups' | 'history' | 'lock'>,
  path: string,
): Promise<RestoreSource[]> {
  return holding(deps, path, await notCurrent(deps.lock, path));
}

/** Accepts any copy but one with the bytes of the plain file now at `path`. */
async function notCurrent(lock: WriteLock, path: string): Promise<Accept> {
  if ((await lock.folder.kindOf(path)) !== 'file') return null;
  const current = await lock.folder.sha256(path);
  return (sha256) => sha256 !== current;
}

async function holding(
  deps: Pick<FixDeps, 'backups' | 'history'>,
  path: string,
  accept: Accept,
): Promise<RestoreSource[]> {
  const pool = await candidates(deps, path);
  // Each check reads one entry of one zip or commit; they run side by side.
  const held = await Promise.all(pool.map((source) => holds(deps, source, path, accept)));
  return pool.filter((_, i) => held[i]);
}

/** A snapshot file's copy must have the recorded hash (spec §9); a job file any. */
const expectedHash = (issue: RestoreIssue): Accept =>
  issue.kind === 'missing-job' ? null : (sha256) => sha256 === issue.sha256;

/** Every backup, and every commit that changed `path` while history is on, newest first; unread. */
async function candidates(
  { backups, history }: Pick<FixDeps, 'backups' | 'history'>,
  path: string,
): Promise<RestoreSource[]> {
  const sources: RestoreSource[] = (await backups.list()).map(({ name, at }) => ({
    kind: 'backup',
    name,
    at,
  }));
  if ((await history.status()).state === 'on') {
    for (const { id, at } of await history.fileHistory(path))
      sources.push({ kind: 'commit', id, at });
  }
  return sources.sort((a, b) => b.at.getTime() - a.at.getTime());
}

const sameSource = (a: RestoreSourceRef, b: RestoreSourceRef): boolean =>
  a.kind === 'backup'
    ? b.kind === 'backup' && a.name === b.name
    : b.kind === 'commit' && a.id === b.id;

/** Whether `source` holds the file, in a copy `accept` takes. */
async function holds(
  { backups, history }: Pick<FixDeps, 'backups' | 'history'>,
  source: RestoreSourceRef,
  path: string,
  accept: Accept,
): Promise<boolean> {
  let bytes: Uint8Array | null;
  try {
    bytes =
      source.kind === 'backup'
        ? await backups.readFile(source.name, path)
        : await history.readAt(source.id, path);
  } catch (error) {
    // A zip a restore would refuse, a commit that deleted the file, or history that can't run
    // now: no source, not a failure.
    if (error instanceof BackupError || error instanceof GitError) return false;
    throw error;
  }
  if (bytes === null) return false;
  return accept === null || accept(await sha256Hex(bytes));
}

/**
 * Apply the issue's suggested fix (decision 0037). A restore uses `source`, or else the newest
 * one {@link restoreSources} finds. Nothing is written when the answer is `stale` or `no-source`.
 */
export async function applyFix(
  deps: FixDeps,
  issue: ReferenceIssue,
  { source }: { source?: RestoreSourceRef } = {},
): Promise<FixResult> {
  switch (issue.kind) {
    case 'missing-job':
    case 'snapshot-file-missing':
    case 'snapshot-file-changed':
      return restore(deps, issue, source);
    case 'missing-profile-item':
      return removeReference(deps, issue);
    case 'id-mismatch':
      return setId(deps, issue);
  }
}

/** A read that fails because the file is gone or broken means the issue changed: null. */
async function readOrNull<K extends DataFileKindName>(
  repository: Repository,
  kind: K,
  path: string,
): Promise<FileValue<K> | null> {
  const key = matchPath(kind, path);
  if (!key) return null;
  try {
    return await repository.read(kind, key);
  } catch (error) {
    if (error instanceof RepositoryError) return null;
    throw error;
  }
}

/** Whether the restore is still needed: the reference is as found, and the file still wrong. */
async function restoreNeed(
  repository: Repository,
  issue: RestoreIssue,
): Promise<'needed' | 'stale' | 'blocked'> {
  const { folder } = repository;
  const { path } = issue.fix;
  if (issue.kind === 'missing-job') {
    const application = await readOrNull(repository, 'application', issue.path);
    if (application?.jobId !== issue.jobId) return 'stale';
  } else {
    const appKey = matchPath('application', issue.application);
    const application = await readOrNull(repository, 'application', issue.application);
    if (!appKey || !application) return 'stale';
    const recorded = application.submissions
      .find((submission) => submission.id === issue.submissionId)
      ?.files.find(
        (file) => snapshotPath(appKey['app-id'], issue.submissionId, file.path) === path,
      );
    if (recorded?.sha256 !== issue.sha256) return 'stale';
  }
  const kind = await folder.kindOf(path);
  if (kind === null) return 'needed';
  if (kind !== 'file') return 'blocked';
  // A job file that is back is the job; a snapshot file must have the recorded hash.
  if (issue.kind === 'missing-job') return 'stale';
  return (await folder.sha256(path)) === issue.sha256 ? 'stale' : 'needed';
}

async function restore(
  deps: FixDeps,
  issue: RestoreIssue,
  given: RestoreSourceRef | undefined,
): Promise<FixResult> {
  const { path } = issue.fix;
  const source = await pickSource(deps, path, expectedHash(issue), given);
  // Checked after the sources, which may take a while to read, so it is as fresh as it can be.
  const need = await restoreNeed(deps.repository, issue);
  if (need === 'stale') return STALE;
  if (need === 'blocked') return { outcome: 'blocked', path };
  return restoreFrom(deps, path, source);
}

/**
 * A given source if it still is one (a commit only while history is on), else the newest that
 * holds the file. Reading stops at the first that does.
 */
async function pickSource(
  deps: Pick<FixDeps, 'backups' | 'history'>,
  path: string,
  accept: Accept,
  given: RestoreSourceRef | undefined,
): Promise<RestoreSourceRef | undefined> {
  const pool = await candidates(deps, path);
  for (const candidate of given ? pool.filter((c) => sameSource(c, given)) : pool) {
    if (await holds(deps, candidate, path, accept)) return candidate;
  }
  return undefined;
}

async function restoreFrom(
  deps: Pick<FixDeps, 'backups' | 'history'>,
  path: string,
  source: RestoreSourceRef | undefined,
): Promise<FixResult> {
  if (source === undefined) return { outcome: 'no-source' };
  if (source.kind === 'backup') await deps.backups.restoreFile(source.name, path);
  else await deps.history.restoreFile(source.id, path);
  return { outcome: 'applied', path, alsoWritten: [] };
}

/**
 * Restore `path` from `source`, or else the newest backup or commit holding a copy other than the
 * file there now (Repair Center, decision 0043). `quarantined`: the quarantine took the file, so
 * a file at `path` now was written since, and the answer is `stale` rather than overwriting it.
 * Otherwise the broken file is still in place; the backups and the history save it first. A
 * folder or link at `path` gives `blocked`.
 */
export async function restorePath(
  deps: Pick<FixDeps, 'backups' | 'history' | 'lock'>,
  path: string,
  { quarantined, source: given }: { quarantined: boolean; source?: RestoreSourceRef },
): Promise<FixResult> {
  const source = await pickSource(deps, path, await notCurrent(deps.lock, path), given);
  // Checked after the sources, which may take a while to read, so it is as fresh as it can be.
  const kind = await deps.lock.folder.kindOf(path);
  if (kind !== null && kind !== 'file') return { outcome: 'blocked', path };
  if (kind === 'file' && quarantined) return STALE;
  return restoreFrom(deps, path, source);
}

type MissingProfileItem = Extract<ReferenceIssue, { kind: 'missing-profile-item' }>;

/** The variant without the reference, or null if the reference isn't there or resolves now. */
function withoutReference(
  variant: CvVariant,
  profile: MasterProfile,
  { ref }: MissingProfileItem,
): CvVariant | null {
  switch (ref.field) {
    case 'headlineId':
    case 'summaryId': {
      const list = ref.field === 'headlineId' ? profile.headlines : profile.summaries;
      if (variant[ref.field] !== ref.id || list.some((entry) => entry.id === ref.id)) return null;
      return omit(variant, ref.field);
    }
    case 'item':
    case 'bullet':
    case 'override-bullet': {
      const items = profileItems(profile);
      const section = variant.sections[ref.section];
      const entry = section?.items[ref.item];
      if (!section || entry?.itemId !== ref.itemId) return null;
      let replacement: VariantItem | null = null;
      if (ref.field === 'item') {
        if (items.has(ref.itemId)) return null;
      } else {
        const bullets = items.get(ref.itemId);
        // A missing item is its own issue; a bullet that resolves now needs nothing.
        if (bullets === undefined || bullets?.has(ref.bulletId)) return null;
        replacement = removeBullet(entry, ref.field, ref.bulletId);
        if (!replacement) return null;
      }
      const sectionItems = section.items.flatMap((e, i) =>
        i !== ref.item ? [e] : replacement ? [replacement] : [],
      );
      const sections = variant.sections.map((s, i) =>
        i === ref.section ? { ...s, items: sectionItems } : s,
      );
      return { ...variant, sections };
    }
  }
}

type VariantItem = CvVariant['sections'][number]['items'][number];

/** The item without the bullet, or null if it doesn't name it there. */
function removeBullet(
  entry: VariantItem,
  field: 'bullet' | 'override-bullet',
  bulletId: string,
): VariantItem | null {
  if (field === 'bullet') {
    if (!entry.bulletIds?.includes(bulletId)) return null;
    // An empty list stays: leaving it out would mean all of the item's bullets.
    return { ...entry, bulletIds: entry.bulletIds.filter((b) => b !== bulletId) };
  }
  const bullets = entry.override?.bullets;
  if (!entry.override || !bullets?.some((b) => b.bulletId === bulletId)) return null;
  const left = bullets.filter((b) => b.bulletId !== bulletId);
  const override =
    left.length > 0 ? { ...entry.override, bullets: left } : omit(entry.override, 'bullets');
  return Object.keys(override).length > 0 ? { ...entry, override } : omit(entry, 'override');
}

/** A copy of `value` without `key`. */
function omit<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  return Object.fromEntries(Object.entries(value).filter(([k]) => k !== key)) as Omit<T, K>;
}

async function removeReference(
  { platform, repository, history }: FixDeps,
  issue: MissingProfileItem,
): Promise<FixResult> {
  const key = matchPath('cv-variant', issue.path);
  const variant = key && (await readOrNull(repository, 'cv-variant', issue.path));
  const profile = await readOrNull(repository, 'profile', pathFor('profile', {}));
  const next = variant && profile && withoutReference(variant, profile, issue);
  if (!key || !next) return STALE;
  // A user-approved edit to an approved variant keeps the approval but flags it (spec §10).
  const review = next.review.approvedAt
    ? { ...next.review, changedSinceApproval: true }
    : next.review;
  await repository.write('cv-variant', key, {
    ...next,
    review,
    updatedAt: platform.now().toISOString(),
  });
  history.noteSave({ path: issue.path, action: 'updated', title: next.name });
  return { outcome: 'applied', path: issue.path, alsoWritten: [] };
}

type IdMismatch = Extract<ReferenceIssue, { kind: 'id-mismatch' }>;

async function setId(deps: FixDeps, issue: IdMismatch): Promise<FixResult> {
  const { repository, history } = deps;
  const kind = dataKindOf(issue.path);
  const key = kind && matchPath(kind, issue.path);
  if (!kind || !key) return STALE;
  const value = (await readOrNull(repository, kind, issue.path)) as { id?: unknown } | null;
  if (value?.id !== issue.id) return STALE;
  // First the references, so a write that fails leaves them pointing at the folder, which the
  // index already uses, and the id-mismatch to be fixed again.
  const alsoWritten = kind === 'job' ? await moveJobReferences(deps, issue) : [];
  await repository.write(kind, key, { ...value, id: issue.fix.id } as never);
  history.noteSave({ path: issue.path, action: 'updated' });
  return { outcome: 'applied', path: issue.path, alsoWritten };
}

/**
 * Point the applications that name a job by the id in its file to its folder's id instead. The
 * reference checks accept such an application (decision 0037), so changing the job's id alone
 * would leave it without a job. Not while a job folder of the old id exists: they name that one.
 */
async function moveJobReferences(
  { repository, history }: FixDeps,
  { id: oldId, fix }: IdMismatch,
): Promise<string[]> {
  const old = matchPath('job', `jobs/${oldId}/job.yaml`);
  if (!old || (await repository.folder.kindOf(pathFor('job', old))) !== null) return [];
  const keys = await repository.list('application');
  const applications = await Promise.all(
    keys.map((key) => readOrNull(repository, 'application', pathFor('application', key))),
  );
  const written: string[] = [];
  for (const [i, appKey] of keys.entries()) {
    const application = applications[i];
    if (application?.jobId !== oldId) continue;
    const path = pathFor('application', appKey);
    await repository.write('application', appKey, { ...application, jobId: fix.id });
    history.noteSave({ path, action: 'updated' });
    written.push(path);
  }
  return written;
}
