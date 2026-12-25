// The master profile as the editor reads and edits it (spec §6, decisions 0045, 0046): the query,
// the edit a form's save makes, and what the lists show. The edits themselves run in core.
import type {
  I18nText,
  Lang,
  MasterProfile,
  ProfileEdit,
  ProfileReadResult,
} from '@career-aid/core';
import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';

import { trpc } from '@/trpc';

import {
  educationKind,
  experienceKind,
  formatDateInput,
  type FormKind,
  mergeForm,
  projectKind,
} from './profile-form';

/** Under `profile`, which a change signal marks stale; the folder keeps two workspaces apart. */
export const profileQuery = (root: string) =>
  queryOptions({
    queryKey: ['profile', root],
    queryFn: (): Promise<ProfileReadResult> => trpc.profile.get.query(),
  });

/** The sections with a page, in IA order; the others follow in M2.3. */
export const EDITOR_SECTIONS = ['experience', 'education', 'projects'] as const;
export type EditorSection = (typeof EDITOR_SECTIONS)[number];
export type EditorItem = MasterProfile[EditorSection][number];

export const isEditorSection = (name: string): name is EditorSection =>
  (EDITOR_SECTIONS as readonly string[]).includes(name);

export const SECTION_KINDS = {
  experience: experienceKind,
  education: educationKind,
  projects: projectKind,
} as unknown as Record<EditorSection, FormKind>;

/** Where an entry lives: a section, or a list inside one of its items. */
export type EntryTarget =
  | { section: EditorSection }
  | { section: EditorSection; itemId: string; list: 'bullets' | 'courses' };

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
 * since `base` replaced, so an edit outside the app to the others stays; or a new one for a null `id` (newest first in a section, last in a list). Null when the entry is gone or
 * the form doesn't fit.
 */
export function saveEdit<T extends Entry, F>(
  kind: FormKind<T, F>,
  target: EntryTarget,
  profile: MasterProfile,
  id: string | null,
  form: F,
  base: F,
): ProfileEdit | null {
  const latest = id === null ? null : entriesAt(profile, target).find((each) => each.id === id);
  if (latest === undefined) return null;
  const merged = latest ? mergeForm(base, form, kind.toForm(latest as T)) : form;
  const built = kind.build(merged, latest as T | null);
  if (!built.ok) return null;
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

export function entryTitle(item: EditorItem, lang: Lang): string {
  if ('organisation' in item) return pickText(item.role, lang);
  if ('institution' in item) {
    return [pickText(item.degree, lang), pickText(item.field, lang)].filter(Boolean).join(', ');
  }
  return item.name;
}

export function periodText(item: { start?: string; end?: string }, now: string): string {
  if (!item.start) return item.end ? formatDateInput(item.end) : '';
  return `${formatDateInput(item.start)} – ${item.end ? formatDateInput(item.end) : now}`;
}

export function entrySubtitle(item: EditorItem, now: string): string {
  const place =
    'organisation' in item ? item.organisation : 'institution' in item ? item.institution : '';
  return [place, periodText(item as { start?: string; end?: string }, now)]
    .filter(Boolean)
    .join(' · ');
}
