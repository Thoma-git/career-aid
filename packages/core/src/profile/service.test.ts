import { describe, expect, it, vi } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { createDataFolder } from '../repository/create';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '../repository/testing/manifest-fields';
import { sampleValue } from '../schema/testing/sample';
import type { ProfileEdit } from './operations';
import { type ProfileTarget, createProfileService } from './service';

const ROOT = '/data';
const PATH = 'profile/profile.yaml';
const person = { firstName: 'Jane', lastName: 'Doe' };
const headline: ProfileEdit = {
  op: 'add',
  section: 'headlines',
  item: { provenance: { source: 'manual', verified: true }, text: { en: 'Engineer' }, tags: [] },
};

async function setup({ writable = true } = {}) {
  const platform = new InMemoryPlatform({ now: '2026-12-25T10:00:00Z' });
  const made = await createDataFolder(platform, ROOT, FIELDS);
  const noteSave = vi.fn();
  let target: ProfileTarget | null = {
    repository: made.repository,
    history: { noteSave },
    writable,
  };
  const service = createProfileService({ platform, target: () => target });
  return {
    platform,
    repository: made.repository,
    noteSave,
    service,
    close: () => {
      target = null;
    },
  };
}

describe('profile service', () => {
  it('loads nothing from a new folder, then creates the profile from the person', async () => {
    const { service, repository, noteSave } = await setup();
    expect(await service.get()).toEqual({ outcome: 'loaded', profile: null });
    expect(await service.edit(headline)).toMatchObject({ outcome: 'refused', code: 'no-profile' });

    const created = await service.edit({ op: 'set-person', person });
    expect(created).toMatchObject({
      outcome: 'saved',
      changes: [{ section: 'person', action: 'created' }],
    });
    expect((await repository.read('profile', {})).person).toEqual(person);
    expect(noteSave).toHaveBeenCalledWith({ path: PATH, action: 'created' });
  });

  it('saves an edit, notes it and tells the listeners what changed', async () => {
    const { service, repository, noteSave } = await setup();
    await service.edit({ op: 'set-person', person });
    const listener = vi.fn();
    const stop = service.onChange(listener);

    const result = await service.edit(headline);
    if (result.outcome !== 'saved') throw new Error(result.outcome);
    const added = result.profile.headlines[0]?.id;
    expect(added).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect((await repository.read('profile', {})).headlines[0]?.id).toBe(added);
    expect(noteSave).toHaveBeenLastCalledWith({ path: PATH, action: 'updated' });
    expect(listener).toHaveBeenCalledWith([
      { section: 'headlines', itemId: added, action: 'created' },
    ]);

    stop();
    await service.edit(headline);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('writes nothing for an edit that changes nothing', async () => {
    const { service, noteSave } = await setup();
    await service.edit({ op: 'set-person', person });
    expect(await service.edit({ op: 'set-person', person })).toMatchObject({
      outcome: 'unchanged',
    });
    expect(noteSave).toHaveBeenCalledTimes(1);
  });

  it('reads the file fresh, so an edit made outside the app is kept', async () => {
    const { service, repository } = await setup();
    await service.edit({ op: 'set-person', person });
    const outside = { ...sampleValue('profile'), person: { firstName: 'Janet', lastName: 'Doe' } };
    await repository.write('profile', {}, outside);
    const result = await service.edit(headline);
    expect(result).toMatchObject({ outcome: 'saved', profile: { person: outside.person } });
  });

  it('keeps comments in the file it edits', async () => {
    const { service, platform } = await setup();
    await service.edit({ op: 'set-person', person });
    const folder = platform.folder(ROOT);
    const text = await folder.readText(PATH);
    await folder.writeAtomic(PATH, `# My notes\n${text}`);
    await service.edit(headline);
    expect(await folder.readText(PATH)).toMatch(/^# My notes\n/);
  });

  it('refuses edits with no folder, a read-only one or an unreadable profile', async () => {
    const closed = await setup();
    closed.close();
    expect(await closed.service.get()).toEqual({ outcome: 'refused', code: 'no-folder' });
    expect(await closed.service.edit(headline)).toMatchObject({ code: 'no-folder' });

    const readOnly = await setup({ writable: false });
    expect(await readOnly.service.edit({ op: 'set-person', person })).toMatchObject({
      code: 'read-only',
    });

    const broken = await setup();
    await broken.platform.folder(ROOT).writeAtomic(PATH, 'person: [');
    expect(await broken.service.get()).toEqual({ outcome: 'refused', code: 'unreadable' });
    expect(await broken.service.edit({ op: 'set-person', person })).toMatchObject({
      code: 'unreadable',
    });
    expect(await broken.platform.folder(ROOT).readText(PATH)).toBe('person: [');
  });

  it("passes the edit's refusal and issues on", async () => {
    const { service } = await setup();
    await service.edit({ op: 'set-person', person });
    expect(
      await service.edit({ op: 'delete', section: 'skills', id: '01JF0000000000000000000009' }),
    ).toEqual({
      outcome: 'refused',
      code: 'not-found',
      issues: [],
    });
  });

  it('runs edits one at a time, so none is lost', async () => {
    const { service } = await setup();
    await service.edit({ op: 'set-person', person });
    await Promise.all(Array.from({ length: 5 }, () => service.edit(headline)));
    const result = await service.get();
    expect(result.outcome === 'loaded' && result.profile?.headlines).toHaveLength(5);
  });

  it('saves even when a listener throws, and reports the error', async () => {
    const platform = new InMemoryPlatform({ now: '2026-12-25T10:00:00Z' });
    const { repository } = await createDataFolder(platform, ROOT, FIELDS);
    const onError = vi.fn();
    const service = createProfileService({
      platform,
      target: () => ({ repository, history: { noteSave: () => undefined }, writable: true }),
      onError,
    });
    service.onChange(() => {
      throw new Error('boom');
    });
    expect(await service.edit({ op: 'set-person', person })).toMatchObject({ outcome: 'saved' });
    expect(onError).toHaveBeenCalledOnce();
  });
});
