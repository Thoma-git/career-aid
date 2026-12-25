// Unsaved text outside the reach of the router (decision 0046): opening another workspace replaces
// the page without a navigation to stop, so whoever does that asks here first.
type LeaveCheck = () => Promise<boolean>;

let current: LeaveCheck | null = null;

/** The page's check while it may hold unsaved text; returns the removal. */
export function setLeaveCheck(check: LeaveCheck): () => void {
  current = check;
  return () => {
    if (current === check) current = null;
  };
}

/** Whether the page may go: its text is saved, or the person said to discard it. */
export const mayLeavePage = (): Promise<boolean> => current?.() ?? Promise.resolve(true);
