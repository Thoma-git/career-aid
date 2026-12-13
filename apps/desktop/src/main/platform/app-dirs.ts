// The folders a data folder must never be created in (spec §4 "First run", decision 0031): the
// app's install folder and, in development, the repository it runs from.
import { dirname, resolve } from 'node:path';

export interface AppPaths {
  isPackaged: boolean;
  /** `app.getAppPath()`: apps/desktop in development, resources/app.asar when packaged. */
  appPath: string;
  /** `process.execPath`. */
  execPath: string;
  /** `process.resourcesPath`. */
  resourcesPath: string;
  platform: NodeJS.Platform;
}

export function appDirsFor({
  isPackaged,
  appPath,
  execPath,
  resourcesPath,
  platform,
}: AppPaths): string[] {
  // In development the source tree is the repository: apps/desktop is two levels below its root.
  if (!isPackaged) return [resolve(appPath, '../..')];
  const dirs = [dirname(execPath), resourcesPath];
  // On macOS the executable sits in Name.app/Contents/MacOS: the bundle is the install folder.
  if (platform === 'darwin') dirs.push(resolve(resourcesPath, '../..'));
  return dirs;
}
