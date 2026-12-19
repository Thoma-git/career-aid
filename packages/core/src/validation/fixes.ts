// Applying the suggested fixes of the reference checks (spec §4 step 5, decisions 0037 and 0042).
// Each fix re-reads what it changes, since the file may have changed since the check, and answers
// `stale` when the issue no longer holds as found. Fixes write through the write lock's folder: a
// restore goes through the backups or the version history, which save the current state first; the
// other fixes are ordinary saves, noted for the next history commit.
import { BackupError, type Backups } from '../backup/backups';
import type { History } from '../history/history';
import { GitError } from '../platform/git';
import type { WriteLock } from '../platform/lock';
import { isNoPlainFile, sha256Hex } from '../platform/platform';
import { dataKindOf, matchPath, snapshotPath } from '../repository/paths';
import { type FileValue, type Repository, RepositoryError } from '../repository/repository';
import type { CvVariant } from '../schema/cv';
import type { DataFileKindName } from '../schema/files';
import type { MasterProfile } from '../schema/profile';
import { type ReferenceIssue, type RestoreFileFix, profileItems } from './references';

export interface FixDeps {
  /** Fixes write, so they need the write lock (decision 0030); a read-only folder has none. */
  lock: WriteLock;
  /** On the lock's folder. The watcher's repository (M1.16) keeps the index in step. */
  repository: Repository;
  backups: Backups;
  history: History;
}

/** Where a file can be restored from: a zip in `.backups/` or a version-history commit. */
export type RestoreSource =
  { kind: 'backup'; name: string; at: Date } | { kind: 'commit'; id: string; at: Date };

export type FixResult =
  /** Written; `path` is the file that changed. */
  | { outcome: 'applied'; path: string }
  /** The issue no longer holds as it was found: nothing was written; check again. */
  | { outcome: 'stale' }
  /** A restore found no backup or commit holding the file (with the recorded hash). */
  | { outcome: 'no-source' };

export type RestoreIssue = Extract<ReferenceIssue, { fix: RestoreFileFix }>;

const STALE = { outcome: 'stale' } as const;

/**
 * The backups and commits that hold the file a restore fix names, newest first. For a snapshot
 * file only those whose copy has the recorded hash: anything else isn't what was sent (spec §9).
 * Commits count only while the version history is on. Writes nothing.
 */
export async function restoreSources(
  { backups, history }: Pick<FixDeps, 'backups' | 'history'>,
  issue: RestoreIssue,
): Promise<RestoreSource[]> {
  const { path } = issue.fix;
  const sources: RestoreSource[] = [];
  for (const backup of await backups.list()) {
    const source = { kind: 'backup', name: backup.name, at: backup.at } as const;
    if (await holds({ backups, history }, source, issue)) sources.push(source);
  }
  if ((await history.status()).state === 'on') {
    for (const commit of await history.fileHistory(path)) {
      const source = { kind: 'commit', id: commit.id, at: commit.at } as const;
      if (await holds({ backups, history }, source, issue)) sources.push(source);
    }
  }
  return sources.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Whether `source` holds the file, with the recorded hash for a snapshot file. */
async function holds(
  { backups, history }: Pick<FixDeps, 'backups' | 'history'>,
  source: RestoreSource,
  issue: RestoreIssue,
): Promise<boolean> {
  const { path } = issue.fix;
  let bytes: Uint8Array | null;
  try {
    bytes =
      source.kind === 'backup'
        ? await backups.readFile(source.name, path)
        : await history.readAt(source.id, path);
  } catch (error) {
    // A zip that can't be read, or a commit that deleted the file: no source, not a failure.
    if (error instanceof BackupError || (error instanceof GitError && error.code === 'not-found')) {
      return false;
    }
    throw error;
  }
  if (bytes === null) return false;
  return issue.kind === 'missing-job' || (await sha256Hex(bytes)) === issue.sha256;
}

/**
 * Apply the issue's suggested fix (decision 0037). A restore uses `source`, or else the newest
 * one {@link restoreSources} finds. Nothing is written when the answer is `stale` or `no-source`.
 */
export async function applyFix(
  deps: FixDeps,
  issue: ReferenceIssue,
  { source }: { source?: RestoreSource } = {},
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
async function stillNeeded(repository: Repository, issue: RestoreIssue): Promise<boolean> {
  const { folder } = repository;
  if (issue.kind === 'missing-job') {
    const application = await readOrNull(repository, 'application', issue.path);
    return application?.jobId === issue.jobId && (await folder.kindOf(issue.fix.path)) === null;
  }
  const appKey = matchPath('application', issue.application);
  const application = await readOrNull(repository, 'application', issue.application);
  const recorded = application?.submissions
    .find((submission) => submission.id === issue.submissionId)
    ?.files.find(
      (file) =>
        appKey && snapshotPath(appKey['app-id'], issue.submissionId, file.path) === issue.path,
    );
  if (recorded?.sha256 !== issue.sha256) return false;
  try {
    return (await folder.sha256(issue.path)) !== issue.sha256;
  } catch (error) {
    if (isNoPlainFile(error)) return true;
    throw error;
  }
}

async function restore(
  deps: FixDeps,
  issue: RestoreIssue,
  given: RestoreSource | undefined,
): Promise<FixResult> {
  if (!(await stillNeeded(deps.repository, issue))) return STALE;
  let source = given;
  if (source === undefined) {
    source = (await restoreSources(deps, issue))[0];
  } else if (!(await holds(deps, source, issue))) {
    source = undefined;
  }
  if (source === undefined) return { outcome: 'no-source' };
  const { path } = issue.fix;
  if (source.kind === 'backup') await deps.backups.restoreFile(source.name, path);
  else await deps.history.restoreFile(source.id, path);
  return { outcome: 'applied', path };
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
      let replacement: typeof entry | null;
      if (ref.field === 'item') {
        if (items.has(ref.itemId)) return null;
        replacement = null;
      } else {
        const bullets = items.get(ref.itemId);
        // A missing item is its own issue; a bullet that resolves now needs nothing.
        if (bullets === undefined || bullets?.has(ref.bulletId)) return null;
        const next = removeBullet(entry, ref.field, ref.bulletId);
        if (!next) return null;
        replacement = next;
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
  { repository, history }: FixDeps,
  issue: MissingProfileItem,
): Promise<FixResult> {
  const variant = await readOrNull(repository, 'cv-variant', issue.path);
  const profile = await readOrNull(repository, 'profile', 'profile/profile.yaml');
  const next = variant && profile && withoutReference(variant, profile, issue);
  if (!next) return STALE;
  const key = matchPath('cv-variant', issue.path);
  if (!key) return STALE;
  await repository.write('cv-variant', key, next);
  history.noteSave({ path: issue.path, action: 'updated', title: next.name });
  return { outcome: 'applied', path: issue.path };
}

type IdMismatch = Extract<ReferenceIssue, { kind: 'id-mismatch' }>;

async function setId({ repository, history }: FixDeps, issue: IdMismatch): Promise<FixResult> {
  const kind = dataKindOf(issue.path);
  const key = kind && matchPath(kind, issue.path);
  if (!kind || !key) return STALE;
  const value = (await readOrNull(repository, kind, issue.path)) as { id?: unknown } | null;
  if (value?.id !== issue.id) return STALE;
  await repository.write(kind, key, { ...value, id: issue.fix.id } as never);
  history.noteSave({ path: issue.path, action: 'updated' });
  return { outcome: 'applied', path: issue.path };
}
