import { describe, expect, it } from 'vitest';

import { jsonSchemas } from './json-schema';

// The committed files in docs/schema/ must match the Zod schemas. `pnpm schema` rewrites them;
// in CI a difference fails the test (decision 0027).
const schemas = jsonSchemas();

describe('JSON Schemas in docs/schema/', () => {
  it.each(Object.entries(schemas))('%s is up to date', async (file, schema) => {
    await expect(`${JSON.stringify(schema, null, 2)}\n`).toMatchFileSnapshot(
      `../../../../docs/schema/${file}`,
    );
  });

  it('marks every object as closed to unknown fields', () => {
    const open: string[] = [];
    const walk = (node: unknown, path: string): void => {
      if (node === null || typeof node !== 'object') return;
      const record = node as Record<string, unknown>;
      if (record['type'] === 'object' && record['additionalProperties'] !== false) open.push(path);
      for (const [key, child] of Object.entries(record)) walk(child, `${path}/${key}`);
    };
    for (const [file, schema] of Object.entries(schemas)) walk(schema, file);
    expect(open).toEqual([]);
  });
});
