import { describe, expect, it } from 'vitest';

import { jsonText } from '../json';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { LOCK_PATH, acquireLock } from '../platform/lock';
import type { ManifestFields } from '../repository/create';
import { SCHEMA_VERSION } from '../schema/manifest';
import { openDataFolder } from './open-folder';
import { QuarantineReason } from './quarantine';
import { recreateManifest } from './recreate-manifest';

const ROOT = '/data';
const FIELDS: ManifestFields = {
  createdWithAppVersion: '0.2.0',
  profileName: 'Jane Doe',
  defaultDocumentLanguage: 'de',
  locale: 'de-CH',
  defaultThemeId: '01M8R9W90068460E9K0C5E11NM',
};

function setup() {
  const platform = new InMemoryPlatform({ now: '2026-12-19T10:15:03Z' });
  const folder = platform.folder(ROOT);
  return { platform, folder };
}

describe('recreateManifest', () => {
  it('writes a missing manifest at the current version, and the folder then opens', async () => {
    const { platform, folder } = setup();
    await folder.mkdir('jobs');
    expect(await recreateManifest(platform, ROOT, FIELDS)).toEqual({
      outcome: 'recreated',
      quarantinedTo: null,
    });
    expect(JSON.parse(await folder.readText('career-aid.json'))).toEqual({
      app: 'career-aid',
      schemaVersion: SCHEMA_VERSION,
      createdAt: '2026-12-19T10:15:03.000Z',
      ...FIELDS,
    });
    expect(await folder.kindOf(LOCK_PATH)).toBeNull();
    expect((await openDataFolder(platform, ROOT)).outcome).toBe('opened');
  });

  it('moves an unreadable manifest to quarantine first, never overwriting it', async () => {
    const { platform, folder } = setup();
    await folder.mkdir('profile');
    await folder.writeAtomic('career-aid.json', '{"app": ');
    const result = await recreateManifest(platform, ROOT, FIELDS);
    const moved = '.quarantine/2026-12-19T101503Z/career-aid.json';
    expect(result).toEqual({ outcome: 'recreated', quarantinedTo: moved });
    expect(await folder.readText(moved)).toBe('{"app": ');
    const reason = QuarantineReason.parse(
      JSON.parse(await folder.readText('.quarantine/2026-12-19T101503Z/reason.json')),
    );
    expect(reason.files).toMatchObject([
      { path: 'career-aid.json', error: 'parse', schemaVersion: SCHEMA_VERSION },
    ]);
  });

  it('keeps the version of a manifest that is ours but the wrong shape, so migrations still run', async () => {
    const { platform, folder } = setup();
    await folder.writeAtomic(
      'career-aid.json',
      jsonText({ app: 'career-aid', schemaVersion: 1, locale: 'xx' }),
    );
    await recreateManifest(platform, ROOT, FIELDS);
    expect(JSON.parse(await folder.readText('career-aid.json'))).toMatchObject({
      schemaVersion: 1,
      locale: 'de-CH',
    });
  });

  it('leaves a manifest that fits alone', async () => {
    const { platform, folder } = setup();
    await folder.mkdir('jobs');
    await recreateManifest(platform, ROOT, FIELDS);
    const before = await folder.readText('career-aid.json');
    expect(await recreateManifest(platform, ROOT, { ...FIELDS, profileName: 'Other' })).toEqual({
      outcome: 'not-needed',
    });
    expect(await folder.readText('career-aid.json')).toBe(before);
  });

  it('refuses a folder locked by someone else', async () => {
    const { platform, folder } = setup();
    await folder.mkdir('jobs');
    const other = new InMemoryPlatform({ pid: 4242 });
    other.shareFilesWith(platform);
    platform.setAlive(4242, true);
    await acquireLock(other, other.folder(ROOT));
    expect(await recreateManifest(platform, ROOT, FIELDS)).toMatchObject({
      outcome: 'locked',
      reason: { kind: 'held-here' },
    });
    expect(await folder.kindOf('career-aid.json')).toBeNull();
  });

  it('checks the fields before touching the disk', async () => {
    const { platform, folder } = setup();
    await folder.mkdir('jobs');
    await expect(
      recreateManifest(platform, ROOT, { ...FIELDS, locale: 'xx' as 'de-CH' }),
    ).rejects.toThrow();
    expect(await folder.list('')).toEqual([{ name: 'jobs', kind: 'directory' }]);
  });
});
