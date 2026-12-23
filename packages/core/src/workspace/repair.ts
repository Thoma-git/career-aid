// The Repair Center's issues (spec §4 "Validation on open", decision 0043): what an open found,
// with an id and the actions each allows, and putting a quarantined file back once it passes.
// The session (session.ts) keeps the issues and runs the actions.
import type { History } from '../history/history';
import type { Migration } from '../migration/migration';
import { migrateText } from '../migration/migrate';
import type { WriteLock } from '../platform/lock';
import { type DataFolder, mkdirParent } from '../platform/platform';
import { dataKindOf } from '../repository/paths';
import { RepositoryError, decode, readText } from '../repository/repository';
import type { ConflictCopy } from '../validation/conflict-copies';
import type { FileIssue } from '../validation/open-folder';
import { type Failure, describeFailure, readQuarantineReason } from '../validation/quarantine';
import type { ReferenceIssue } from '../validation/references';
import { READ_ONLY_ACTIONS, type RepairAction, type RepairIssue, type RevealHow } from './state';

/** Anything an open found. */
export type Found = FileIssue | ReferenceIssue | ConflictCopy;

/** What an open found, by kind; the session keeps one per open folder. */
export interface Findings {
  files: FileIssue[];
  references: ReferenceIssue[];
  conflicts: ConflictCopy[];
}

/**
 * The issue's id: its kind, its file and what tells it apart from others in that file. The same
 * issue found again gets the same id, so the renderer's ids stay valid across checks.
 */
export function issueId(issue: Found): string {
  switch (issue.kind) {
    case 'invalid-file':
      return `invalid-file:${issue.quarantinedTo ?? issue.path}`;
    case 'missing-job':
      return `missing-job:${issue.path}:${issue.jobId}`;
    case 'missing-profile-item':
      return `missing-profile-item:${issue.path}:${JSON.stringify(issue.ref)}`;
    case 'snapshot-file-missing':
    case 'snapshot-file-changed':
    case 'id-mismatch':
    case 'conflict-copy':
      return `${issue.kind}:${issue.path}`;
  }
}

const readOnlyAction = new Set<RepairAction>(READ_ONLY_ACTIONS);

/** A reference issue (decision 0037): one with a suggested fix. */
export const isReferenceIssue = (issue: Found): issue is ReferenceIssue =>
  issue.kind !== 'invalid-file' && issue.kind !== 'conflict-copy';

/** What the Repair Center may do with the issue (decision 0043). */
export function actionsFor(issue: Found, readOnly: boolean): RepairAction[] {
  const all = ((): RepairAction[] => {
    switch (issue.kind) {
      case 'invalid-file':
        return ['revalidate', 'restore', 'open', 'show', 'discard'];
      case 'missing-job':
        return ['apply-fix', 'restore', 'open', 'show', 'revalidate', 'discard'];
      case 'missing-profile-item':
      case 'id-mismatch':
        return ['apply-fix', 'open', 'show', 'revalidate', 'discard'];
      // What was sent can't be opened as a fix; restoring the recorded copy is the fix.
      case 'snapshot-file-missing':
      case 'snapshot-file-changed':
        return ['restore', 'show', 'revalidate', 'discard'];
      case 'conflict-copy':
        return ['open', 'show', 'revalidate', 'discard'];
    }
  })();
  return readOnly ? all.filter((action) => readOnlyAction.has(action)) : all;
}

/** The issue as the renderer gets it: plain data, no Zod messages, no file content. */
export function toRepairIssue(issue: Found, readOnly: boolean): RepairIssue {
  const base = { id: issueId(issue), path: issue.path, actions: actionsFor(issue, readOnly) };
  switch (issue.kind) {
    case 'invalid-file':
      return {
        ...base,
        kind: 'invalid-file',
        error: issue.code,
        line: issue.line ?? null,
        fields: issue.issues.map(({ path, code }) => ({ path, code })),
        quarantinedTo: issue.quarantinedTo,
      };
    case 'missing-job':
      return { ...base, kind: 'missing-job', jobId: issue.jobId };
    case 'missing-profile-item':
      return { ...base, kind: 'missing-profile-item', ref: issue.ref };
    case 'snapshot-file-missing':
    case 'snapshot-file-changed':
      return { ...base, kind: issue.kind, application: issue.application };
    case 'id-mismatch':
      return { ...base, kind: 'id-mismatch', fileId: issue.id, folderId: issue.fix.id };
    case 'conflict-copy':
      return { ...base, kind: 'conflict-copy', original: issue.original };
  }
}

/** Every finding in display order: files, then references, then conflict copies. */
export const allFindings = ({ files, references, conflicts }: Findings): Found[] => [
  ...files,
  ...references,
  ...conflicts,
];

/**
 * The findings of a new check, with the quarantined files of earlier checks kept: the quarantine
 * moved them, so a new check no longer sees them. One is dropped once anything is at its path
 * again (restored, put back, or written anew) or the new check found that path broken itself.
 */
export async function carryQuarantined(
  folder: DataFolder,
  earlier: readonly FileIssue[],
  fresh: Findings,
): Promise<Findings> {
  const found = new Set(fresh.files.map((issue) => issue.path));
  const kept: FileIssue[] = [];
  for (const issue of earlier) {
    if (issue.quarantinedTo === null || found.has(issue.path)) continue;
    if ((await folder.kindOf(issue.path)) === null) kept.push(issue);
  }
  return { ...fresh, files: [...kept, ...fresh.files] };
}

/**
 * The file `open` opens in the system editor, or `show` shows in the file manager: a quarantined
 * file's copy, a conflict copy, or the file holding the reference. Null if there is nothing to
 * open; for `show`, the nearest folder that exists (a missing snapshot's folder).
 */
export async function revealTarget(
  folder: DataFolder,
  issue: Found,
  how: RevealHow,
): Promise<string | null> {
  const path = issue.kind === 'invalid-file' ? (issue.quarantinedTo ?? issue.path) : issue.path;
  if (how === 'open') return (await folder.kindOf(path)) === 'file' ? path : null;
  for (let at = path; at !== ''; at = at.slice(0, Math.max(0, at.lastIndexOf('/')))) {
    if ((await folder.kindOf(at)) !== null) return at;
  }
  return null;
}

export interface PutBackDeps {
  lock: WriteLock;
  history: History;
  /** The folder's data format now: a copy is migrated from its recorded version to this one. */
  target: number;
  migrations?: readonly Migration[];
}

export type PutBackResult =
  | { outcome: 'applied' }
  /** The copy still fails; `failure` says how, as the check on open would. */
  | { outcome: 'still-invalid'; failure: Failure }
  /** Something is at the path again, or the copy is gone: check again. */
  | { outcome: 'stale' }
  /** A folder or link is at the path. */
  | { outcome: 'blocked' };

/**
 * Put a quarantined file back if its copy now passes (decision 0043): the copy is migrated from
 * the version `reason.json` recorded, checked as an open would, and written to its own path. The
 * copy stays in the quarantine: nothing there is deleted.
 */
export async function putBack(deps: PutBackDeps, issue: FileIssue): Promise<PutBackResult> {
  const { path, quarantinedTo } = issue;
  const folder = deps.lock.folder;
  const kind = dataKindOf(path);
  if (quarantinedTo === null || kind === null) return { outcome: 'stale' };
  const at = await folder.kindOf(path);
  if (at === 'file') return { outcome: 'stale' };
  if (at !== null) return { outcome: 'blocked' };

  let text: string | null;
  try {
    text = await readText(folder, quarantinedTo);
  } catch (error) {
    if (error instanceof RepositoryError) return stillInvalid(new RepositoryError('parse', path));
    throw error;
  }
  if (text === null) return { outcome: 'stale' };
  const from = (await recordedVersion(folder, path, quarantinedTo)) ?? deps.target;
  let next: string;
  try {
    next = migrateText(path, text, {
      from,
      target: deps.target,
      ...(deps.migrations && { migrations: deps.migrations }),
    });
  } catch {
    // No way from the recorded version, or a transform that fails on this broken shape (it runs
    // in memory, so nothing else can fail here): the file stays as it was found.
    return { outcome: 'still-invalid', failure: issue };
  }
  try {
    decode(kind, path, next);
  } catch (error) {
    if (error instanceof RepositoryError) return stillInvalid(error);
    throw error;
  }
  await mkdirParent(folder, path);
  await folder.writeAtomic(path, next);
  deps.history.noteSave({ path, action: 'created' });
  return { outcome: 'applied' };
}

const stillInvalid = (error: RepositoryError): PutBackResult => ({
  outcome: 'still-invalid',
  failure: describeFailure(error),
});

/** The data format `reason.json` recorded for the file, or null if it can't be read. */
async function recordedVersion(
  folder: DataFolder,
  path: string,
  quarantinedTo: string,
): Promise<number | null> {
  const dir = quarantinedTo.slice(0, quarantinedTo.length - path.length - 1);
  const reason = await readQuarantineReason(folder, dir);
  return reason?.files.find((file) => file.path === path)?.schemaVersion ?? null;
}
