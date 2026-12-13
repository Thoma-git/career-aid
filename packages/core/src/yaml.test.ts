import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseYaml, stringifyYaml, updateYaml } from './yaml';

describe('parseYaml (js-yaml, core schema)', () => {
  it('keeps dates and YAML 1.1 booleans as strings, and reads 0123 as decimal', () => {
    expect(parseYaml('a: 2026-12-04\nb: yes\nc: on\nd: 0123\ne: 2026-12\n')).toEqual({
      a: '2026-12-04',
      b: 'yes',
      c: 'on',
      d: 123,
      e: '2026-12',
    });
  });

  it('refuses duplicate keys and a second document', () => {
    expect(() => parseYaml('a: 1\na: 2\n')).toThrow();
    expect(() => parseYaml('a: 1\n---\nb: 2\n')).toThrow();
  });

  it('refuses YAML 1.1 tags outside the core schema', () => {
    expect(() => parseYaml('a: !!binary aGVsbG8=\n')).toThrow();
  });
});

describe('stringifyYaml (yaml) read back by parseYaml', () => {
  it.each([
    'yes',
    'No',
    'on',
    'null',
    '~',
    '',
    ' leading and trailing ',
    '2026-12-04',
    '2026-12',
    '0123',
    '0x1F',
    '1e3',
    '-0',
    '.inf',
    '# not a comment',
    'key: value',
    '- item',
    'line one\nline two\n',
    'tab\tinside',
    'it\'s "quoted"',
    'Zürich – Grüezi 👋',
    '\u0000\u0007\u001b',
  ])('keeps the string %j', (value) => {
    expect(parseYaml(stringifyYaml({ value }))).toEqual({ value });
  });

  it('keeps numbers, booleans, nesting and key order', () => {
    const value = { z: 1.5, a: [true, false, 0, -3], m: { nested: { deep: 'x' } } };
    const text = stringifyYaml(value);
    expect(parseYaml(text)).toEqual(value);
    expect(Object.keys(parseYaml(text) as object)).toEqual(['z', 'a', 'm']);
  });

  it('writes LF line endings and never folds long lines', () => {
    const long = 'word '.repeat(60).trim();
    const text = stringifyYaml({ long, other: 'x' });
    expect(text).not.toContain('\r');
    expect(text.split('\n')[0]).toBe(`long: ${long}`);
  });
});

// Decision 0026: an edit parses the existing file and changes only what changed, so comments and
// key order the user wrote by hand survive.
describe('updateYaml', () => {
  const json = fc.letrec((tie) => ({
    value: fc.oneof(
      { depthSize: 'small' },
      fc.string(),
      fc.integer(),
      fc.double({ noNaN: true, noDefaultInfinity: true }).filter((n) => !Object.is(n, -0)),
      fc.boolean(),
      fc.constant(null),
      fc.array(tie('value'), { maxLength: 4 }),
      fc.dictionary(fc.string({ minLength: 1, maxLength: 6 }), tie('value'), { maxKeys: 4 }),
    ),
  })).value;

  it('always reads back as the new value', () => {
    fc.assert(
      fc.property(json, json, (before, after) => {
        expect(parseYaml(updateYaml(stringifyYaml(before), after))).toEqual(after);
      }),
      { numRuns: 300 },
    );
  });

  it('keeps comments and key order on what did not change', () => {
    const before = [
      '# My profile, edited by hand',
      'name: Jane Doe # the name on every CV',
      'skills:',
      '  # strongest first',
      '  - TypeScript',
      '  - Rust',
      'city: London',
      '',
    ].join('\n');
    const after = updateYaml(before, {
      city: 'Bristol',
      name: 'Jane Doe',
      skills: ['TypeScript', 'Go', 'Zig'],
      new: true,
    });
    expect(after).toBe(
      [
        '# My profile, edited by hand',
        'name: Jane Doe # the name on every CV',
        'skills:',
        '  # strongest first',
        '  - TypeScript',
        '  - Go',
        '  - Zig',
        'city: Bristol',
        'new: true',
        '',
      ].join('\n'),
    );
  });

  it('keeps the comments on keys the core schema reads as numbers or booleans', () => {
    const text = '2024: notes # first year\ntrue: yes\n';
    expect(updateYaml(text, { '2024': 'notes', true: 'yes' })).toBe(text);
  });

  it('drops removed keys and list items', () => {
    const after = updateYaml('a: 1 # gone\nb: [1, 2, 3]\n', { b: [1] });
    expect(parseYaml(after)).toEqual({ b: [1] });
    expect(after).not.toContain('gone');
  });

  it('writes a fresh document for an empty file', () => {
    expect(updateYaml('', { a: 1 })).toBe('a: 1\n');
  });

  it('refuses a file that is not valid YAML instead of overwriting it', () => {
    expect(() => updateYaml('a: [1\n', { a: 1 })).toThrow();
    expect(() => updateYaml('a: 1\na: 2\n', { a: 1 })).toThrow();
    expect(() => updateYaml('a: 1\n---\nb: 2\n', { a: 1 })).toThrow();
  });
});
