// How every DataFolder watch behaves, run against InMemoryPlatform (core) and NodePlatform
// (desktop main, with chokidar) so the in-memory double can't drift from the real thing.
import { describe, expect, it } from 'vitest';

import type { DataFolder, Watch, WatchEvent } from '../platform';

export interface WatchHarness {
  folder: DataFolder;
  /** Delete a folder and everything in it, as another program would. */
  removeTree: (path: string) => Promise<void>;
  /** Let `ms` milliseconds of real time pass (core has no timers of its own). */
  wait: (ms: number) => Promise<void>;
}

const TEMP = 'jobs/job.yaml.tmp-01ARZ3NDEKTSV4RRFFQ69G5FAV';

/** Wait until `done` holds, checking every 20 ms for up to 5 s (a real watch takes a moment). */
async function waitFor(wait: WatchHarness['wait'], done: () => boolean): Promise<void> {
  for (let i = 0; i < 250 && !done(); i++) await wait(20);
  expect(done()).toBe(true);
}

const has = (events: WatchEvent[], type: WatchEvent['type'], path: string) =>
  events.some((e) => e.type === type && e.path === path);

/** Register the shared watch tests. `open` returns an empty, existing folder for each test. */
export function describeWatchContract(name: string, open: () => Promise<WatchHarness>): void {
  describe(`${name}: watch contract`, () => {
    async function watching(): Promise<WatchHarness & { events: WatchEvent[]; watch: Watch }> {
      const harness = await open();
      const events: WatchEvent[] = [];
      const watch = await harness.folder.watch((event) => events.push(event));
      return { ...harness, events, watch };
    }

    it('reports a new file, an overwrite and a removal, with relative paths', async () => {
      const { folder, events, watch, wait } = await watching();
      await folder.mkdir('jobs');
      await folder.writeAtomic('jobs/job.yaml', 'a\n');
      await waitFor(wait, () => has(events, 'change', 'jobs/job.yaml'));
      events.length = 0;
      await folder.writeAtomic('jobs/job.yaml', 'b\n');
      await waitFor(wait, () => has(events, 'change', 'jobs/job.yaml'));
      await folder.removeIfUnchanged('jobs/job.yaml', 'b\n');
      await waitFor(wait, () => has(events, 'remove', 'jobs/job.yaml'));
      await watch.close();
    });

    it('reports a removed folder', async () => {
      const { folder, events, watch, removeTree, wait } = await watching();
      await folder.mkdir('jobs/a/posting');
      await folder.writeAtomic('jobs/a/job.yaml', 'a\n');
      await folder.writeAtomic('jobs/a/posting/text.md', 'a\n');
      await waitFor(wait, () => has(events, 'change', 'jobs/a/posting/text.md'));
      await removeTree('jobs/a');
      await waitFor(wait, () => has(events, 'remove-dir', 'jobs/a'));
      await watch.close();
    });

    it('reports the lock coming and going', async () => {
      const { folder, events, watch, wait } = await watching();
      await folder.createExclusive('.lock', '{}\n');
      await waitFor(wait, () => has(events, 'change', '.lock'));
      await folder.removeIfUnchanged('.lock', '{}\n');
      await waitFor(wait, () => has(events, 'remove', '.lock'));
      await watch.close();
    });

    it('never reports temp files, .git/, .backups/ or .quarantine/', async () => {
      const { folder, events, watch, wait } = await watching();
      await folder.mkdir('jobs');
      await folder.writeAtomic(TEMP, 'x\n');
      await folder.mkdir('.git');
      await folder.writeAtomic('.git/HEAD', 'x\n');
      await folder.mkdir('.backups');
      await folder.writeAtomic('.backups/a.zip', 'x\n');
      await folder.writeAtomic('jobs/job.yaml', 'x\n');
      // macOS (FSEvents) may report nothing for a file removed before its creation was seen.
      await waitFor(wait, () => has(events, 'change', 'jobs/job.yaml'));
      await folder.moveToQuarantine('jobs/job.yaml', '.quarantine/run/jobs/job.yaml');
      await folder.writeAtomic('marker.yaml', 'x\n');
      await waitFor(wait, () => has(events, 'change', 'marker.yaml'));
      await waitFor(wait, () => has(events, 'remove', 'jobs/job.yaml'));
      const paths = events.map((e) => e.path);
      expect(paths.filter((p) => /^\.(git|backups|quarantine)(\/|$)|\.tmp-/.test(p))).toEqual([]);
      await watch.close();
    });

    it('reports the watched folder itself going as "" ', async () => {
      const { events, watch, removeTree, wait } = await watching();
      await removeTree('');
      await waitFor(wait, () => has(events, 'remove-dir', ''));
      await watch.close();
    });

    it('reports nothing after close', async () => {
      const { folder, events, watch, wait } = await watching();
      await watch.close();
      await folder.writeAtomic('late.yaml', 'x\n');
      await wait(300);
      expect(events).toEqual([]);
    });
  });
}
