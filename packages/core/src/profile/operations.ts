// Edits of the master profile (spec §6 "Profile editor", decision 0045): one typed operation at a
// time, applied to a copy, checked against the schema and answered with the changes it made. The
// changes name items by id, so a CV variant that uses one can be marked `changedSinceApproval`.
import { z } from 'zod';

import { deepEqual } from '../json';
import type { SchemaIssue } from '../repository/repository';
import { Bullet, EducationItem, MasterProfile } from '../schema/profile';
import { Id, Visibility } from '../schema/shared';

const shape = MasterProfile.shape;

/** Every part of the profile but `person`: lists of items with an id. */
export const PROFILE_SECTIONS = [
  'headlines',
  'summaries',
  'links',
  'experience',
  'education',
  'projects',
  'skills',
  'languages',
  'certificates',
  'awards',
  'volunteering',
  'publications',
  'references',
  'interests',
] as const satisfies ReadonlyArray<keyof typeof shape>;
export const ProfileSection = z.enum(PROFILE_SECTIONS);
export type ProfileSection = z.infer<typeof ProfileSection>;

/** Sections whose items hold a bullet library. */
const BULLET_SECTIONS = ['experience', 'volunteering', 'education', 'projects'] as const;
/** The lists inside an item. */
const NESTED_LISTS = ['bullets', 'courses'] as const;
/** Sections whose items carry provenance, so can be verified. */
const PROVENANCE_SECTIONS = [
  'experience',
  'education',
  'projects',
  'skills',
  'certificates',
  'awards',
  'volunteering',
  'publications',
  'references',
] as const satisfies readonly ProfileSection[];
/** Sections whose items say where they may appear. */
const VISIBILITY_SECTIONS = [
  'links',
  'experience',
  'education',
  'projects',
  'volunteering',
] as const satisfies readonly ProfileSection[];
/** Sections whose items, and education's courses, may prove a skill (decision 0045). */
const EVIDENCE_SECTIONS = BULLET_SECTIONS;

const Course = EducationItem.shape.courses.element;
/** A place in a list; a larger one means the end. */
const Index = z.int().min(0).max(100_000);

/** The ops on a list of `element`s, addressed by `ref`. `add` gets the id from the service. */
function listEdits<R extends z.core.$ZodLooseShape, S extends z.core.$ZodShape & { id: typeof Id }>(
  ref: R,
  element: z.ZodObject<S, z.core.$strict>,
) {
  return [
    z.strictObject({
      op: z.literal('add'),
      ...ref,
      // `keyof S` holds `id`, but a generic can't show it; the mask's type says so.
      item: element.omit({ id: true } as { id: true } & Record<Exclude<'id', keyof S>, never>),
      at: Index.optional(),
    }),
    z.strictObject({ op: z.literal('update'), ...ref, item: element }),
    z.strictObject({ op: z.literal('delete'), ...ref, id: Id }),
    z.strictObject({ op: z.literal('move'), ...ref, id: Id, to: Index }),
    z.strictObject({ op: z.literal('duplicate'), ...ref, id: Id }),
  ] as const;
}

const section = <S extends z.core.$ZodShape & { id: typeof Id }, N extends ProfileSection>(
  name: N,
  element: z.ZodObject<S, z.core.$strict>,
) => listEdits({ section: z.literal(name) }, element);

/**
 * One edit of the master profile. Every object is strict and every item is checked against its
 * section's schema, so the same schema is the IPC input (decision 0019).
 */
export const ProfileEdit = z.union([
  ...section('headlines', shape.headlines.element),
  ...section('summaries', shape.summaries.element),
  ...section('links', shape.links.element),
  ...section('experience', shape.experience.element),
  ...section('education', shape.education.element),
  ...section('projects', shape.projects.element),
  ...section('skills', shape.skills.element),
  ...section('languages', shape.languages.element),
  ...section('certificates', shape.certificates.element),
  ...section('awards', shape.awards.element),
  ...section('volunteering', shape.volunteering.element),
  ...section('publications', shape.publications.element),
  ...section('references', shape.references.element),
  ...section('interests', shape.interests.element),
  ...listEdits(
    { section: z.enum(BULLET_SECTIONS), itemId: Id, list: z.literal('bullets') },
    Bullet,
  ),
  ...listEdits({ section: z.literal('education'), itemId: Id, list: z.literal('courses') }, Course),
  z.strictObject({ op: z.literal('set-person'), person: shape.person }),
  z.strictObject({
    op: z.literal('set-verified'),
    section: z.enum(PROVENANCE_SECTIONS),
    id: Id,
    verified: z.boolean(),
  }),
  z.strictObject({
    op: z.literal('set-visibility'),
    section: z.enum(VISIBILITY_SECTIONS),
    id: Id,
    visibility: z.array(Visibility).max(Visibility.options.length * 4),
  }),
  z.strictObject({ op: z.literal('link-evidence'), skillId: Id, itemId: Id }),
  z.strictObject({ op: z.literal('unlink-evidence'), skillId: Id, itemId: Id }),
]);
export type ProfileEdit = z.infer<typeof ProfileEdit>;

/** What an edit changed: an item, a bullet or course inside one, or the person. */
export const ProfileChange = z.strictObject({
  section: z.union([ProfileSection, z.literal('person')]),
  itemId: Id.optional(),
  nested: z.strictObject({ list: z.enum(NESTED_LISTS), id: Id }).optional(),
  action: z.enum(['created', 'updated', 'deleted', 'moved']),
});
export type ProfileChange = z.infer<typeof ProfileChange>;

export const PROFILE_EDIT_ERROR_CODES = [
  /** There is no profile yet; only `set-person` can create it. */
  'no-profile',
  /** The item, or the item holding the list, isn't there. */
  'not-found',
  /** The result doesn't fit the profile schema; `issues` say where. */
  'invalid-item',
  /** Two items would share an id. */
  'duplicate-id',
  /** The item can't prove a skill (decision 0045). */
  'invalid-evidence',
] as const;
export type ProfileEditErrorCode = (typeof PROFILE_EDIT_ERROR_CODES)[number];

export class ProfileEditError extends Error {
  override readonly name = 'ProfileEditError';

  constructor(
    readonly code: ProfileEditErrorCode,
    readonly issues: SchemaIssue[] = [],
  ) {
    super(code);
  }
}

export interface EditContext {
  newId(): Id;
  /** For `verifiedAt`: an ISO date and time. */
  now(): string;
}

export interface EditOutcome {
  profile: MasterProfile;
  /** Empty when the edit changed nothing. */
  changes: ProfileChange[];
}

/** A profile with this person and nothing else, for "Start from scratch". */
export function emptyProfile(person: MasterProfile['person']): MasterProfile {
  const sections = Object.fromEntries(PROFILE_SECTIONS.map((name) => [name, []]));
  return { person, ...sections } as unknown as MasterProfile;
}

/** Every id in the profile: items, bullets, courses. */
export function allIds(profile: MasterProfile): string[] {
  return PROFILE_SECTIONS.flatMap((name) =>
    (profile[name] as Entry[]).flatMap((item) => [item.id, ...nestedIds(item)]),
  );
}

type Entry = { id: string } & Record<string, unknown>;
type Draft = Record<ProfileSection, Entry[]> & { person: MasterProfile['person'] };

const nestedOf = (item: Entry): Entry[] =>
  NESTED_LISTS.flatMap((list) => (Array.isArray(item[list]) ? (item[list] as Entry[]) : []));

const nestedIds = (item: Entry): string[] => nestedOf(item).map((entry) => entry.id);

/** Apply `edit` to a copy of `profile` (null: none yet). Throws a {@link ProfileEditError}. */
export function applyProfileEdit(
  profile: MasterProfile | null,
  edit: ProfileEdit,
  context: EditContext,
): EditOutcome {
  if (edit.op === 'set-person') {
    if (profile === null) {
      return checked(null, emptyProfile(edit.person), [{ section: 'person', action: 'created' }]);
    }
    const same = deepEqual(profile.person, edit.person);
    return checked(
      profile,
      { ...profile, person: edit.person },
      same ? [] : [{ section: 'person', action: 'updated' }],
    );
  }
  if (profile === null) throw new ProfileEditError('no-profile');
  const draft = copyOf(profile) as unknown as Draft;
  return checked(profile, draft as unknown as MasterProfile, applyTo(draft, edit, context));
}

function applyTo(
  draft: Draft,
  edit: Exclude<ProfileEdit, { op: 'set-person' }>,
  context: EditContext,
): ProfileChange[] {
  switch (edit.op) {
    case 'set-verified': {
      const item = find(draft[edit.section], edit.id);
      const provenance = item['provenance'] as MasterProfile['experience'][number]['provenance'];
      if (provenance.verified === edit.verified) return [];
      item['provenance'] = edit.verified
        ? { source: provenance.source, verified: true, verifiedAt: context.now() }
        : { source: provenance.source, verified: false };
      return [{ section: edit.section, itemId: edit.id, action: 'updated' }];
    }
    case 'set-visibility': {
      const item = find(draft[edit.section], edit.id);
      const visibility = Visibility.options.filter((place) => edit.visibility.includes(place));
      if (deepEqual(item['visibility'], visibility)) return [];
      item['visibility'] = visibility;
      return [{ section: edit.section, itemId: edit.id, action: 'updated' }];
    }
    case 'link-evidence':
    case 'unlink-evidence': {
      const skill = find(draft.skills, edit.skillId);
      const evidence = skill['evidence'] as string[];
      const linked = evidence.includes(edit.itemId);
      if (edit.op === 'unlink-evidence') {
        if (!linked) return [];
        skill['evidence'] = evidence.filter((each) => each !== edit.itemId);
      } else {
        // Whether the item can prove a skill is checked after every edit (`keepEvidence`).
        if (linked) return [];
        skill['evidence'] = [...evidence, edit.itemId];
      }
      return [{ section: 'skills', itemId: edit.skillId, action: 'updated' }];
    }
    default:
      return applyListEdit(draft, edit, context);
  }
}

type ListEdit = Extract<ProfileEdit, { op: 'add' | 'update' | 'delete' | 'move' | 'duplicate' }>;

function applyListEdit(draft: Draft, edit: ListEdit, context: EditContext): ProfileChange[] {
  const nestedIn = 'itemId' in edit ? { itemId: edit.itemId, list: edit.list } : null;
  const list = nestedIn
    ? (find(draft[edit.section], nestedIn.itemId)[nestedIn.list] as Entry[])
    : draft[edit.section];
  const change = (id: string, action: ProfileChange['action']): ProfileChange =>
    nestedIn
      ? {
          section: edit.section,
          itemId: nestedIn.itemId,
          nested: { list: nestedIn.list, id },
          action,
        }
      : { section: edit.section, itemId: id, action };

  switch (edit.op) {
    case 'add': {
      const item = { ...edit.item, id: context.newId() } as Entry;
      list.splice(Math.min(edit.at ?? list.length, list.length), 0, item);
      return [change(item.id, 'created')];
    }
    case 'update': {
      const at = indexOf(list, edit.item.id);
      if (deepEqual(list[at], edit.item)) return [];
      list[at] = edit.item;
      return [change(edit.item.id, 'updated')];
    }
    case 'delete': {
      list.splice(indexOf(list, edit.id), 1);
      return [change(edit.id, 'deleted')];
    }
    case 'move': {
      const from = indexOf(list, edit.id);
      const to = Math.min(edit.to, list.length - 1);
      if (from === to) return [];
      list.splice(to, 0, ...list.splice(from, 1));
      return [change(edit.id, 'moved')];
    }
    case 'duplicate': {
      const at = indexOf(list, edit.id);
      const copy = copyWithNewIds(list[at] as Entry, context);
      list.splice(at + 1, 0, copy);
      return [change(copy.id, 'created')];
    }
  }
}

/** A deep copy with new ids for it, its bullets and courses; a draft to confirm (decision 0045). */
function copyWithNewIds(item: Entry, context: EditContext): Entry {
  const copy = copyOf(item);
  copy.id = context.newId();
  for (const entry of nestedOf(copy)) entry.id = context.newId();
  if ('provenance' in copy) copy['provenance'] = { source: 'manual', verified: false };
  return copy;
}

/**
 * Keep every skill's evidence on items that can prove it (decision 0045), whatever the edit: ids
 * that could prove a skill before and are gone now are unlinked, with a change for each skill not
 * already named; ids a skill gained must be able to prove it. A link that was never valid (a hand
 * edit) is left alone, so such a skill can still be edited.
 */
function keepEvidence(
  before: MasterProfile | null,
  after: Draft,
  changes: ProfileChange[],
): ProfileChange[] {
  const valid = evidenceIds(after);
  const wasValid = before ? evidenceIds(before) : new Set<string>();
  const had = new Map(before?.skills.map((skill) => [skill.id, skill.evidence]));
  const unlinked: ProfileChange[] = [];
  for (const skill of after.skills) {
    const evidence = skill['evidence'] as string[];
    const old = had.get(skill.id) ?? [];
    if (evidence.some((each) => !old.includes(each) && !valid.has(each))) {
      throw new ProfileEditError('invalid-evidence');
    }
    const kept = evidence.filter((each) => valid.has(each) || !wasValid.has(each));
    if (kept.length === evidence.length) continue;
    skill['evidence'] = kept;
    if (!changes.some((c) => c.section === 'skills' && c.itemId === skill.id)) {
      unlinked.push({ section: 'skills', itemId: skill.id, action: 'updated' });
    }
  }
  return [...changes, ...unlinked];
}

/** The ids that may prove a skill: items of the evidence sections and education's courses. */
function evidenceIds(draft: Draft): Set<string> {
  return new Set(
    EVIDENCE_SECTIONS.flatMap((name) =>
      draft[name].flatMap((item) => [
        item.id,
        ...(name === 'education' ? (item['courses'] as Entry[]).map((course) => course.id) : []),
      ]),
    ),
  );
}

function indexOf(list: Entry[], id: string): number {
  const at = list.findIndex((item) => item.id === id);
  if (at < 0) throw new ProfileEditError('not-found');
  return at;
}

const find = (list: Entry[], id: string): Entry => list[indexOf(list, id)] as Entry;

/** The profile after an edit, checked: evidence (against `before`), the schema, unique ids. */
function checked(
  before: MasterProfile | null,
  profile: MasterProfile,
  edited: ProfileChange[],
): EditOutcome {
  const changes = keepEvidence(before, profile, edited);
  const result = MasterProfile.safeParse(profile);
  if (!result.success) throw new ProfileEditError('invalid-item', result.error.issues);
  const ids = allIds(result.data);
  if (new Set(ids).size !== ids.length) throw new ProfileEditError('duplicate-id');
  return { profile: result.data, changes };
}

/** A deep copy of plain data (the profile is JSON values only). */
const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
