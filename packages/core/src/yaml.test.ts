import { describe, expect, it } from 'vitest';

import { parseYaml, stringifyYaml } from './yaml';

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
