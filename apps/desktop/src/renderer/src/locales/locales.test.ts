// The translation files (spec §15, voice-and-copy.md): Swiss German, and both languages complete.
// i18next-cli's extract --ci (in pnpm lint) checks that the files and the code use the same keys.
import { describe, expect, it } from 'vitest';

import de from './de.json';
import en from './en.json';

type Tree = { [key: string]: string | Tree };

/** Every key path with its text: { 'nav.home': 'Home', … }. */
function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix + key;
    if (typeof value === 'string') entries.set(path, value);
    else for (const entry of flatten(value, `${path}.`)) entries.set(...entry);
  }
  return entries;
}

const placeholders = (text: string) => [...text.matchAll(/\{\{[^}]+\}\}/g)].map(String).sort();

const files = { de: flatten(de), en: flatten(en) };

describe('translation files', () => {
  it('German uses Swiss "ss", never "ß"', () => {
    const withEszett = [...files.de].filter(([, text]) => text.includes('ß')).map(([key]) => key);
    expect(withEszett).toEqual([]);
  });

  it('have the same keys', () => {
    expect([...files.de.keys()].sort()).toEqual([...files.en.keys()].sort());
  });

  it.each(Object.entries(files))('%s has no empty text', (_, entries) => {
    const empty = [...entries].filter(([, text]) => text.trim() === '').map(([key]) => key);
    expect(empty).toEqual([]);
  });

  it('use the same placeholders in both languages', () => {
    for (const [key, text] of files.en) {
      expect(placeholders(files.de.get(key) ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('follow the voice: no exclamation marks', () => {
    const shouting = [...files.de, ...files.en].filter(([, text]) => text.includes('!'));
    expect(shouting).toEqual([]);
  });
});
