import type { OpenFolderState } from '@career-aid/core';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/trpc', () => ({ trpc: {} }));

const { applyResult, bannerFor, pageAfterOpen, workspaceStateQuery } = await import('./workspace');
const { repairListQuery } = await import('./repair');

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
});

describe('applyResult', () => {
  it('stores the opened folder as the state', async () => {
    const client = new QueryClient();
    const state = open();
    await applyResult(client, { outcome: 'opened', state, warnings: [] });
    expect(client.getQueryData(workspaceStateQuery.queryKey)).toEqual(state);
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

  it.each([
    ['opened', { outcome: 'opened', state: open(), warnings: [] }],
    ['still-locked', { outcome: 'still-locked', reason: { kind: 'held-here', holder } }],
    ['nothing-to-do', { outcome: 'nothing-to-do' }],
  ] as const)(
    "drops the cached repair list after %s: it may be another folder's, or read-only",
    async (_name, result) => {
      const client = new QueryClient();
      client.setQueryData(repairListQuery.queryKey, { issues: [], readOnly: true });
      await applyResult(client, result);
      expect(client.getQueryData(repairListQuery.queryKey)).toBeUndefined();
    },
  );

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
