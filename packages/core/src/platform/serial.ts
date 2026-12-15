/**
 * A queue that runs each piece of work after every one started before it, whether those
 * succeeded or not: operations on one data folder that must not overlap.
 */
export function createSerial(): <T>(work: () => Promise<T>) => Promise<T> {
  let queue: Promise<unknown> = Promise.resolve();
  return (work) => {
    const run = queue.then(work, work);
    queue = run.catch(() => undefined);
    return run;
  };
}
