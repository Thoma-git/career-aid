// The criteria as a form (spec §6 "Criteria wizard", decision 0048), on the profile forms' codecs.
import { Criteria, emptyCriteria, SOFT_DIMENSIONS } from '@career-aid/core/forms';

import {
  asList,
  asText,
  type Codec,
  date,
  formKind,
  group,
  mergeForm,
  names,
  number,
  optional,
  text,
} from './profile-form';

type SoftDimension = (typeof SOFT_DIMENSIONS)[number];
type Fields = Record<string, unknown>;

/** A form group whose first inputs, all left empty, mean "not set" whatever the others hold. */
function unsetWithout<F extends object>(codec: Codec<F>, needed: (keyof F)[]): Codec<F> {
  return {
    ...codec,
    read: (form) =>
      needed.every((name) => String(form[name]).trim() === '') ? undefined : codec.read(form),
  };
}

/** An amount as people type it: 80'000, 80 000, 80,000 or 80.000 are all eighty thousand. */
export function parseAmount(typed: string): string {
  const value = typed.replace(/[\s'’]/g, '');
  return /^\d{1,3}([.,]\d{3})+$/.test(value) ? value.replace(/[.,]/g, '') : value;
}

const amount: Codec<string> = {
  show: (stored) => number.show(stored),
  read: (form) => number.read(parseAmount(form)),
};

/** Kept even when empty: the file always has the field. */
const freeText: Codec<string> = { show: asText, read: (form) => form.trim() };

const levels = Criteria.shape.seniority.element.options;
export type Seniority = (typeof levels)[number];
export const SENIORITIES: readonly Seniority[] = levels;
const seniority: Codec<Seniority[]> = {
  show: (stored) => asList(stored) as Seniority[],
  read: (form) => form,
};

const startingAt = (first: string, upper = false): Codec<string> => ({
  show: (stored) => asText(stored) || first,
  read: (form) => optional(upper ? form.toUpperCase() : form),
});

const preferAvoid = group({ prefer: names, avoid: names });

export const criteriaKind = formKind(
  Criteria,
  {
    roles: names,
    keywords: names,
    excludeKeywords: names,
    seniority,
    workload: unsetWithout(
      group({ minPercent: number, maxPercent: number, strongFitMaxPercent: number }),
      ['minPercent', 'maxPercent'],
    ),
    location: group({
      origin: text,
      maxCommuteMinutes: number,
      remote: startingAt('any'),
      transport: startingAt('public'),
    }),
    earliestStart: date,
    salary: unsetWithout(
      group({
        minimum: amount,
        currency: startingAt('CHF', true),
        period: startingAt('year'),
        basis: startingAt('fte'),
      }),
      ['minimum'],
    ),
    industries: preferAvoid,
    companies: preferAvoid,
    freeText,
    weights: group(
      Object.fromEntries(SOFT_DIMENSIONS.map((name) => [name, number])) as Record<
        SoftDimension,
        Codec<string>
      >,
    ),
  },
  () => ({}),
);

/** What the page edits while the folder has no criteria yet. */
export const NO_CRITERIA: Criteria = emptyCriteria();

/**
 * The criteria to store: those the folder holds now with the fields the person changed since `base`
 * replaced. Null if that doesn't fit.
 */
export function editedCriteria(stored: Criteria | null, form: Fields, base: Fields) {
  const latest = stored ?? NO_CRITERIA;
  type Form = ReturnType<typeof criteriaKind.toForm>;
  const merged = mergeForm(base as Form, form as Form, criteriaKind.toForm(latest));
  const built = criteriaKind.build(merged, latest);
  return built.ok ? built.item : null;
}

/** Each weight's share of the fit score in whole percent; 0 for what isn't a number. */
export function weightShares(form: Record<string, string>): Record<string, number> {
  const entries = Object.entries(form).map(([name, typed]) => {
    const value = number.read(typed);
    return [name, typeof value === 'number' && value > 0 ? value : 0] as const;
  });
  const total = entries.reduce((sum, [, value]) => sum + value, 0);
  return Object.fromEntries(
    entries.map(([name, value]) => [name, total > 0 ? Math.round((value / total) * 100) : 0]),
  );
}
