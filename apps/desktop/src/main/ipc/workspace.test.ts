// The workspace procedures (decision 0041): each one reaches the session, the outputs pass their
// schemas, and no input can carry a path.
import { describe, expect, it } from 'vitest';

import { createAppRouter } from './router';
import { DEMO_ROOT, testWorkspace } from './test-workspace';

async function callerWith(picks: (string | null)[] = []) {
  const workspace = await testWorkspace(picks);
  const caller = createAppRouter({
    isDev: false,
    appInfo: { version: '1.2.3', platform: 'linux' },
    log: () => undefined,
    workspace: workspace.session,
  }).createCaller({});
  return { ...workspace, caller };
}

describe('workspace procedures', () => {
  it('report nothing open at first', async () => {
    const { caller } = await callerWith();
    await expect(caller.workspace.state()).resolves.toEqual({ status: 'none', lastFolder: null });
  });

  it('create a folder through the picker and report it open', async () => {
    const { caller, pickFolder } = await callerWith(['/home/jane/cv']);
    await expect(caller.workspace.create({ language: 'de' })).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: '/home/jane/cv', name: 'jane', readOnly: null },
    });
    expect(pickFolder).toHaveBeenCalledWith('create');
    await expect(caller.workspace.state()).resolves.toMatchObject({ status: 'open' });
  });

  it('pass a cancelled picker on', async () => {
    const { caller } = await callerWith();
    await expect(caller.workspace.open()).resolves.toEqual({ outcome: 'cancelled' });
  });

  it('open the demo and close it again', async () => {
    const { caller } = await callerWith();
    await expect(caller.workspace.openDemo()).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: DEMO_ROOT, demo: true },
    });
    await caller.workspace.close();
    await expect(caller.workspace.state()).resolves.toMatchObject({ status: 'none' });
  });

  it('say there is nothing to recreate or take over', async () => {
    const { caller } = await callerWith();
    await expect(caller.workspace.recreateManifest({ language: 'en' })).resolves.toEqual({
      outcome: 'nothing-to-do',
    });
    await expect(caller.workspace.takeOver()).resolves.toEqual({ outcome: 'nothing-to-do' });
  });

  it.each([
    ['a path', { language: 'en', path: '/etc' }],
    ['an unknown language', { language: 'fr' }],
    ['no input', undefined],
  ])('refuse %s for create as BAD_REQUEST, without showing the picker', async (_name, input) => {
    const { caller, pickFolder } = await callerWith(['/d']);
    const create = caller.workspace.create as (input: unknown) => Promise<unknown>;
    await expect(create(input)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(pickFolder).not.toHaveBeenCalled();
  });

  it('refuse a path for open as BAD_REQUEST', async () => {
    const { caller, pickFolder } = await callerWith(['/d']);
    const open = caller.workspace.open as (input: unknown) => Promise<unknown>;
    await expect(open({ path: '/etc' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(pickFolder).not.toHaveBeenCalled();
  });
});
