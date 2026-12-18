// Build the index from a data folder's files (spec §4 "Validation on open", step 6; decision 0035).
// A file that is unreadable as data (not UTF-8, bad YAML or JSON, wrong shape) is left out and
// reported; validation on open (M1.9) quarantines it. Any other error, such as a disk error, is thrown.
import { FileError } from '../platform/platform';
import type { FileKey } from '../repository/paths';
import { type Repository, RepositoryError, readText } from '../repository/repository';
import { type DataIndex, INDEXED_KINDS, type IndexEntry, createDataIndex } from './data-index';

export interface LoadedIndex {
  index: DataIndex;
  /** The files left out, sorted by path. */
  skipped: RepositoryError[];
}

/** `jobs/<id>/posting/text.md`: Markdown, not a data file, so only its encoding is checked. */
export const postingTextPath = (jobId: string) => `jobs/${jobId}/posting/text.md`;

/** A job's posting text, or null if there is none; a folder in its place is ignored, like `list` does. */
async function readPostingText(repository: Repository, jobId: string): Promise<string | null> {
  try {
    return await readText(repository.folder, postingTextPath(jobId));
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-a-file') return null;
    throw error;
  }
}

/** Read every indexed file of the folder and build the index from those that pass their schema. */
export async function loadIndex(repository: Repository): Promise<LoadedIndex> {
  const skipped: RepositoryError[] = [];
  const keep = async <T>(read: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await read();
    } catch (error) {
      if (!(error instanceof RepositoryError)) throw error;
      skipped.push(error);
      return undefined;
    }
  };

  const perKind = await Promise.all(
    INDEXED_KINDS.map(async (kind) => {
      const keys: FileKey<typeof kind>[] = await repository.list(kind);
      const read = await Promise.all(
        keys.map(async (key) => {
          const value = await keep(() => repository.read(kind, key));
          return value === undefined ? undefined : ({ kind, key, value } as IndexEntry);
        }),
      );
      return read.filter((entry) => entry !== undefined);
    }),
  );
  const entries = perKind.flat();

  const jobIds = entries.flatMap((entry) => (entry.kind === 'job' ? [entry.key['job-id']] : []));
  const postingTexts = await Promise.all(
    jobIds.map(async (id) => [id, await keep(() => readPostingText(repository, id))] as const),
  );

  const index = createDataIndex();
  for (const [id, text] of postingTexts) {
    if (text !== undefined && text !== null) index.setPostingText(id, text);
  }
  for (const entry of entries) index.put(entry);

  skipped.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { index, skipped };
}
