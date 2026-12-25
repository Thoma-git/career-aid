// The master profile as the editor reads and edits it (spec §6, decisions 0045, 0046): the edit
// a form's save makes, what the lists show, and the entries that can prove a skill. The edits themselves run in core.
import type { I18nText, Lang, MasterProfile, ProfileEdit, ProfileSection } from '@career-aid/core';
import { normalizeTerm } from '@career-aid/core/forms';
import type { z } from 'zod';

import { formatDateInput, type FormKind, mergeForm } from './profile-form';

export type ProfileItem = MasterProfile[ProfileSection][number];

/** Where an entry lives: a section, or a list inside one of its items. */
export type EntryTarget =
  | { section: ProfileSection }
  | { section: ProfileSection; itemId: string; list: 'bullets' | 'courses' };

/** What a form saves: an entry, or the person, who has no list and no id. */
export type FormTarget = EntryTarget | { section: 'person' };

export type Entry = { id: string };

/** The entries at `target`; none if the item holding them is gone. */
function entriesAt(profile: MasterProfile, target: EntryTarget): Entry[] {
  const items: Entry[] = profile[target.section];
  if (!('list' in target)) return items;
  const item = items.find((each) => each.id === target.itemId) as
    Record<string, Entry[] | undefined> | undefined;
  return item?.[target.list] ?? [];
}

/**
 * The edit that stores `form`: the entry as it is in `profile` with the fields the person changed
 * since `base` replaced, so an edit outside the app to the others stays; or a new one for a null
 * `id` (newest first in a section, last in a
 * list). Null when the entry is gone or
 * the form doesn't fit.
 */
export function saveEdit<T extends object, F>(
  kind: FormKind<T, F>,
  target: FormTarget,
  profile: MasterProfile,
  id: string | null,
  form: F,
  base: F,
): ProfileEdit | null {
  const latest = (
    target.section === 'person'
      ? profile.person
      : id === null
        ? null
        : entriesAt(profile, target).find((each) => each.id === id)
  ) as T | null | undefined;
  if (latest === undefined) return null;
  const merged = latest ? mergeForm(base, form, kind.toForm(latest)) : form;
  const built = kind.build(merged, latest);
  if (!built.ok) return null;
  if (target.section === 'person') {
    return { op: 'set-person', person: built.item } as unknown as ProfileEdit;
  }
  // The kind belongs to the target's section, which the types can't show; core checks the edit.
  if (latest) return { op: 'update', ...target, item: built.item } as unknown as ProfileEdit;
  // Without the placeholder id: core assigns the real one.
  const item = Object.fromEntries(Object.entries(built.item).filter(([name]) => name !== 'id'));
  const place = 'list' in target ? {} : { at: 0 };
  return { op: 'add', ...target, item, ...place } as unknown as ProfileEdit;
}

/** The edit that deletes, duplicates or moves the entry `id` at `target`. */
export function entryEdit(
  target: EntryTarget,
  change: { op: 'delete' | 'duplicate'; id: string } | { op: 'move'; id: string; to: number },
): ProfileEdit {
  // Every section and list has these ops; the types can't pair a union of targets with them.
  return { ...change, ...target } as unknown as ProfileEdit;
}

/** `profile` with an entry moved, to show at once while core saves the same move. */
export function moveEntry(
  profile: MasterProfile,
  target: EntryTarget,
  id: string,
  to: number,
): MasterProfile {
  const copy = structuredClone(profile);
  const list = entriesAt(copy, target);
  const from = list.findIndex((each) => each.id === id);
  if (from >= 0) list.splice(to, 0, ...list.splice(from, 1));
  return copy;
}

/** How many skills lose evidence when the item, with its courses, or the course goes. */
export function skillsProvenBy(profile: MasterProfile, id: string): number {
  const courses = profile.education.find((item) => item.id === id)?.courses ?? [];
  const going = new Set([id, ...courses.map((course) => course.id)]);
  return profile.skills.filter((skill) => skill.evidence.some((each) => going.has(each))).length;
}

/** The entry that takes the selection when `id` goes: the next one, or the one before at the end. */
export function neighbourOf(list: Entry[], id: string): string | undefined {
  const at = list.findIndex((each) => each.id === id);
  return (list[at + 1] ?? list[at - 1])?.id;
}

type StoredText = z.infer<typeof I18nText>;

/** The text in `lang`, or in the language there is. */
export const pickText = (text: StoredText | undefined, lang: Lang): string =>
  text?.[lang] ?? Object.values(text ?? {}).find(Boolean) ?? '';

/** "Master of Science, Computer Science" */
export const degreeText = (item: MasterProfile['education'][number], lang: Lang): string =>
  [pickText(item.degree, lang), pickText(item.field, lang)].filter(Boolean).join(', ');

export function periodText(
  item: { start?: string | undefined; end?: string | undefined },
  now: string,
): string {
  if (!item.start) return item.end ? formatDateInput(item.end) : '';
  return `${formatDateInput(item.start)} – ${item.end ? formatDateInput(item.end) : now}`;
}

/** An entry that can prove a skill (decision 0045), as the evidence list shows it. */
export interface EvidenceEntry {
  id: string;
  /** For a course: `courses`, though it lives in an education entry. */
  group: 'experience' | 'volunteering' | 'education' | 'courses' | 'projects';
  title: string;
  /** Where: the employer, or the school of a course. */
  place: string;
  verified: boolean;
}

export function evidenceEntries(profile: MasterProfile, lang: Lang): EvidenceEntry[] {
  const { experience, volunteering, education, projects } = profile;
  const entry = (
    group: EvidenceEntry['group'],
    { id }: Entry,
    title: string,
    place: string,
    { provenance }: ProfileItem,
  ): EvidenceEntry => ({ id, group, title, place, verified: provenance.verified });
  const job = (group: 'experience' | 'volunteering') => (item: (typeof experience)[number]) =>
    entry(group, item, pickText(item.role, lang), item.organisation, item);
  return [
    ...experience.map(job('experience')),
    ...projects.map((item) => entry('projects', item, item.name, '', item)),
    ...education.map((item) =>
      entry('education', item, degreeText(item, lang), item.institution, item),
    ),
    ...education.flatMap((item) =>
      item.courses.map((course) =>
        entry('courses', course, pickText(course.name, lang), item.institution, item),
      ),
    ),
    ...volunteering.map(job('volunteering')),
  ];
}

/** `profile` with an entry linked to a skill or not, to show at once while core saves the same. */
export const linkEvidence = (
  profile: MasterProfile,
  skillId: string,
  itemId: string,
  on: boolean,
): MasterProfile => ({
  ...profile,
  skills: profile.skills.map((skill) => {
    if (skill.id !== skillId) return skill;
    const others = skill.evidence.filter((id) => id !== itemId);
    return { ...skill, evidence: on ? [...others, itemId] : others };
  }),
});

/** The entries whose title or place holds every word of `query`, in any case and without accents. */
export function searchEvidence(entries: EvidenceEntry[], query: string): EvidenceEntry[] {
  const words = normalizeTerm(query).split(/\s+/).filter(Boolean);
  return entries.filter(({ title, place }) => {
    const text = normalizeTerm(`${title} ${place}`);
    return words.every((word) => text.includes(word));
  });
}
