// The workspace procedures (decision 0041): each one reaches the session, the outputs pass their
// schemas, and no input can carry a path.
import { describe, expect, it } from 'vitest';

import type { WorkspaceChange } from '@career-aid/core';

import { createAppRouter } from './router';
import { DEMO_ROOT, testDeps, testWorkspace } from './test-workspace';
import { changesOf } from './workspace';

async function callerWith(picks: (string | null)[] = []) {
  const workspace = await testWorkspace(picks);
  const caller = createAppRouter(testDeps(workspace.session)).createCaller({});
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
    await expect(caller.workspace.takeOver({ target: 'open' })).resolves.toEqual({
      outcome: 'nothing-to-do',
    });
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

  it('list known folders, switch to one and forget the other', async () => {
    const { caller, platform, showFolder } = await callerWith(['/home/jane/a', '/home/jane/b']);
    await caller.workspace.create({ language: 'en' });
    platform.advance(1_000);
    await caller.workspace.create({ language: 'en' });
    await expect(caller.workspace.known()).resolves.toMatchObject([
      { path: '/home/jane/b', accent: 'teal', open: true },
      { path: '/home/jane/a', accent: 'indigo', open: false },
    ]);
    await expect(caller.workspace.switchTo({ path: '/home/jane/a' })).resolves.toMatchObject({
      outcome: 'opened',
      state: { root: '/home/jane/a' },
    });
    await expect(caller.workspace.show({ path: '/home/jane/b' })).resolves.toBe('shown');
    expect(showFolder).toHaveBeenCalledWith('/home/jane/b');
    await expect(caller.workspace.show({ path: '/etc' })).resolves.toBe('not-known');
    await expect(caller.workspace.forget({ path: '/home/jane/a' })).resolves.toBe('is-open');
    await expect(caller.workspace.forget({ path: '/home/jane/b' })).resolves.toBe('forgotten');
    await expect(caller.workspace.switchTo({ path: '/etc' })).resolves.toEqual({
      outcome: 'not-known',
    });
    await caller.workspace.dismissSyncNote();
  });

  it.each([
    ['an empty path', { path: '' }],
    ['an extra key', { path: '/home/jane/a', open: true }],
    ['no input', undefined],
  ])('refuse %s for switchTo, forget and show as BAD_REQUEST', async (_name, input) => {
    const { caller } = await callerWith();
    const { switchTo, forget, show } = caller.workspace as unknown as Record<
      'switchTo' | 'forget' | 'show',
      (input: unknown) => Promise<unknown>
    >;
    await expect(switchTo(input)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(forget(input)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(show(input)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('changesOf', () => {
  /** A session stand-in whose changes the test sends. */
  function source() {
    const listeners = new Set<(change: WorkspaceChange) => void>();
    return {
      onChange: (listener: (change: WorkspaceChange) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      send: (changed: WorkspaceChange['changed']) => {
        for (const listener of listeners) listener({ changed });
      },
      listening: () => listeners.size,
    };
  }

  it('yields each change, a burst of the same one once, and stops listening on abort', async () => {
    const session = source();
    const abort = new AbortController();
    const changes = changesOf(session, abort.signal)[Symbol.asyncIterator]();
    const first = changes.next();
    session.send('issues');
    await expect(first).resolves.toEqual({ done: false, value: { changed: 'issues' } });
    session.send('data');
    session.send('data');
    session.send('state');
    await expect(changes.next()).resolves.toEqual({ done: false, value: { changed: 'data' } });
    await expect(changes.next()).resolves.toEqual({ done: false, value: { changed: 'state' } });
    const waiting = changes.next();
    abort.abort();
    await expect(waiting).resolves.toEqual({ done: true, value: undefined });
    expect(session.listening()).toBe(0);
  });
});
