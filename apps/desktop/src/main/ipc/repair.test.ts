// The Repair Center procedures (decision 0043): they reach the session, outputs pass their
// schemas, inputs carry an issue id and never a path, and discarding needs `confirmed: true`.
import { createDataFolder } from '@career-aid/core';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '@career-aid/core/testing';
import { describe, expect, it } from 'vitest';

import { createAppRouter } from './router';
import { testDeps, testWorkspace } from './test-workspace';

const ROOT = '/home/jane/cv';
const COPY = 'profile/profile (conflicted copy).yaml';

/** A session with a folder open that holds one conflict copy. */
async function opened() {
  const workspace = await testWorkspace([ROOT]);
  await (await createDataFolder(workspace.platform, ROOT, FIELDS)).lock.release();
  await workspace.platform.folder(ROOT).writeAtomic(COPY, 'x: 1\n');
  const caller = createAppRouter(testDeps(workspace.session)).createCaller({});
  await caller.workspace.open();
  const { issues } = await caller.repair.list();
  const id = issues[0]?.id ?? '';
  return { ...workspace, caller, id };
}

describe('repair procedures', () => {
  it('list nothing while no folder is open', async () => {
    const workspace = await testWorkspace();
    const caller = createAppRouter(testDeps(workspace.session)).createCaller({});
    await expect(caller.repair.list()).resolves.toEqual({ issues: [], readOnly: true });
  });

  it('list the issues of the open folder with their actions', async () => {
    const { caller } = await opened();
    await expect(caller.repair.list()).resolves.toMatchObject({
      issues: [
        { kind: 'conflict-copy', path: COPY, actions: ['open', 'show', 'revalidate', 'discard'] },
      ],
      readOnly: false,
    });
  });

  it('discard only with confirmed: true', async () => {
    const { caller, id } = await opened();
    // @ts-expect-error: the renderer must confirm first.
    await expect(caller.repair.discard({ id })).rejects.toThrow();
    await expect(caller.repair.discard({ id, confirmed: true })).resolves.toMatchObject({
      outcome: 'discarded',
      list: { issues: [] },
    });
  });

  it('reveal through the main process with the issue id', async () => {
    const { caller, id, reveal } = await opened();
    await expect(caller.repair.reveal({ id, how: 'show' })).resolves.toMatchObject({
      outcome: 'revealed',
    });
    expect(reveal).toHaveBeenCalledWith(ROOT, COPY, 'show');
  });

  it('refuse extra fields, so no input can carry a path', async () => {
    const { caller, id } = await opened();
    await expect(
      // @ts-expect-error: strict input.
      caller.repair.reveal({ id, how: 'open', path: '/etc/passwd' }),
    ).rejects.toThrow();
    await expect(caller.repair.revalidate({ id: '' })).rejects.toThrow();
  });

  it('check the folder again', async () => {
    const { caller } = await opened();
    await expect(caller.repair.revalidateAll()).resolves.toMatchObject({ outcome: 'checked' });
    await expect(caller.repair.restoreSources({ id: 'nope' })).resolves.toBeNull();
  });
});
