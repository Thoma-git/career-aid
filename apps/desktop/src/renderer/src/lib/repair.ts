// The Repair Center as the renderer sees it (spec §4, decision 0043): the issue list, the count
// in the sidebar, which buttons an issue shows, and where the result of an action is said.
// Pure, so its tests and the sidebar need no tRPC; the query itself lives in the route.
import type {
  OpenFolderState,
  RepairAction,
  RepairIssue,
  RepairOutcome,
  SessionState,
} from '@career-aid/core';

/**
 * The cache key of a folder's issue list. It names the folder and whether it is read-only, so a
 * new open or a take-over never shows another folder's issues, or the read-only actions, from the cache.
 */
export function repairListKey(folder: OpenFolderState) {
  return ['repair', 'list', folder.root, folder.readOnly !== null] as const;
}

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
 * Remove that rule when Restore gets its source picker.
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

/** One status line at the top of the page, with the issues left. */
export type PageFeedback = 'fixed' | 'restored' | 'putBack' | 'discarded' | 'checked' | 'changed';

/** A line on the issue's card: the issue is still there. `failed`: the call itself failed. */
export type CardFeedback =
  'noSource' | 'blocked' | 'stillInvalid' | 'revealFailed' | 'notAllowed' | 'failed';

export type Feedback =
  | { where: 'page'; what: PageFeedback }
  | { where: 'card'; what: Exclude<CardFeedback, 'failed'> }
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
