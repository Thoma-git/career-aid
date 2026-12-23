import type { OpenFolderState, RepairIssue } from '@career-aid/core';
import { describe, expect, it } from 'vitest';

import { feedbackFor, fieldPath, issueTotal, repairListKey, shownActions } from './repair';

const open = (issues: OpenFolderState['issues']): OpenFolderState => ({
  status: 'open',
  root: '/home/jane/career-aid',
  name: 'Jane Doe',
  demo: false,
  readOnly: null,
  issues,
  accent: 'indigo',
  syncNote: null,
});

describe('issueTotal', () => {
  it('adds files, references and conflict copies', () => {
    expect(issueTotal(open({ files: 1, references: 2, conflicts: 3 }))).toBe(6);
  });

  it('is 0 with no folder open or no state yet', () => {
    expect(issueTotal({ status: 'none', lastFolder: null })).toBe(0);
    expect(issueTotal(undefined)).toBe(0);
  });
});

describe('repairListKey', () => {
  const folder = open({ files: 1, references: 0, conflicts: 0 });

  it('changes with the folder and with read-only, never with the counts', () => {
    const key = repairListKey(folder);
    expect(repairListKey({ ...folder, root: '/home/jane/other' })).not.toEqual(key);
    expect(
      repairListKey({ ...folder, readOnly: { kind: 'newer-schema', found: 99, supported: 1 } }),
    ).not.toEqual(key);
    expect(repairListKey({ ...folder, issues: { files: 0, references: 0, conflicts: 0 } })).toEqual(
      key,
    );
  });
});

describe('fieldPath', () => {
  it('writes keys with dots and list positions in brackets', () => {
    expect(fieldPath(['rounds', 2, 'date'])).toBe('rounds[2].date');
    expect(fieldPath(['niceToHave'])).toBe('niceToHave');
    expect(fieldPath([0, 'id'])).toBe('[0].id');
  });

  it('is empty for the whole file', () => {
    expect(fieldPath([])).toBe('');
  });
});

describe('shownActions', () => {
  const base = { id: 'x', path: 'applications/a/application.yaml' };

  it('puts the suggested fix first and keeps the rest in their order', () => {
    const issue: RepairIssue = {
      ...base,
      kind: 'id-mismatch',
      fileId: 'a',
      folderId: 'b',
      actions: ['open', 'show', 'revalidate', 'apply-fix', 'discard'],
    };
    expect(shownActions(issue)).toEqual(['apply-fix', 'open', 'show', 'revalidate', 'discard']);
  });

  it('drops restore where the suggested fix is that same restore (a missing job)', () => {
    const issue: RepairIssue = {
      ...base,
      kind: 'missing-job',
      jobId: 'j',
      actions: ['apply-fix', 'restore', 'open', 'show', 'revalidate', 'discard'],
    };
    expect(shownActions(issue)).toEqual(['apply-fix', 'open', 'show', 'revalidate', 'discard']);
  });

  it('keeps restore when no suggested fix is offered (read-only folder)', () => {
    const issue: RepairIssue = {
      ...base,
      kind: 'missing-job',
      jobId: 'j',
      actions: ['restore', 'open'],
    };
    expect(shownActions(issue)).toEqual(['restore', 'open']);
  });
});

describe('feedbackFor', () => {
  it('says on the page what a resolving action did', () => {
    expect(feedbackFor('apply-fix', 'applied')).toEqual({ where: 'page', what: 'fixed' });
    expect(feedbackFor('restore', 'applied')).toEqual({ where: 'page', what: 'restored' });
    expect(feedbackFor('revalidate', 'applied')).toEqual({ where: 'page', what: 'putBack' });
    expect(feedbackFor('discard', 'discarded')).toEqual({ where: 'page', what: 'discarded' });
    expect(feedbackFor('revalidate', 'checked')).toEqual({ where: 'page', what: 'checked' });
    expect(feedbackFor('revalidate-all', 'checked')).toEqual({ where: 'page', what: 'checked' });
  });

  it('says on the page when the issue had changed or gone', () => {
    expect(feedbackFor('apply-fix', 'stale')).toEqual({ where: 'page', what: 'changed' });
    expect(feedbackFor('restore', 'not-found')).toEqual({ where: 'page', what: 'changed' });
  });

  it.each([
    ['no-source', 'noSource'],
    ['blocked', 'blocked'],
    ['still-invalid', 'stillInvalid'],
    ['reveal-failed', 'revealFailed'],
    ['not-allowed', 'notAllowed'],
  ] as const)('keeps %s on the issue card', (outcome, what) => {
    expect(feedbackFor('restore', outcome)).toEqual({ where: 'card', what });
  });

  it('says nothing after opening a file, and leaves for the welcome screen when closed', () => {
    expect(feedbackFor('open', 'revealed')).toBeNull();
    expect(feedbackFor('revalidate-all', 'closed')).toEqual({ where: 'closed' });
  });
});
