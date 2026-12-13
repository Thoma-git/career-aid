// Creating a data folder (spec §4 "First run", decision 0031): pick the folder, refuse the app's
// own folders, take the lock, create the layout and write the manifest.
import { type LockResult, acquireLock } from '../platform/lock';
import type { DataFolder, Platform } from '../platform/platform';
import { Manifest, SCHEMA_VERSION } from '../schema/manifest';
import { ensureLayout } from './layout';
import { type Repository, createRepository } from './repository';

/** The manifest fields the person (or the app) chooses; the rest are filled in. */
export type ManifestFields = Omit<Manifest, 'app' | 'schemaVersion' | 'createdAt'>;

/** Created anyway, but worth telling the person. */
export type CreateWarning = 'git-remote';

export type CreateFolderErrorCode =
  /** Inside the app's install folder or source tree (spec §4: MUST refuse). */
  | 'inside-app'
  /** The chosen folder isn't empty and its `career-aid` subfolder isn't either. */
  | 'not-empty'
  /** A file where the folder should be. */
  | 'not-a-directory'
  /** Another process locked the folder between the check and the lock. */
  | 'locked';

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
  lock: Extract<LockResult, { mode: 'write' }>;
  repository: Repository;
  warnings: CreateWarning[];
}

export const SUBFOLDER = 'career-aid';

/**
 * Create a data folder at `chosen`, an absolute path. A missing or empty folder is used as it is;
 * otherwise the data goes into a `career-aid` subfolder, which must be missing or empty. Nothing
 * already there is changed. The folder stays locked for writing; the caller releases it.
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
  if (!(await isEmpty(platform.folder(chosen), chosen))) {
    root = platform.joinPath(chosen, SUBFOLDER);
    await checkLocation(platform, root);
    if (!(await isEmpty(platform.folder(root), root)))
      throw new CreateFolderError('not-empty', root);
  }

  const folder = platform.folder(root);
  await folder.mkdir('');
  const lock = await acquireLock(platform, folder);
  if (lock.mode === 'read-only') throw new CreateFolderError('locked', root);
  try {
    await ensureLayout(lock.folder);
    const repository = createRepository(lock.folder);
    await repository.write('manifest', {}, manifest);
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

/** Missing counts as empty; a file in the way is an error. */
async function isEmpty(folder: DataFolder, path: string): Promise<boolean> {
  const kind = await folder.kindOf('');
  if (kind === null) return true;
  if (kind !== 'directory') throw new CreateFolderError('not-a-directory', path);
  return (await folder.list('')).length === 0;
}
