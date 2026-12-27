// The master profile procedures (decision 0045): they reach the open folder through the session,
// inputs are strict typed edits, and outputs pass their schemas.
import { createDataFolder, emptyCriteria } from '@career-aid/core';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '@career-aid/core/testing';
import { describe, expect, it } from 'vitest';

import { createAppRouter } from './router';
import { testDeps, testWorkspace } from './test-workspace';

const ROOT = '/home/jane/cv';
const person = { firstName: 'Jane', lastName: 'Doe' };

async function caller({ open = true } = {}) {
  const workspace = await testWorkspace([ROOT]);
  await (await createDataFolder(workspace.platform, ROOT, FIELDS)).lock.release();
  const call = createAppRouter(testDeps(workspace.session)).createCaller({});
  if (open) await call.workspace.open();
  return call;
}
const provenance = { source: 'manual', verified: true } as const;

describe('profile procedures', () => {
  it('refuse with no folder open', async () => {
    const call = await caller({ open: false });
    await expect(call.profile.get()).resolves.toEqual({ outcome: 'refused', code: 'no-folder' });
  });

  it('create the profile, add an item and read it back', async () => {
    const call = await caller();
    await expect(call.profile.get()).resolves.toEqual({ outcome: 'loaded', profile: null });
    await call.profile.edit({ op: 'set-person', person });
    const added = await call.profile.edit({
      op: 'add',
      section: 'interests',
      item: { provenance, text: { de: 'Bergwandern' } },
    });
    expect(added).toMatchObject({
      outcome: 'saved',
      changes: [{ section: 'interests', action: 'created' }],
    });
    await expect(call.profile.get()).resolves.toMatchObject({
      profile: { person, interests: [{ text: { de: 'Bergwandern' } }] },
    });
  });

  it('refuse an edit with unknown fields or an item that is not its section’s', async () => {
    const call = await caller();
    await call.profile.edit({ op: 'set-person', person });
    await expect(
      call.profile.edit({
        op: 'add',
        section: 'interests',
        // @ts-expect-error: an id is the service's to give.
        item: { id: '01JF0000000000000000000001', provenance, text: { de: 'x' } },
      }),
    ).rejects.toThrow();
    await expect(
      // @ts-expect-error: a skill item doesn't fit the interests section.
      call.profile.edit({ op: 'add', section: 'interests', item: { name: 'TypeScript' } }),
    ).rejects.toThrow();
  });

  it('pass a refusal on as a result', async () => {
    const call = await caller();
    await expect(
      call.profile.edit({ op: 'delete', section: 'skills', id: '01JF0000000000000000000001' }),
    ).resolves.toEqual({ outcome: 'refused', code: 'no-profile', issues: [] });
  });
});

describe('criteria and writing style procedures', () => {
  it('save and read back', async () => {
    const call = await caller();
    const criteria = { ...emptyCriteria(), roles: ['Data Analyst'] };
    await expect(call.criteria.save(criteria)).resolves.toMatchObject({ outcome: 'saved' });
    await expect(call.criteria.get()).resolves.toEqual({ outcome: 'loaded', criteria });
    await call.writingStyle.save({ text: 'Short.', base: null });
    await expect(call.writingStyle.get()).resolves.toEqual({ outcome: 'loaded', text: 'Short.' });
  });

  it('refuse unknown fields', async () => {
    const call = await caller();
    await expect(
      // @ts-expect-error: the profile holds the languages.
      call.criteria.save({ ...emptyCriteria(), languagesSpoken: ['de'] }),
    ).rejects.toThrow();
  });
});
