// The criteria service (spec §6 "Criteria wizard", decision 0048): what the person is looking for,
// `profile/criteria.yaml`. One record without ids, so a save sends all of it; the writer keeps the
// file's comments.
import { z } from 'zod';

import { deepEqual } from '../json';
import { createSerial } from '../platform/serial';
import { pathFor } from '../repository/paths';
import { RepositoryError, type Repository } from '../repository/repository';
import { Criteria } from '../schema/criteria';
import type { ProfileTarget } from './service';

export const CriteriaRefusal = z.enum([
  /** No data folder is open. */
  'no-folder',
  /** The folder is open read-only. */
  'read-only',
  /** `criteria.yaml` can't be parsed or doesn't fit the schema: the Repair Center has it. */
  'unreadable',
]);
export type CriteriaRefusal = z.infer<typeof CriteriaRefusal>;

export const CriteriaReadResult = z.discriminatedUnion('outcome', [
  /** `criteria` is null while the folder has none yet. */
  z.strictObject({ outcome: z.literal('loaded'), criteria: Criteria.nullable() }),
  z.strictObject({
    outcome: z.literal('refused'),
    code: CriteriaRefusal.extract(['no-folder', 'unreadable']),
  }),
]);
export type CriteriaReadResult = z.infer<typeof CriteriaReadResult>;

export const CriteriaSaveResult = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('saved'), criteria: Criteria }),
  /** The file holds the same already, so nothing was written. */
  z.strictObject({ outcome: z.literal('unchanged'), criteria: Criteria }),
  z.strictObject({ outcome: z.literal('refused'), code: CriteriaRefusal }),
]);
export type CriteriaSaveResult = z.infer<typeof CriteriaSaveResult>;

export interface CriteriaService {
  get(): Promise<CriteriaReadResult>;
  save(criteria: Criteria): Promise<CriteriaSaveResult>;
}

export interface FileServiceDeps {
  /** The open folder; null when none is open. Asked again for every call. */
  target: () => ProfileTarget | null;
  /** Runs each call in the caller's queue (the session's), so a folder can't close mid-save. */
  queue?: <T>(work: () => Promise<T>) => Promise<T>;
}

const PATH = pathFor('criteria', {});

export function createCriteriaService({
  target,
  queue = createSerial(),
}: FileServiceDeps): CriteriaService {
  return {
    get: () =>
      queue(async () => {
        const open = target();
        if (!open) return { outcome: 'refused', code: 'no-folder' };
        const read = await readCriteria(open.repository);
        return read === 'unreadable'
          ? { outcome: 'refused', code: 'unreadable' }
          : { outcome: 'loaded', criteria: read };
      }),

    save: (criteria) =>
      queue(async () => {
        const open = target();
        if (!open) return { outcome: 'refused', code: 'no-folder' };
        if (!open.writable) return { outcome: 'refused', code: 'read-only' };
        const before = await readCriteria(open.repository);
        // A broken file is never overwritten.
        if (before === 'unreadable') return { outcome: 'refused', code: 'unreadable' };
        if (deepEqual(before, criteria)) return { outcome: 'unchanged', criteria };
        await open.repository.write('criteria', {}, criteria);
        open.history.noteSave({ path: PATH, action: before === null ? 'created' : 'updated' });
        return { outcome: 'saved', criteria };
      }),
  };
}

/** The criteria, null if there are none, or `unreadable` if they can't be parsed or checked. */
async function readCriteria(repository: Repository): Promise<Criteria | null | 'unreadable'> {
  try {
    return await repository.read('criteria', {});
  } catch (error) {
    if (!(error instanceof RepositoryError)) throw error;
    return error.code === 'not-found' ? null : 'unreadable';
  }
}
