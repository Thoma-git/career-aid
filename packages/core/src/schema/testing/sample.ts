// Fixed, valid values for tests that care about a few fields and need the rest to pass the schema.
import fc from 'fast-check';
import type { z } from 'zod';

import type { FileValue } from '../../repository/repository';
import { DATA_FILES, type DataFileKindName } from '../files';
import { arbitraryFor } from './arbitrary';

/** A fixed sample of `schema`, with `fields` laid over it and the result checked. */
export function sampleOf<S extends z.ZodType>(
  schema: S,
  fields: Record<string, unknown> = {},
): z.output<S> {
  const [base] = fc.sample(arbitraryFor(schema), { numRuns: 1, seed: 7 });
  return schema.parse({ ...(base as object), ...fields });
}

/** {@link sampleOf} for a data-file kind (one value; not the usage log's list of lines). */
export function sampleValue<K extends Exclude<DataFileKindName, 'usage'>>(
  kind: K,
  fields: Record<string, unknown> = {},
): FileValue<K> {
  return sampleOf(DATA_FILES[kind].schema, fields) as FileValue<K>;
}
