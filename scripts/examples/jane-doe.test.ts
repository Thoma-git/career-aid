import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DATA_FILES,
  LAYOUT_DIRS,
  MasterProfile,
  dataKindOf,
  formatOf,
  parseYaml,
} from '@career-aid/core';
import { describe, expect, it } from 'vitest';

// The fictional example folder must stay valid as the schemas grow (roadmap: milestone gate 4).
// The app's own validation on open runs over it too: apps/desktop/src/main/platform/open-folder.test.ts.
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

function read(path: string): unknown {
  const text = readFileSync(new URL(path, root), 'utf8');
  return formatOf(path) === 'yaml' ? parseYaml(text) : JSON.parse(text);
}

/** Every I18nText in `value`: an object whose only keys are languages. */
function i18nTexts(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value.flatMap(i18nTexts);
  if (typeof value !== 'object' || value === null) return [];
  const keys = Object.keys(value);
  if (keys.length > 0 && keys.every((key) => key === 'de' || key === 'en'))
    return [value as Record<string, unknown>];
  return Object.values(value).flatMap(i18nTexts);
}

describe('examples/jane-doe', () => {
  it('holds the manifest, profile and criteria', () => {
    expect(files).toEqual(
      expect.arrayContaining(['career-aid.json', 'profile/profile.yaml', 'profile/criteria.yaml']),
    );
  });

  it.each(files)('%s is a known data file that passes its schema', (path) => {
    const kind = dataKindOf(path);
    expect(kind, `${path} has no data-file kind`).not.toBeNull();
    // The usage log is one JSON object per line; none exists yet (M6–M8).
    if (kind === null || formatOf(path) === 'jsonl') return;
    const result = DATA_FILES[kind].schema.safeParse(read(path));
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it('has the master profile in German and English (spec §16)', () => {
    const texts = i18nTexts(read('profile/profile.yaml'));
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter((text) => !text['de'] || !text['en'])).toEqual([]);
  });

  it('has only verified profile items, and never claims R (spec §10 example)', () => {
    const profile = MasterProfile.parse(read('profile/profile.yaml'));
    const items = [
      ...profile.experience,
      ...profile.education,
      ...profile.projects,
      ...profile.skills,
      ...profile.certificates,
      ...profile.awards,
      ...profile.references,
    ];
    expect(items.filter((item) => !item.provenance.verified)).toEqual([]);
    expect(profile.skills.map((skill) => skill.name.toLowerCase())).not.toContain('r');
  });

  it('proves every skill with an experience, project or course', () => {
    const profile = MasterProfile.parse(read('profile/profile.yaml'));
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
