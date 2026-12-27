// The profile editor's forms as data (spec §6, decision 0046): how each field of an item becomes
// what an input holds and back, and the check against core's own schema. Pure, so it is tested
// without a browser; components/app/profile/ draws it.
import './zod';

import {
  Bullet,
  deepEqual,
  EducationItem,
  ExperienceItem,
  isRecord,
  LANGS,
  MasterProfile,
  ProjectItem,
  ReferenceItem,
  SkillItem,
} from '@career-aid/core/forms';
import type { Lang, Visibility } from '@career-aid/core';
import type { z } from 'zod';

/** Between a stored value and what its input holds. `undefined` from `read` leaves the field out. */
export interface Codec<F> {
  show(stored: unknown): F;
  /** `stored` is what the field holds in the file; a group keeps its inner fields nobody changed. */
  read(form: F, stored?: unknown): unknown;
  /** It has fields of its own: an error in one names that inner field. */
  isGroup?: true;
}

type TextByLang = Record<Lang, string>;

export const optional = (text: string) => text.trim() || undefined;
export const asText = (stored: unknown) => (typeof stored === 'string' ? stored : '');
export const asList = (stored: unknown) => (Array.isArray(stored) ? (stored as string[]) : []);
const unique = (list: string[]) => [...new Set(list)];

export const text: Codec<string> = { show: asText, read: optional };

const translated: Codec<TextByLang> = {
  show: (stored) =>
    Object.fromEntries(
      LANGS.map((lang) => [lang, asText((stored as Partial<TextByLang> | undefined)?.[lang])]),
    ) as TextByLang,
  read: (form) => {
    const set = LANGS.flatMap((lang) => {
      const value = optional(form[lang]);
      return value === undefined ? [] : [[lang, value] as const];
    });
    return set.length > 0 ? Object.fromEntries(set) : undefined;
  },
};

/**
 * A typed date as ISO: "02.2026", "2/2026", "3.2.2026" or ISO itself. A day needs points, because
 * "3/2/2026" means two different days. Anything else stays as typed, and the schema refuses it.
 */
export function parseDateInput(typed: string): string {
  const value = typed.trim();
  const month = /^(\d{1,2})[./](\d{4})$/.exec(value);
  if (month) return `${month[2] ?? ''}-${(month[1] ?? '').padStart(2, '0')}`;
  const day = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  if (day) {
    return [day[3], day[2]?.padStart(2, '0'), day[1]?.padStart(2, '0')].join('-');
  }
  return value;
}

/** An ISO date as the inputs and lists show it: "02.2026" or "03.02.2026". */
export const formatDateInput = (iso: string): string => iso.split('-').reverse().join('.');

export const date: Codec<string> = {
  show: (stored) => formatDateInput(asText(stored)),
  read: (form) => optional(parseDateInput(form)),
};

/** A number typed with a comma or a point; what isn't a number stays text for the schema to refuse. */
export const number: Codec<string> = {
  show: (stored) => (typeof stored === 'number' ? String(stored) : ''),
  read: (form) => {
    const value = optional(form);
    if (value === undefined) return undefined;
    const parsed = Number(value.replace(',', '.'));
    return Number.isNaN(parsed) ? value : parsed;
  },
};

const url: Codec<string> = {
  show: asText,
  read: (form) => {
    const value = optional(form);
    // "janedoe.example.com/app": a host with a point and no scheme.
    return value && /^[\w-]+(\.[\w-]+)+([/?#:]\S*)?$/.test(value) ? `https://${value}` : value;
  },
};

const commaList = (normalise: (entry: string) => string): Codec<string> => ({
  show: (stored) => asList(stored).join(', '),
  read: (form) =>
    unique(
      form
        .split(',')
        .map((entry) => normalise(entry.trim().replace(/\s+/g, ' ')))
        .filter(Boolean),
    ),
});
const tags = commaList((entry) => entry.toLowerCase());
export const names = commaList((entry) => entry);

/** One entry per line, for entries that hold commas. */
const lines: Codec<string> = {
  show: (stored) => asList(stored).join('\n'),
  read: (form) => {
    const list = form
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return list.length > 0 ? list : undefined;
  },
};

const flag: Codec<boolean> = {
  show: (stored) => stored === true,
  read: (form) => form || undefined,
};

/** A new item (nothing stored) may appear on the CV until the person says otherwise. */
const visibility: Codec<Visibility[]> = {
  show: (stored) => (Array.isArray(stored) ? (stored as Visibility[]) : ['cv']),
  read: (form) => form,
};

/** A new reference keeps its contact details off the CV until the person says otherwise. */
const shareMode: Codec<string> = {
  show: (stored) => asText(stored) || 'on-request',
  read: optional,
};

// `Codec`'s methods are bivariant, so a codec of any form type fits here; `FormOf` keeps each one's.
type Codecs = Record<string, Codec<unknown>>;
type FormOf<C> = { [K in keyof C]: C[K] extends Codec<infer F> ? F : never };

const showAll = <C extends Codecs>(codecs: C, stored: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(codecs).map(([name, codec]) => [name, codec.show(stored[name])]),
  ) as FormOf<C>;

const readAll = (
  codecs: Codecs,
  form: Record<string, unknown>,
  stored?: Record<string, unknown> | null,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(codecs).flatMap(([name, codec]) => {
      const kept = stored?.[name];
      // Exactly as stored while its input shows the same: the text can't say all, such as a comma.
      const value =
        kept !== undefined && deepEqual(codec.show(kept), form[name])
          ? kept
          : codec.read(form[name], kept);
      return value === undefined ? [] : [[name, value]];
    }),
  );

/** A field with fields of its own; left out once all of them are empty. */
export const group = <C extends Codecs>(codecs: C): Codec<FormOf<C>> => ({
  isGroup: true,
  show: (stored) => showAll(codecs, (stored ?? {}) as Record<string, unknown>),
  read: (form, stored) => {
    const value = readAll(codecs, form, stored as Record<string, unknown> | undefined);
    return Object.keys(value).length > 0 ? value : undefined;
  },
});
const thesis = group({ title: translated, grade: text, url });
const address = group({ street: text, postalCode: text, city: text, country: text });

/** Why a field can't be saved: it is needed and empty, or what it holds doesn't fit. */
export type FieldProblem = 'required' | 'format';

type Built<T> = { ok: true; item: T } | { ok: false; errors: Record<string, FieldProblem> };

/** The form of one kind of item: a section's, a bullet or course inside one, or the person. */
export interface FormKind<T extends object = { id: string }, F = Record<string, unknown>> {
  empty(): F;
  toForm(item: T): F;
  /** The form's own fields as they would be stored, whether or not they are valid. */
  read(form: F): Record<string, unknown>;
  /**
   * The item the form describes: `latest` with the fields replaced whose input holds something else
   * than it would show. The rest stays exactly as stored: what the form doesn't have (provenance,
   * bullets …), and values the inputs can't show in full, such as a technology with a comma; or, for null, a new item with a placeholder id.
   */
  build(form: F, latest: T | null, now?: string): Built<T>;
}

/** Stands in for the id core assigns, so a new item can be checked against the whole schema. */
const PLACEHOLDER_ID = '00000000000000000000000000';

export function formKind<T extends object, C extends Codecs>(
  schema: z.ZodType<T>,
  codecs: C,
  /** What a new item holds besides the form's fields. */
  fresh: (now: string) => Record<string, unknown>,
): FormKind<T, FormOf<C>> {
  const read = (form: FormOf<C>) => readAll(codecs, form);
  return {
    empty: () => showAll(codecs, {}),
    toForm: (item) => showAll(codecs, item as Record<string, unknown>),
    read,
    build(form, latest, now = new Date().toISOString()) {
      const stored = latest as Record<string, unknown> | null;
      const same = (name: string) =>
        stored !== null &&
        deepEqual(codecs[name]?.show(stored[name]), (form as Record<string, unknown>)[name]);
      const kept = stored
        ? Object.fromEntries(
            Object.entries(stored).filter(([name]) => !(name in codecs) || same(name)),
          )
        : { id: PLACEHOLDER_ID, ...fresh(now) };
      const typed = Object.fromEntries(
        Object.entries(readAll(codecs, form, stored)).filter(([name]) => !same(name)),
      );
      const candidate = { ...kept, ...typed };
      const result = schema.safeParse(candidate);
      return result.success
        ? { ok: true, item: result.data }
        : { ok: false, errors: problems(result.error.issues, candidate, codecs) };
    },
  };
}

function problems(
  issues: readonly z.core.$ZodIssue[],
  candidate: unknown,
  codecs: Codecs,
): Record<string, FieldProblem> {
  const errors: Record<string, FieldProblem> = {};
  for (const { path } of issues) {
    const field = path.slice(0, codecs[String(path[0])]?.isGroup ? 2 : 1);
    const value = field.reduce<unknown>(
      (inner, key) => (inner as Record<PropertyKey, unknown> | undefined)?.[key],
      candidate,
    );
    errors[field.map(String).join('.')] ??= value === undefined ? 'required' : 'format';
  }
  return errors;
}

/** Typed by the person, so confirmed at once (owner's choice, decision 0046). */
const byHand = (now: string) => ({
  provenance: { source: 'manual', verified: true, verifiedAt: now },
});
const withBullets = (now: string) => ({ ...byHand(now), bullets: [] });

const shape = MasterProfile.shape;

/** The person: always stored, so it is only ever edited, never added. */
export const personKind = formKind(
  shape.person,
  {
    firstName: text,
    lastName: text,
    email: text,
    phone: text,
    address,
    birthDate: date,
    nationality: text,
    workPermit: text,
  },
  () => ({}),
);

/** Headlines and summaries. */
export const textKind = formKind(shape.headlines.element, { text: translated, tags }, byHand);

export const linkKind = formKind(
  shape.links.element,
  { label: translated, url, kind: text, visibility },
  byHand,
);

/** Jobs and volunteering. */
export const experienceKind = formKind(
  ExperienceItem,
  {
    organisation: text,
    role: translated,
    location: text,
    start: date,
    end: date,
    employmentType: text,
    workloadPercent: number,
    description: translated,
    tags,
    visibility,
  },
  withBullets,
);

export const educationKind = formKind(
  EducationItem,
  {
    institution: text,
    degree: translated,
    field: translated,
    start: date,
    end: date,
    expectedEnd: date,
    grade: text,
    thesis,
    tags,
    visibility,
  },
  (now) => ({ ...withBullets(now), courses: [] }),
);

export const projectKind = formKind(
  ProjectItem,
  {
    name: text,
    role: translated,
    start: date,
    end: date,
    url,
    repoUrl: url,
    description: translated,
    tech: names,
    tags,
    visibility,
    isWorkSample: flag,
  },
  withBullets,
);

export const skillKind = formKind(
  SkillItem,
  { name: text, category: text, level: number, years: number, tags },
  (now) => ({ ...byHand(now), evidence: [] }),
);

export const languageKind = formKind(
  shape.languages.element,
  { language: text, level: text },
  byHand,
);

export const certificateKind = formKind(
  shape.certificates.element,
  { name: translated, issuer: text, date, tags },
  byHand,
);

export const awardKind = formKind(
  shape.awards.element,
  { name: translated, issuer: text, date, description: translated },
  byHand,
);

export const publicationKind = formKind(
  shape.publications.element,
  { title: text, venue: text, date, url },
  byHand,
);

export const referenceKind = formKind(
  ReferenceItem,
  {
    name: text,
    role: text,
    organisation: text,
    relation: translated,
    email: text,
    phone: text,
    shareMode,
  },
  byHand,
);

export const interestKind = formKind(shape.interests.element, { text: translated }, byHand);

export const bulletKind = formKind(Bullet, { text: translated, tags, metrics: lines }, () => ({}));

export const courseKind = formKind(
  EducationItem.shape.courses.element,
  { name: translated, credits: number, grade: text, tags },
  () => ({}),
);

/** Whether saving `current` would store something else than `base` did. */
export const isDirty = <T extends object, F>(kind: FormKind<T, F>, base: F, current: F): boolean =>
  !deepEqual(kind.read(base), kind.read(current));

/**
 * The form after its item changed (a save, an edit outside the app): fields still as in `base`
 * take the `incoming` value, fields the person changed since keep their text.
 */
export function mergeForm<F>(base: F, current: F, incoming: F): F {
  if (isRecord(base) && isRecord(current) && isRecord(incoming)) {
    return Object.fromEntries(
      Object.entries(incoming).map(([name, value]) => [
        name,
        mergeForm(base[name], current[name], value),
      ]),
    ) as F;
  }
  return deepEqual(base, current) ? incoming : current;
}
