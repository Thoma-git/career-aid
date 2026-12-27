import { describe, expect, it, vi } from 'vitest';

import { InMemoryPlatform } from '../platform/in-memory-platform';
import { createDataFolder } from '../repository/create';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '../repository/testing/manifest-fields';
import { emptyCriteria } from '../schema/criteria';
import { createCriteriaService } from './criteria-service';
import type { ProfileTarget } from './service';
import { createWritingStyleService } from './writing-style';

const ROOT = '/data';
const CRITERIA = 'profile/criteria.yaml';
const STYLE = 'profile/writing-style.md';

async function setup({ writable = true } = {}) {
  const platform = new InMemoryPlatform({ now: '2026-12-27T10:00:00Z' });
  const { repository } = await createDataFolder(platform, ROOT, FIELDS);
  const noteSave = vi.fn();
  let open: ProfileTarget | null = { repository, history: { noteSave }, writable };
  const target = () => open;
  return {
    folder: platform.folder(ROOT),
    noteSave,
    criteria: createCriteriaService({ target }),
    style: createWritingStyleService({ target }),
    close: () => {
      open = null;
    },
  };
}
const some = { ...emptyCriteria(), roles: ['Data Analyst'] };

describe('criteria service', () => {
  it('loads null from a new folder, then what was saved, and notes the saves', async () => {
    const { criteria, noteSave } = await setup();
    expect(await criteria.get()).toEqual({ outcome: 'loaded', criteria: null });
    expect(await criteria.save(emptyCriteria())).toMatchObject({ outcome: 'saved' });
    expect(noteSave).toHaveBeenLastCalledWith({ path: CRITERIA, action: 'created' });
    expect(await criteria.save(some)).toEqual({ outcome: 'saved', criteria: some });
    expect(noteSave).toHaveBeenLastCalledWith({ path: CRITERIA, action: 'updated' });
    expect(await criteria.get()).toEqual({ outcome: 'loaded', criteria: some });
  });

  it('writes nothing when nothing changed, and keeps comments when something did', async () => {
    const { criteria, folder, noteSave } = await setup();
    await criteria.save(some);
    await folder.writeAtomic(CRITERIA, `# Mine\n${await folder.readText(CRITERIA)}`);
    expect(await criteria.save(some)).toMatchObject({ outcome: 'unchanged' });
    expect(noteSave).toHaveBeenCalledTimes(1);
    await criteria.save({ ...some, freeText: 'Real analyses' });
    expect(await folder.readText(CRITERIA)).toMatch(/^# Mine\n/);
  });

  it('refuses with no folder, a read-only one or a broken file, which stays as it is', async () => {
    const closed = await setup();
    closed.close();
    expect(await closed.criteria.get()).toEqual({ outcome: 'refused', code: 'no-folder' });
    expect(await closed.criteria.save(some)).toEqual({ outcome: 'refused', code: 'no-folder' });

    const readOnly = await setup({ writable: false });
    expect(await readOnly.criteria.save(some)).toEqual({ outcome: 'refused', code: 'read-only' });

    const broken = await setup();
    await broken.folder.writeAtomic(CRITERIA, 'roles: 3\n');
    expect(await broken.criteria.get()).toEqual({ outcome: 'refused', code: 'unreadable' });
    expect(await broken.criteria.save(some)).toEqual({ outcome: 'refused', code: 'unreadable' });
    expect(await broken.folder.readText(CRITERIA)).toBe('roles: 3\n');
  });
});

describe('writing style service', () => {
  it('creates the file, then replaces its text exactly', async () => {
    const { style, folder, noteSave } = await setup();
    expect(await style.get()).toEqual({ outcome: 'loaded', text: null });
    expect(await style.save({ text: '', base: null })).toEqual({ outcome: 'unchanged' });
    expect(await style.save({ text: 'Short.\n', base: null })).toEqual({ outcome: 'saved' });
    expect(noteSave).toHaveBeenLastCalledWith({ path: STYLE, action: 'created' });
    expect(await style.save({ text: 'Warm. ', base: 'Short.\n' })).toEqual({ outcome: 'saved' });
    expect(noteSave).toHaveBeenLastCalledWith({ path: STYLE, action: 'updated' });
    expect(await folder.readText(STYLE)).toBe('Warm. ');
  });

  it('never overwrites text written outside the app meanwhile', async () => {
    const { style, folder } = await setup();
    await folder.writeAtomic(STYLE, 'Outside');
    expect(await style.save({ text: 'Mine', base: null })).toEqual({
      outcome: 'refused',
      code: 'changed',
    });
    expect(await folder.readText(STYLE)).toBe('Outside');
    expect(await style.save({ text: 'Outside', base: null })).toEqual({ outcome: 'unchanged' });
    expect(await style.save({ text: 'Mine', base: 'Outside' })).toEqual({ outcome: 'saved' });
  });

  it('refuses with no folder, a read-only one or a file that is not text', async () => {
    const closed = await setup();
    closed.close();
    expect(await closed.style.get()).toEqual({ outcome: 'refused', code: 'no-folder' });
    expect(await closed.style.save({ text: 'x', base: null })).toMatchObject({ code: 'no-folder' });

    const readOnly = await setup({ writable: false });
    expect(await readOnly.style.save({ text: 'x', base: null })).toMatchObject({
      code: 'read-only',
    });

    const broken = await setup();
    await broken.folder.writeAtomicBytes(STYLE, new Uint8Array([0xff, 0xfe, 0x00]));
    expect(await broken.style.get()).toEqual({ outcome: 'refused', code: 'unreadable' });
    expect(await broken.style.save({ text: 'x', base: null })).toMatchObject({
      code: 'unreadable',
    });
  });
});
