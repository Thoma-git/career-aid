import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { appDirsFor } from './app-dirs';

describe('appDirsFor', () => {
  it('protects the repository in development', () => {
    expect(
      appDirsFor({
        isPackaged: false,
        appPath: '/src/career-aid/apps/desktop',
        execPath: '/src/career-aid/node_modules/electron/dist/electron',
        resourcesPath: '/src/career-aid/node_modules/electron/dist/resources',
        platform: 'linux',
      }),
    ).toEqual([resolve('/src/career-aid')]);
  });

  it('protects the install folder when packaged, and the whole bundle on macOS', () => {
    const linux = {
      isPackaged: true,
      appPath: '/opt/career-aid/resources/app.asar',
      execPath: '/opt/career-aid/career-aid',
      resourcesPath: '/opt/career-aid/resources',
      platform: 'linux' as const,
    };
    expect(appDirsFor(linux)).toEqual(['/opt/career-aid', '/opt/career-aid/resources']);
    expect(
      appDirsFor({
        ...linux,
        execPath: '/Applications/career-aid.app/Contents/MacOS/career-aid',
        resourcesPath: '/Applications/career-aid.app/Contents/Resources',
        platform: 'darwin',
      }),
    ).toContain(resolve('/Applications/career-aid.app'));
  });
});
