import fc from 'fast-check';
import { parse as parseWithYamlPackage } from 'yaml';
import { describe, expect, it } from 'vitest';

import { parseYaml, stringifyYaml } from '../yaml';
import { DATA_FILES, formatOf } from './files';
import { arbitraryFor } from './testing/arbitrary';

const kinds = Object.entries(DATA_FILES);
const yamlKinds = kinds.filter(([, kind]) => formatOf(kind.path) === 'yaml');
const jsonKinds = kinds.filter(([, kind]) => formatOf(kind.path) !== 'yaml');

describe('every data-file schema', () => {
  it.each(kinds)('%s accepts every generated value', (_, { schema }) => {
    fc.assert(
      fc.property(arbitraryFor(schema), (value) => {
        const result = schema.safeParse(value);
        expect(result.error?.issues).toBeUndefined();
      }),
      { numRuns: 50 },
    );
  });

  it.each(kinds)('%s refuses an unknown field (decision 0027)', (_, { schema }) => {
    fc.assert(
      fc.property(arbitraryFor(schema), (value) => {
        expect(schema.safeParse({ ...(value as object), unknownField: 1 }).success).toBe(false);
      }),
      // Strictness doesn't depend on the value; a few samples are enough.
      { numRuns: 5 },
    );
  });
});

// Decision 0026: the app reads with js-yaml and writes with yaml; both must agree on every file.
describe('YAML round trip', () => {
  it.each(yamlKinds)(
    '%s survives writing with yaml and reading with js-yaml and yaml',
    (_, { schema }) => {
      fc.assert(
        fc.property(arbitraryFor(schema), (value) => {
          const text = stringifyYaml(value);
          const read = parseYaml(text);
          expect(read).toEqual(value);
          expect(parseWithYamlPackage(text, { version: '1.2', schema: 'core' })).toEqual(read);
          expect(schema.safeParse(read).success).toBe(true);
        }),
        { numRuns: 50 },
      );
    },
  );
});

describe('JSON round trip', () => {
  it.each(jsonKinds)('%s survives JSON.stringify and JSON.parse', (_, { schema }) => {
    fc.assert(
      fc.property(arbitraryFor(schema), (value) => {
        expect(JSON.parse(JSON.stringify(value))).toEqual(value);
      }),
      { numRuns: 50 },
    );
  });
});
