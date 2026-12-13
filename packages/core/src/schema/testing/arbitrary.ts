// fast-check arbitraries derived from the Zod data schemas, for property tests. Shared types with
// patterns fast-check can't generate from (lookaheads, Unicode classes) have hand-written arbitraries;
// any other patterned string falls back to fc.stringMatching.
import fc from 'fast-check';
import type { z } from 'zod';

import {
  Currency,
  Email,
  HttpUrl,
  I18nText,
  Id,
  ISODate,
  ISODateTime,
  LANGS,
  LanguageTag,
  RelativePath,
  Sha256,
  Tag,
  Text,
} from '../shared';

const pad = (n: number) => String(n).padStart(2, '0');

const day = fc
  .date({
    min: new Date('1900-01-01T00:00:00Z'),
    max: new Date('2100-12-31T23:59:59Z'),
    noInvalidDate: true,
  })
  .map((d) => d.toISOString().slice(0, 10));

/** Full Unicode text with at least one non-space character. */
const text = fc
  .string({ unit: 'grapheme', minLength: 1, maxLength: 40 })
  .filter((s) => /\S/.test(s));

const word = fc.stringMatching(/^[a-z0-9äöüéè+#.-]{1,10}$/);

const known = new Map<z.ZodType, fc.Arbitrary<unknown>>([
  [Id, fc.ulid()],
  [
    ISODate,
    fc.oneof(
      day,
      day.map((d) => d.slice(0, 7)),
    ),
  ],
  [
    ISODateTime,
    fc
      .tuple(
        day,
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 59 }),
        fc.integer({ min: 0, max: 59 }),
        fc.constantFrom('Z', '+01:00', '+02:00', '-05:30'),
      )
      .map(([d, h, m, s, offset]) => `${d}T${pad(h)}:${pad(m)}:${pad(s)}${offset}`),
  ],
  [
    I18nText,
    fc
      .record(Object.fromEntries(LANGS.map((lang) => [lang, text])), { requiredKeys: [] })
      .filter((t) => Object.keys(t).length > 0),
  ],
  [Tag, fc.array(word, { minLength: 1, maxLength: 3 }).map((words) => words.join(' '))],
  [Text, text],
  [HttpUrl, fc.webUrl({ validSchemes: ['https', 'http'], withQueryParameters: true })],
  [Email, fc.emailAddress()],
  [Sha256, fc.stringMatching(/^[0-9a-f]{64}$/)],
  [
    RelativePath,
    fc
      .array(fc.stringMatching(/^[A-Za-z0-9_-][A-Za-z0-9 ._-]{0,11}$/), {
        minLength: 1,
        maxLength: 3,
      })
      .filter((parts) => parts.every((p) => p !== '.' && p !== '..'))
      .map((parts) => parts.join('/')),
  ],
  [Currency, fc.constantFrom('CHF', 'EUR', 'USD', 'GBP')],
  [LanguageTag, fc.constantFrom('de', 'en', 'fr', 'it', 'pt-BR', 'zh-Hant')],
]);

interface Check {
  check: string;
  value?: number;
  inclusive?: boolean;
  minimum?: number;
  format?: string;
  pattern?: RegExp;
}

// Zod 4 keeps a schema's definition on `_zod.def`; this reads only the parts our schemas use.
interface Def {
  type: string;
  checks?: Array<{ _zod: { def: Check } }>;
  shape?: Record<string, z.ZodType>;
  element?: z.ZodType;
  innerType?: z.ZodType;
  options?: z.ZodType[];
  entries?: Record<string, string>;
  values?: unknown[];
  format?: string;
}
const defOf = (schema: z.ZodType) => (schema as unknown as { _zod: { def: Def } })._zod.def;
const checksOf = (def: Def) => (def.checks ?? []).map((c) => c._zod.def);
function part<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Zod definition without ${what}`);
  return value;
}

/** An arbitrary of valid values for a Zod schema built from the types our data schemas use. */
export function arbitraryFor(schema: z.ZodType): fc.Arbitrary<unknown> {
  const hit = known.get(schema);
  if (hit) return hit;
  const def = defOf(schema);
  const checks = checksOf(def);
  switch (def.type) {
    case 'object': {
      const shape = def.shape ?? {};
      const required = Object.entries(shape)
        .filter(([, field]) => defOf(field).type !== 'optional')
        .map(([key]) => key);
      const parts = Object.fromEntries(
        Object.entries(shape).map(([key, field]) => [key, arbitraryFor(field)]),
      );
      const record = fc.record(parts, { requiredKeys: required });
      // A refined object (ordered min/max): keep only the values its checks accept.
      return checks.length > 0 ? record.filter((v) => schema.safeParse(v).success) : record;
    }
    case 'optional':
      return arbitraryFor(part(def.innerType, 'innerType'));
    case 'array': {
      const min = checks.find((c) => c.check === 'min_length')?.minimum ?? 0;
      return fc.array(arbitraryFor(part(def.element, 'element')), {
        minLength: min,
        maxLength: Math.max(min, 3),
      });
    }
    case 'union':
      return fc.oneof(...part(def.options, 'options').map(arbitraryFor));
    case 'enum':
      return fc.constantFrom(...Object.values(part(def.entries, 'entries')));
    case 'literal':
      return fc.constantFrom(...part(def.values, 'values'));
    case 'boolean':
      return fc.boolean();
    case 'number': {
      const min = checks.find((c) => c.check === 'greater_than')?.value ?? -1e9;
      const max = checks.find((c) => c.check === 'less_than')?.value ?? 1e9;
      const arb =
        def.format === 'safeint'
          ? fc.integer({ min, max })
          : fc.double({ min, max, noNaN: true, noDefaultInfinity: true });
      return arb.map((n) => (Object.is(n, -0) ? 0 : n));
    }
    case 'string': {
      const pattern = checks.find((c) => c.format === 'regex')?.pattern;
      if (pattern) return fc.stringMatching(pattern);
      if (checks.length > 0)
        throw new Error(`No arbitrary for a string with ${String(checks[0]?.check)}`);
      return fc.string({ unit: 'grapheme', maxLength: 60 });
    }
    default:
      throw new Error(`No arbitrary for Zod type "${def.type}"`);
  }
}
