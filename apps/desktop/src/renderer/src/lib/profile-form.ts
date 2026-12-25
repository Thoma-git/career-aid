// The profile editor's forms as data (spec §6, decision 0046): how each field of an item becomes
// what an input holds and back, and the check against core's own schema. Pure, so it is tested
// without a browser; components/app/profile/ draws it.
import {
  Bullet,
  deepEqual,
  EducationItem,
  ExperienceItem,
  LANGS,
  ProjectItem,
} from '@career-aid/core/forms';
import type { Lang, Visibility } from '@career-aid/core';
import type { z } from 'zod';

/** Between a stored value and what its input holds. `undefined` from `read` leaves the field out. */
interface Codec<F> {
  show(stored: unknown): F;
  read(form: F): unknown;
}

type TextByLang = Record<Lang, string>;

const optional = (text: string) => text.trim() || undefined;
const asText = (stored: unknown) => (typeof stored === 'string' ? stored : '');
const asList = (stored: unknown) => (Array.isArray(stored) ? (stored as string[]) : []);
const unique = (list: string[]) => [...new Set(list)];

const text: Codec<string> = { show: asText, read: optional };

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

const date: Codec<string> = {
  show: (stored) => formatDateInput(asText(stored)),
  read: (form) => optional(parseDateInput(form)),
};

/** A number typed with a comma or a point; what isn't a number stays text for the schema to refuse. */
const number: Codec<string> = {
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
const names = commaList((entry) => entry);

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

// `Codec`'s methods are bivariant, so a codec of any form type fits here; `FormOf` keeps each one's.
type Codecs = Record<string, Codec<unknown>>;
type FormOf<C> = { [K in keyof C]: C[K] extends Codec<infer F> ? F : never };

const showAll = <C extends Codecs>(codecs: C, stored: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(codecs).map(([name, codec]) => [name, codec.show(stored[name])]),
  ) as FormOf<C>;

const readAll = (codecs: Codecs, form: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(codecs).flatMap(([name, codec]) => {
      const value = codec.read(form[name]);
      return value === undefined ? [] : [[name, value]];
    }),
  );

const THESIS = { title: translated, grade: text, url };
const thesis: Codec<FormOf<typeof THESIS>> = {
  show: (stored) => showAll(THESIS, (stored ?? {}) as Record<string, unknown>),
  read: (form) => {
    const value = readAll(THESIS, form);
    return Object.keys(value).length > 0 ? value : undefined;
  },
};
/** Fields with fields of their own: an error names the inner one. */
const GROUPS = new Set(['thesis']);

/** Why a field can't be saved: it is needed and empty, or what it holds doesn't fit. */
export type FieldProblem = 'required' | 'format';

type Built<T> = { ok: true; item: T } | { ok: false; errors: Record<string, FieldProblem> };

/** The form of one kind of item: a section's, or a bullet or course inside one. */
export interface FormKind<T extends { id: string } = { id: string }, F = Record<string, unknown>> {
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

function formKind<T extends { id: string }, C extends Codecs>(
  schema: z.ZodType<T>,
  codecs: C,
  /** What a new item holds besides the form's fields. */
  fresh: (now: string) => Record<string, unknown>,
): FormKind<T, FormOf<C>> {
  const read = (form: FormOf<C>) => readAll(codecs, form);
  return {
    empty: () => showAll(codecs, {}),
    toForm: (item) => showAll(codecs, item),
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
      const typed = Object.fromEntries(Object.entries(read(form)).filter(([name]) => !same(name)));
      const candidate = { ...kept, ...typed };
      const result = schema.safeParse(candidate);
      return result.success
        ? { ok: true, item: result.data }
        : { ok: false, errors: problems(result.error.issues, candidate) };
    },
  };
}

function problems(
  issues: readonly z.core.$ZodIssue[],
  candidate: unknown,
): Record<string, FieldProblem> {
  const errors: Record<string, FieldProblem> = {};
  for (const { path } of issues) {
    const field = path.slice(0, GROUPS.has(String(path[0])) ? 2 : 1);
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
  bullets: [],
});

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
  byHand,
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
  (now) => ({ ...byHand(now), courses: [] }),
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
  byHand,
);

export const bulletKind = formKind(Bullet, { text: translated, tags, metrics: lines }, () => ({}));

export const courseKind = formKind(
  EducationItem.shape.courses.element,
  { name: translated, credits: number, grade: text, tags },
  () => ({}),
);

/** Whether saving `current` would store something else than `base` did. */
export const isDirty = <T extends { id: string }, F>(
  kind: FormKind<T, F>,
  base: F,
  current: F,
): boolean => !deepEqual(kind.read(base), kind.read(current));

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The form after its item changed (a save, an edit outside the app): fields still as in `base`
 * take the `incoming` value, fields the person changed since keep their text.
 */
export function mergeForm<F>(base: F, current: F, incoming: F): F {
  if (isFields(base) && isFields(current) && isFields(incoming)) {
    return Object.fromEntries(
      Object.entries(incoming).map(([name, value]) => [
        name,
        mergeForm(base[name], current[name], value),
      ]),
    ) as F;
  }
  return deepEqual(base, current) ? incoming : current;
}
