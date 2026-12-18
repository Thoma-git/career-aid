// One fixed, valid value per data-file kind, with chosen fields replaced: for tests that care about
// a few fields and need the rest to pass the schema.
import fc from 'fast-check';

import type { FileValue } from '../../repository/repository';
import { Contact } from '../../schema/contact';
import { DATA_FILES, type DataFileKindName } from '../../schema/files';
import { arbitraryFor } from '../../schema/testing/arbitrary';

type Single<K extends DataFileKindName> = Exclude<FileValue<K>, unknown[]>;

/** A fixed sample of `kind`, with `fields` laid over it and the result checked against the schema. */
export function sampleValue<K extends Exclude<DataFileKindName, 'usage'>>(
  kind: K,
  fields: Record<string, unknown> = {},
): Single<K> {
  const schema = DATA_FILES[kind].schema;
  const [base] = fc.sample(arbitraryFor(schema), { numRuns: 1, seed: 7 });
  return schema.parse({ ...(base as object), ...fields }) as Single<K>;
}

/** A fixed, valid contact with `fields` laid over it. */
export function sampleContact(fields: Partial<Contact> = {}): Contact {
  const [base] = fc.sample(arbitraryFor(Contact), { numRuns: 1, seed: 7 });
  return Contact.parse({ ...(base as object), ...fields });
}
