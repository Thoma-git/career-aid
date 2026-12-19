// A workspace session on InMemoryPlatform for the router and handler tests. Not in the app bundle.
import {
  type FolderPurpose,
  InMemoryPlatform,
  type ManifestFields,
  createDataFolder,
  createWorkspaceSession,
  loadAppConfig,
} from '@career-aid/core';
import { vi } from 'vitest';

export const DEMO_ROOT = '/tmp/career-aid-demo-1';

const FIELDS: ManifestFields = {
  createdWithAppVersion: '0.2.0',
  profileName: 'Jane Doe',
  defaultDocumentLanguage: 'de',
  locale: 'de-CH',
  defaultThemeId: '01M8R9W90068460E9K0C5E11NM',
};

/** `picks` are what the folder picker returns, in order; null once they run out (cancelled). */
export async function testWorkspace(picks: (string | null)[] = []) {
  const platform = new InMemoryPlatform({ now: '2026-12-19T10:15:03Z' });
  const pickFolder = vi.fn<(purpose: FolderPurpose) => Promise<string | null>>(() =>
    Promise.resolve(picks.shift() ?? null),
  );
  const session = createWorkspaceSession({
    platform,
    config: await loadAppConfig(platform),
    appVersion: '0.2.0',
    userName: 'jane',
    pickFolder,
    demo: {
      create: async () => {
        await (await createDataFolder(platform, DEMO_ROOT, FIELDS)).lock.release();
        return DEMO_ROOT;
      },
      discard: (root) => {
        platform.removeTree(root);
        return Promise.resolve();
      },
    },
    log: () => undefined,
  });
  return { platform, pickFolder, session };
}
