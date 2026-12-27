import type { OpenFolderState } from '@career-aid/core';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/trpc', () => ({ trpc: {} }));

const {
  applyResult,
  bannerFor,
  knownWorkspacesQuery,
  middleTruncate,
  pageAfterOpen,
  staleAfter,
  workspaceName,
  workspaceStateQuery,
} = await import('./workspace');

const holder = {
  app: 'career-aid' as const,
  pid: 42,
  hostname: 'laptop',
  startedAt: '2026-12-19T10:00:00Z',
};

function open(overrides: Partial<OpenFolderState> = {}): OpenFolderState {
  return {
    status: 'open',
    root: '/home/jane/career-aid',
    name: 'Jane Doe',
    demo: false,
    readOnly: null,
    issues: { files: 0, references: 0, conflicts: 0 },
    accent: 'indigo',
    syncNote: null,
    ...overrides,
  };
}

describe('pageAfterOpen', () => {
  it('goes Home when nothing needs a look', () => {
    expect(pageAfterOpen(open())).toBe('/');
  });

  it.each([
    [{ files: 1, references: 0, conflicts: 0 }],
    [{ files: 0, references: 2, conflicts: 0 }],
    [{ files: 0, references: 0, conflicts: 1 }],
  ])('goes to the Repair Center with issues %j', (issues) => {
    expect(pageAfterOpen(open({ issues }))).toBe('/repair');
  });
});

describe('bannerFor', () => {
  it('shows none while nothing is open or the folder is writable', () => {
    expect(bannerFor(undefined)).toBeNull();
    expect(bannerFor({ status: 'none', lastFolder: null })).toBeNull();
    expect(bannerFor(open())).toBeNull();
  });

  it('shows the demo banner for the example data', () => {
    expect(bannerFor(open({ demo: true }))).toEqual({ kind: 'demo' });
  });

  it('gives the read-only reason, before the demo banner', () => {
    const held = { kind: 'held-elsewhere', holder } as const;
    expect(bannerFor(open({ demo: true, readOnly: held }))).toEqual(held);
    const newer = { kind: 'newer-schema', found: 3, supported: 1 } as const;
    expect(bannerFor(open({ readOnly: newer }))).toEqual(newer);
  });

  it('shows the sync note last, until it is dismissed', () => {
    expect(bannerFor(open({ syncNote: 'dropbox' }))).toEqual({ kind: 'sync', service: 'dropbox' });
    const held = { kind: 'held-here', holder } as const;
    expect(bannerFor(open({ syncNote: 'dropbox', readOnly: held }))).toEqual(held);
  });
});

describe('workspaceName', () => {
  it('is the manifest name, or else the folder name', () => {
    expect(workspaceName(open())).toBe('Jane Doe');
    expect(workspaceName(open({ name: null, root: '/home/jane/cv-2027/' }))).toBe('cv-2027');
    expect(workspaceName(open({ name: null, root: 'C:\\Users\\jane\\cv' }))).toBe('cv');
  });
});

describe('middleTruncate', () => {
  it('keeps a short path whole', () => {
    expect(middleTruncate('/home/jane/cv', 20)).toBe('/home/jane/cv');
  });

  it('keeps both ends of a long one', () => {
    expect(middleTruncate('/home/jane/Documents/Applications/career-aid', 20)).toBe(
      '/home/jane…areer-aid',
    );
  });
});

describe('staleAfter', () => {
  it('names what each change signal makes stale; data means everything', () => {
    expect(staleAfter('state')).toEqual([workspaceStateQuery.queryKey]);
    expect(staleAfter('issues')).toEqual([
      workspaceStateQuery.queryKey,
      ['repair'],
      ['profile'],
      ['criteria'],
    ]);
    expect(staleAfter('data')).toBeNull();
  });
});

describe('applyResult', () => {
  it('stores the opened folder as the state', async () => {
    const client = new QueryClient();
    const state = open();
    await applyResult(client, { outcome: 'opened', state, warnings: [] });
    expect(client.getQueryData(workspaceStateQuery.queryKey)).toEqual(state);
  });

  it('drops the cached data of the folder it replaced, and asks for the known list again', async () => {
    const client = new QueryClient();
    client.setQueryData(workspaceStateQuery.queryKey, open());
    client.setQueryData(['repair', 'list', '/home/jane/career-aid', false], { issues: [] });
    client.setQueryData(knownWorkspacesQuery.queryKey, []);
    const next = open({ root: '/home/jane/friend', name: 'Max Muster' });
    await applyResult(client, { outcome: 'opened', state: next, warnings: [] });
    expect(client.getQueryData(workspaceStateQuery.queryKey)).toEqual(next);
    expect(client.getQueryData(['repair', 'list', '/home/jane/career-aid', false])).toBeUndefined();
    expect(client.getQueryState(knownWorkspacesQuery.queryKey)?.isInvalidated).toBe(true);
  });

  it('drops the cached data of a folder that closed before the next one opened', async () => {
    const client = new QueryClient();
    client.setQueryData(workspaceStateQuery.queryKey, { status: 'none', lastFolder: null });
    client.setQueryData(['repair', 'list', '/home/jane/career-aid', false], { issues: [] });
    client.setQueryData(['system', 'info'], { version: '1' });
    await applyResult(client, { outcome: 'opened', state: open(), warnings: [] });
    expect(client.getQueryData(['repair', 'list', '/home/jane/career-aid', false])).toBeUndefined();
    expect(client.getQueryData(['system', 'info'])).toEqual({ version: '1' });
  });

  it('keeps the cached data when the same folder opened again', async () => {
    const client = new QueryClient();
    client.setQueryData(workspaceStateQuery.queryKey, open());
    client.setQueryData(['repair', 'list', '/home/jane/career-aid', false], { issues: [] });
    await applyResult(client, { outcome: 'opened', state: open(), warnings: [] });
    expect(client.getQueryData(['repair', 'list', '/home/jane/career-aid', false])).toEqual({
      issues: [],
    });
  });

  it('asks again when a take-over found the lock changed', async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await applyResult(client, {
      outcome: 'still-locked',
      reason: { kind: 'held-here', holder },
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: workspaceStateQuery.queryKey });
  });

  it('leaves the state alone for a result that opened nothing', async () => {
    const client = new QueryClient();
    client.setQueryData(workspaceStateQuery.queryKey, { status: 'none', lastFolder: null });
    await applyResult(client, { outcome: 'cancelled' });
    expect(client.getQueryData(workspaceStateQuery.queryKey)).toEqual({
      status: 'none',
      lastFolder: null,
    });
  });
});
