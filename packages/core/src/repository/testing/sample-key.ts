// A valid key for any data-file kind, for tests.
import type { DataFileKindName } from '../../schema/files';
import { type FileKey, templateOf } from '../paths';

export const SAMPLE_ID = '01JF0000000000000000000000';

/** Fills each placeholder of the kind's path: `id` for ids, fixed dates for the others. */
export function sampleKey<K extends DataFileKindName>(kind: K, id = SAMPLE_ID): FileKey<K> {
  const sample = (name: string) =>
    name === 'yyyy-mm-dd' ? '2026-12-13' : name === 'yyyy-mm' ? '2026-12' : id;
  return Object.fromEntries(
    templateOf(kind).names.map((name) => [name, sample(name)]),
  ) as FileKey<K>;
}
