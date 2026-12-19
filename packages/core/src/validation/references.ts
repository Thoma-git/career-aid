// Validation on open, step 5 (spec §4, decision 0037): references that point nowhere, found from
// the index after step 6. Each issue names the file that holds the reference and a suggested fix,
// as data; applying a fix is M1.15a. Checking writes nothing, so it runs on a read-only folder too.
import type { DataIndex } from '../data-index/data-index';
import { type DataFolder, FileError, compareCodeUnits } from '../platform/platform';
import { type FileKey, pathFor } from '../repository/paths';
import type { Application } from '../schema/application';
import type { CvVariant } from '../schema/cv';
import type { DataFileKindName } from '../schema/files';
import type { MasterProfile } from '../schema/profile';

/** Restore this file from a backup or the version history. */
export interface RestoreFileFix {
  kind: 'restore-file';
  path: string;
}

/** Take the reference out of the variant: the item, the bullet, or the field. */
export interface RemoveReferenceFix {
  kind: 'remove-reference';
}

/** Write the folder's (or file name's) id into the file's `id`. */
export interface SetIdFix {
  kind: 'set-id';
  id: string;
}

/** Where in a CV variant the dangling reference sits; `section` and `item` count from 0. */
export type VariantRef =
  | { field: 'headlineId' | 'summaryId'; id: string }
  | { field: 'item'; section: number; item: number; itemId: string }
  | {
      field: 'bullet' | 'override-bullet';
      section: number;
      item: number;
      itemId: string;
      bulletId: string;
    };

interface SnapshotFileIssue {
  kind: 'snapshot-file-missing' | 'snapshot-file-changed';
  /** The snapshot file, `applications/<id>/snapshots/<submission-id>/<file>`. */
  path: string;
  /** The application that recorded it. */
  application: string;
  submissionId: string;
  /** The hash recorded when it was sent; never rewritten, it is the evidence (spec §9). */
  sha256: string;
  fix: RestoreFileFix;
}

/** `path` is the file holding the reference. */
export type ReferenceIssue =
  | { kind: 'missing-job'; path: string; jobId: string; fix: RestoreFileFix }
  | { kind: 'missing-profile-item'; path: string; ref: VariantRef; fix: RemoveReferenceFix }
  | SnapshotFileIssue
  | { kind: 'id-mismatch'; path: string; id: string; fix: SetIdFix };

/**
 * Find the dangling references among the files in `index` (spec §4 step 5): an application whose
 * job is missing, a CV variant pointing to a deleted profile item, a snapshot file that is missing
 * or whose hash changed, and a file whose `id` differs from its folder or file name. Sorted by
 * path. A disk error while hashing is thrown, like any other on open.
 */
export async function checkReferences(
  index: DataIndex,
  folder: DataFolder,
): Promise<ReferenceIssue[]> {
  const issues: ReferenceIssue[] = [
    ...missingJobs(index),
    ...(index.profile ? missingProfileItems(index.cvVariants, index.profile) : []),
    ...(await snapshotIssues(index.applications, folder)),
    ...idMismatches(index),
  ];
  // Stable: the issues of one file keep the order they were found in.
  return issues.sort((a, b) => compareCodeUnits(a.path, b.path));
}

const sortedEntries = <T>(map: ReadonlyMap<string, T>): [string, T][] =>
  [...map].sort(([a], [b]) => compareCodeUnits(a, b));

function* missingJobs(index: DataIndex): Generator<ReferenceIssue> {
  // A job filed under another folder name is found by its own id: its id-mismatch fix is enough.
  const ownIds = new Set([...index.jobs.values()].map((job) => job.id));
  for (const [appId, application] of sortedEntries(index.applications)) {
    if (index.jobs.has(application.jobId) || ownIds.has(application.jobId)) continue;
    yield {
      kind: 'missing-job',
      path: pathFor('application', { 'app-id': appId }),
      jobId: application.jobId,
      fix: { kind: 'restore-file', path: pathFor('job', { 'job-id': application.jobId }) },
    };
  }
}

/** Every item id of the profile, with its bullet ids where the item has bullets. */
function profileItems(profile: MasterProfile): Map<string, ReadonlySet<string> | null> {
  const items = new Map<string, ReadonlySet<string> | null>();
  for (const list of Object.values(profile)) {
    if (!Array.isArray(list)) continue; // `person`
    for (const item of list as { id: string; bullets?: { id: string }[] }[]) {
      items.set(item.id, item.bullets ? new Set(item.bullets.map((bullet) => bullet.id)) : null);
    }
  }
  return items;
}

function* missingProfileItems(
  variants: ReadonlyMap<string, CvVariant>,
  profile: MasterProfile,
): Generator<ReferenceIssue> {
  const items = profileItems(profile);
  const headlines = new Set(profile.headlines.map((headline) => headline.id));
  const summaries = new Set(profile.summaries.map((summary) => summary.id));
  for (const [variantId, variant] of sortedEntries(variants)) {
    const path = pathFor('cv-variant', { 'variant-id': variantId });
    const issue = (ref: VariantRef): ReferenceIssue => ({
      kind: 'missing-profile-item',
      path,
      ref,
      fix: { kind: 'remove-reference' },
    });
    if (variant.headlineId !== undefined && !headlines.has(variant.headlineId)) {
      yield issue({ field: 'headlineId', id: variant.headlineId });
    }
    if (variant.summaryId !== undefined && !summaries.has(variant.summaryId)) {
      yield issue({ field: 'summaryId', id: variant.summaryId });
    }
    for (const [section, { items: entries }] of variant.sections.entries()) {
      for (const [item, entry] of entries.entries()) {
        const { itemId } = entry;
        const bullets = items.get(itemId);
        if (bullets === undefined) {
          yield issue({ field: 'item', section, item, itemId });
          continue; // its bullets went with it
        }
        const at = { section, item, itemId };
        for (const bulletId of entry.bulletIds ?? []) {
          if (!bullets?.has(bulletId)) yield issue({ field: 'bullet', ...at, bulletId });
        }
        for (const { bulletId } of entry.override?.bullets ?? []) {
          if (!bullets?.has(bulletId)) yield issue({ field: 'override-bullet', ...at, bulletId });
        }
      }
    }
  }
}

/** How many snapshot files are hashed at once: each holds a file handle while it reads. */
const HASH_WORKERS = 8;

async function snapshotIssues(
  applications: ReadonlyMap<string, Application>,
  folder: DataFolder,
): Promise<ReferenceIssue[]> {
  const files = sortedEntries(applications).flatMap(([appId, application]) =>
    application.submissions.flatMap((submission) =>
      submission.files.map((file) => ({ appId, submissionId: submission.id, file })),
    ),
  );
  const found = await mapWithLimit(files, HASH_WORKERS, ({ appId, submissionId, file }) =>
    hashIfFile(folder, `applications/${appId}/snapshots/${submissionId}/${file.path}`),
  );
  return files.flatMap(({ appId, submissionId, file }, i): ReferenceIssue[] => {
    const hash = found[i];
    if (hash === file.sha256) return [];
    const path = `applications/${appId}/snapshots/${submissionId}/${file.path}`;
    return [
      {
        kind: hash === null ? 'snapshot-file-missing' : 'snapshot-file-changed',
        path,
        application: pathFor('application', { 'app-id': appId }),
        submissionId,
        sha256: file.sha256,
        fix: { kind: 'restore-file', path },
      },
    ];
  });
}

/** `work` on each item, at most `limit` at a time; the results in the items' order. */
async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** What `sha256` throws when no plain file inside the folder is at the path. */
const NO_FILE = new Set(['not-found', 'not-a-file', 'not-a-directory', 'outside-folder']);

/**
 * A file's hash, or null if no plain file is at the path: nothing, a folder, or a link (one that
 * leaves the folder included).
 */
async function hashIfFile(folder: DataFolder, path: string): Promise<string | null> {
  try {
    return await folder.sha256(path);
  } catch (error) {
    if (error instanceof FileError && NO_FILE.has(error.code)) return null;
    throw error;
  }
}

/** The kinds named by an id in their folder or file name, with the placeholder that holds it. */
const ID_KINDS = [
  ['theme', 'theme-id', 'themes'],
  ['cv-variant', 'variant-id', 'cvVariants'],
  ['letter', 'letter-id', 'letters'],
  ['company', 'company-id', 'companies'],
  ['job', 'job-id', 'jobs'],
  ['application', 'app-id', 'applications'],
  ['document', 'doc-id', 'documents'],
] as const satisfies readonly [DataFileKindName, string, keyof DataIndex][];

function* idMismatches(index: DataIndex): Generator<ReferenceIssue> {
  for (const [kind, placeholder, map] of ID_KINDS) {
    for (const [folderId, value] of sortedEntries<{ id: string }>(index[map])) {
      if (value.id === folderId) continue;
      yield {
        kind: 'id-mismatch',
        path: pathFor(kind, { [placeholder]: folderId } as FileKey<typeof kind>),
        id: value.id,
        fix: { kind: 'set-id', id: folderId },
      };
    }
  }
}
