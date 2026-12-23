// The Repair Center as the renderer sees it (spec §4, decision 0043): the issue list, the count
// in the sidebar, which buttons an issue shows, and where the result of an action is said.
import type { RepairAction, RepairIssue, RepairOutcome, SessionState } from '@career-aid/core';
import { queryOptions } from '@tanstack/react-query';

import { trpc } from '@/trpc';

export const repairListQuery = queryOptions({
  queryKey: ['repair', 'list'],
  queryFn: () => trpc.repair.list.query(),
});

/** The issues the open folder has, for the sidebar's count; 0 with no folder open. */
export function issueTotal(state: SessionState | undefined): number {
  if (state?.status !== 'open') return 0;
  const { files, references, conflicts } = state.issues;
  return files + references + conflicts;
}

/** A field as keys and list positions, written as people read it: `rounds[2].date`. */
export function fieldPath(path: readonly (string | number)[]): string {
  return path
    .map((part, index) =>
      typeof part === 'number' ? `[${String(part)}]` : index === 0 ? part : `.${part}`,
    )
    .join('');
}

/**
 * The buttons an issue shows, in order: the suggested fix first. A missing job's fix restores the
 * newest copy, which is what Restore from backup does without a source picker, so only the fix shows.
 */
export function shownActions(issue: RepairIssue): RepairAction[] {
  const hasFix = issue.actions.includes('apply-fix');
  const rest = issue.actions.filter(
    (action) =>
      action !== 'apply-fix' && !(hasFix && issue.kind === 'missing-job' && action === 'restore'),
  );
  return hasFix ? ['apply-fix', ...rest] : rest;
}

/** What the page did: an issue's action, or Revalidate all in the header. */
export type PageAction = RepairAction | 'revalidate-all';

export type Feedback =
  /** One status line at the top of the page, with the issues left. */
  | {
      where: 'page';
      what: 'fixed' | 'restored' | 'putBack' | 'discarded' | 'checked' | 'changed';
    }
  /** A line on the issue's card: the issue is still there. */
  | {
      where: 'card';
      what: 'noSource' | 'blocked' | 'stillInvalid' | 'revealFailed' | 'notAllowed';
    }
  /** The folder no longer opens and was closed: the welcome screen says why. */
  | { where: 'closed' };

/** Where and how an action's result is said (owner's choice, 2026-12-23); null for nothing. */
export function feedbackFor(action: PageAction, outcome: RepairOutcome): Feedback | null {
  switch (outcome) {
    case 'applied':
      return {
        where: 'page',
        what: action === 'restore' ? 'restored' : action === 'revalidate' ? 'putBack' : 'fixed',
      };
    case 'discarded':
      return { where: 'page', what: 'discarded' };
    case 'checked':
      return { where: 'page', what: 'checked' };
    case 'stale':
    case 'not-found':
      return { where: 'page', what: 'changed' };
    case 'no-source':
      return { where: 'card', what: 'noSource' };
    case 'blocked':
      return { where: 'card', what: 'blocked' };
    case 'still-invalid':
      return { where: 'card', what: 'stillInvalid' };
    case 'reveal-failed':
      return { where: 'card', what: 'revealFailed' };
    case 'not-allowed':
      return { where: 'card', what: 'notAllowed' };
    case 'revealed':
      return null;
    case 'closed':
      return { where: 'closed' };
  }
}
