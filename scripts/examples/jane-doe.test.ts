import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LANGS, LAYOUT_DIRS, MasterProfile, dataKindOf, parseYaml } from '@career-aid/core';
import { describe, expect, it } from 'vitest';

// The fictional example folder must stay valid as the schemas grow (roadmap: milestone gate 4).
// Every data file is checked against its schema by the app's own validation on open, in
// apps/desktop/src/main/platform/open-folder.test.ts; this file checks what that one can't: no
// file the app would skip, and what Jane's data must say (spec §10, §16, docs/design/persona.md).
const root = new URL('../../examples/jane-doe/', import.meta.url);
const base = fileURLToPath(root);
const entries = readdirSync(base, { recursive: true, withFileTypes: true });
const rel = (entry: { parentPath: string; name: string }): string =>
  relative(base, join(entry.parentPath, entry.name)).replaceAll(sep, '/');
const files = entries
  .filter((entry) => entry.isFile())
  .map(rel)
  .filter((path) => !path.endsWith('.gitkeep'))
  .sort();

const profile = MasterProfile.parse(
  parseYaml(readFileSync(new URL('profile/profile.yaml', root), 'utf8')),
);

const isLang = (key: string): boolean => (LANGS as readonly string[]).includes(key);

/** Every I18nText in `value`: an object whose only keys are languages. */
function i18nTexts(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value.flatMap(i18nTexts);
  if (typeof value !== 'object' || value === null) return [];
  const keys = Object.keys(value);
  if (keys.length > 0 && keys.every(isLang)) return [value as Record<string, unknown>];
  return Object.values(value).flatMap(i18nTexts);
}

describe('examples/jane-doe', () => {
  it('holds the manifest, profile and criteria', () => {
    expect(files).toEqual(
      expect.arrayContaining(['career-aid.json', 'profile/profile.yaml', 'profile/criteria.yaml']),
    );
  });

  // Validation on open skips a path that is no data-file kind, so a misnamed file would go unseen.
  it.each(files)('%s is a known data file', (path) => {
    expect(dataKindOf(path)).not.toBeNull();
  });

  it('has the master profile in every document language (spec §16)', () => {
    const texts = i18nTexts(profile);
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter((text) => LANGS.some((lang) => !text[lang]))).toEqual([]);
  });

  it('has only verified profile items, and never claims R (spec §10 example)', () => {
    const items = Object.values(profile)
      .filter(Array.isArray)
      .flat()
      .filter((item): item is { provenance: { verified: boolean } } => 'provenance' in item);
    expect(items.length).toBeGreaterThan(0);
    expect(items.filter((item) => !item.provenance.verified)).toEqual([]);
    expect(profile.skills.map((skill) => skill.name.toLowerCase())).not.toContain('r');
  });

  it('proves every skill with an experience, project or course', () => {
    const ids = new Set([
      ...profile.experience.map((item) => item.id),
      ...profile.projects.map((item) => item.id),
      ...profile.education.flatMap((item) => item.courses.map((course) => course.id)),
    ]);
    const unproven = profile.skills.filter(
      (skill) => skill.evidence.length === 0 || skill.evidence.some((id) => !ids.has(id)),
    );
    expect(unproven.map((skill) => skill.name)).toEqual([]);
  });

  it('has exactly the folders a new data folder gets', () => {
    const dirs = entries.filter((entry) => entry.isDirectory()).map(rel);
    // Only leaves: a parent such as `cv` comes with its children.
    const leaves = dirs.filter((dir) => !dirs.some((other) => other.startsWith(`${dir}/`)));
    expect(leaves.sort()).toEqual([...LAYOUT_DIRS].sort());
  });
});
