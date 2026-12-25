// Completeness hints (spec §6 "Profile editor", decision 0047): what would make an entry stronger.
// They only inform: nothing is blocked, counted or dismissed.
import { isRecord, LANGS } from '@career-aid/core/forms';
import type { Lang, MasterProfile, ProfileSection } from '@career-aid/core';

type StoredText = Partial<Record<Lang, string>>;

export type ItemHint = 'no-date' | 'no-link';
export type NestedHint = { kind: 'no-result' } | { kind: 'missing-language'; lang: Lang };

const isText = (value: unknown): value is StoredText =>
  isRecord(value) &&
  Object.keys(value).length > 0 &&
  Object.keys(value).every((key) => (LANGS as readonly string[]).includes(key));

/** Every bilingual text inside `value`. */
function textsIn(value: unknown): StoredText[] {
  if (isText(value)) return [value];
  if (Array.isArray(value)) return value.flatMap(textsIn);
  return isRecord(value) ? Object.values(value).flatMap(textsIn) : [];
}

/** Whether the profile has text in every language: only then is a missing one worth a hint. */
export function usesBothLanguages(profile: MasterProfile): boolean {
  const texts = textsIn(profile);
  return LANGS.every((lang) => texts.some((text) => text[lang]));
}

export function itemHints(
  section: ProfileSection,
  item: MasterProfile[ProfileSection][number],
): ItemHint[] {
  const has = (...fields: string[]) => fields.some((field) => field in item);
  switch (section) {
    case 'projects':
      return [
        ...(has('start', 'end') ? [] : (['no-date'] as const)),
        ...(has('url', 'repoUrl') ? [] : (['no-link'] as const)),
      ];
    case 'certificates':
    case 'awards':
    case 'publications':
      return has('date') ? [] : ['no-date'];
    default:
      return [];
  }
}

type Bullet = MasterProfile['experience'][number]['bullets'][number];
type Course = MasterProfile['education'][number]['courses'][number];

/** Hints on a bullet (no result or number) and on a bullet or course in one language only. */
export function nestedHints(entry: Bullet | Course, bothLanguages: boolean): NestedHint[] {
  const text = 'text' in entry ? entry.text : entry.name;
  const hasResult =
    !('text' in entry) ||
    Boolean(entry.metrics?.length) ||
    Object.values(text).some((each) => /\d/.test(each ?? ''));
  return [
    ...(hasResult ? [] : [{ kind: 'no-result' } as const]),
    ...(bothLanguages ? LANGS.filter((lang) => !text[lang]) : []).map(
      (lang) => ({ kind: 'missing-language', lang }) as const,
    ),
  ];
}
