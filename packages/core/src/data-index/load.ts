// Build the index from a data folder's files (spec §4 "Validation on open", step 6; decision 0035).
// A file that is unreadable as data (not UTF-8, bad YAML or JSON, wrong shape) is left out and
// reported; validation on open (M1.9) quarantines it. Any other error, such as a disk error, is thrown.
import { FileError, compareCodeUnits } from '../platform/platform';
import { type FileKey, postingTextPath } from '../repository/paths';
import { type Repository, RepositoryError, readText } from '../repository/repository';
import { type DataIndex, INDEXED_KINDS, type IndexEntry, createDataIndex } from './data-index';

export interface LoadedIndex {
  index: DataIndex;
  /** The files left out, sorted by path. */
  skipped: RepositoryError[];
}

/** A job's posting text, if any; a folder in its place is ignored, as `list` ignores one. */
async function readPostingText(repository: Repository, jobId: string): Promise<string | undefined> {
  try {
    return (await readText(repository.folder, postingTextPath(jobId))) ?? undefined;
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-a-file') return undefined;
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
      // A file removed between listing and reading is gone, not broken.
      if (error.code !== 'not-found') skipped.push(error);
      return undefined;
    }
  };

  const index = createDataIndex();
  const perKind = await Promise.all(
    INDEXED_KINDS.map(async (kind) => {
      const keys: FileKey<typeof kind>[] = await repository.list(kind);
      const read = await Promise.all(
        keys.map(async (key) => {
          // A job's posting text is read together with its file, not in a second pass.
          const jobId = kind === 'job' && 'job-id' in key ? key['job-id'] : undefined;
          const [value, text] = await Promise.all([
            keep(() => repository.read(kind, key)),
            jobId === undefined ? undefined : keep(() => readPostingText(repository, jobId)),
          ]);
          if (jobId !== undefined && text !== undefined) index.setPostingText(jobId, text);
          return value === undefined ? undefined : ({ kind, key, value } as IndexEntry);
        }),
      );
      return read.filter((entry) => entry !== undefined);
    }),
  );
  for (const entry of perKind.flat()) index.put(entry);

  skipped.sort((a, b) => compareCodeUnits(a.path, b.path));
  return { index, skipped };
}
