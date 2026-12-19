// Creating a data folder (spec §4 "First run", decision 0031): pick the folder, refuse the app's
// own folders, take the lock, create the layout and write the manifest.
import { type WriteLock, acquireLock } from '../platform/lock';
import { type DataFolder, FileError, type Platform } from '../platform/platform';
import { Manifest, SCHEMA_VERSION } from '../schema/manifest';
import { ensureLayout } from './layout';
import { MANIFEST_PATH } from './manifest-head';
import { type Repository, createRepository } from './repository';

/** The manifest fields the person (or the app) chooses; the rest are filled in. */
export type ManifestFields = Omit<Manifest, 'app' | 'schemaVersion' | 'createdAt'>;

/** Created anyway, but worth telling the person: inside a git repository with a remote. */
export const CREATE_WARNINGS = ['git-remote'] as const;
export type CreateWarning = (typeof CREATE_WARNINGS)[number];

export const CREATE_FOLDER_ERROR_CODES = [
  /** Inside the app's install folder or source tree (spec §4: MUST refuse). */
  'inside-app',
  /** The chosen folder isn't empty and its `career-aid` subfolder isn't either. */
  'not-empty',
  /** The chosen folder already holds a manifest: offer to open it instead. */
  'already-data-folder',
  /** A file where the folder should be. */
  'not-a-directory',
  /** Another process locked the folder between the check and the lock. */
  'locked',
] as const;
export type CreateFolderErrorCode = (typeof CREATE_FOLDER_ERROR_CODES)[number];

export class CreateFolderError extends Error {
  override readonly name = 'CreateFolderError';

  constructor(
    readonly code: CreateFolderErrorCode,
    readonly path: string,
  ) {
    super(`${code}: ${path}`);
  }
}

export interface CreatedFolder {
  /** The data folder: the chosen one, or its `career-aid` subfolder. */
  root: string;
  lock: WriteLock;
  repository: Repository;
  warnings: CreateWarning[];
}

export const SUBFOLDER = 'career-aid';

/** Files an OS puts into a folder as soon as it is viewed; a folder with only these is empty. */
const OS_METADATA = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

/**
 * Create a data folder at `chosen`, an absolute path. A missing or empty folder is used as it is;
 * otherwise the data goes into a `career-aid` subfolder, which must be missing or empty. Nothing
 * already there is changed. The folder stays locked for writing; the caller releases it.
 *
 * The manifest is written before the layout folders: if a later step fails, the folder is still
 * recognised as a data folder, and validation on open recreates the missing folders.
 */
export async function createDataFolder(
  platform: Platform,
  chosen: string,
  fields: ManifestFields,
): Promise<CreatedFolder> {
  const manifest = Manifest.parse({
    app: 'career-aid',
    schemaVersion: SCHEMA_VERSION,
    createdAt: platform.now().toISOString(),
    ...fields,
  });

  const warnings = await checkLocation(platform, chosen);
  let root = chosen;
  let folder = platform.folder(chosen);
  if (!(await isEmpty(folder, chosen))) {
    if ((await folder.kindOf(MANIFEST_PATH)) !== null) {
      throw new CreateFolderError('already-data-folder', chosen);
    }
    root = platform.joinPath(chosen, SUBFOLDER);
    for (const warning of await checkLocation(platform, root)) {
      if (!warnings.includes(warning)) warnings.push(warning);
    }
    folder = platform.folder(root);
    if (!(await isEmpty(folder, root))) throw new CreateFolderError('not-empty', root);
  }

  await folder.mkdir('');
  const lock = await acquireLock(platform, folder);
  if (lock.mode === 'read-only') throw new CreateFolderError('locked', root);
  try {
    const repository = createRepository(lock.folder);
    await repository.write('manifest', {}, manifest);
    await ensureLayout(lock.folder);
    return { root, lock, repository, warnings };
  } catch (error) {
    await lock.release().catch(() => undefined);
    throw error;
  }
}

async function checkLocation(platform: Platform, path: string): Promise<CreateWarning[]> {
  const location = await platform.inspectLocation(path);
  if (location.insideApp) throw new CreateFolderError('inside-app', path);
  return location.gitRemote ? ['git-remote'] : [];
}

/** Missing counts as empty; a file in the way is an error. A symlink to a folder is followed. */
async function isEmpty(folder: DataFolder, path: string): Promise<boolean> {
  if ((await folder.kindOf('')) === null) return true;
  try {
    return (await folder.list('')).every((entry) => OS_METADATA.has(entry.name));
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-a-directory') {
      throw new CreateFolderError('not-a-directory', path);
    }
    throw error;
  }
}
