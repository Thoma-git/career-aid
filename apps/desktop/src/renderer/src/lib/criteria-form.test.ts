import { emptyCriteria } from '@career-aid/core/forms';
import { describe, expect, it } from 'vitest';

import {
  criteriaKind,
  editedCriteria,
  keepSalaryChoices,
  parseAmount,
  weightShares,
} from './criteria-form';

const full = {
  ...emptyCriteria(),
  roles: ['Data Analyst'],
  seniority: ['student' as const],
  workload: { minPercent: 40, maxPercent: 60, strongFitMaxPercent: 80 },
  location: {
    origin: 'Luzern, Pilatusplatz',
    maxCommuteMinutes: 60,
    transport: 'public' as const,
    remote: 'hybrid-ok' as const,
  },
  salary: { minimum: 30, currency: 'CHF', period: 'hour' as const, basis: 'actual' as const },
  earliestStart: '2027-02-01',
};
const form = criteriaKind.toForm(full);

describe('the criteria form', () => {
  it('gives the same criteria back when nothing was changed', () => {
    for (const each of [full, emptyCriteria()]) {
      const shown = criteriaKind.toForm(each);
      expect(criteriaKind.build(shown, each)).toEqual({ ok: true, item: each });
      expect(editedCriteria(each, shown, shown)).toEqual(each);
    }
  });

  it('leaves out a workload range or a salary once its numbers are cleared', () => {
    const cleared = {
      ...form,
      workload: { ...form.workload, minPercent: '', maxPercent: ' ' },
      salary: { ...form.salary, minimum: '' },
    };
    const saved = editedCriteria(full, cleared, form);
    expect(saved).not.toHaveProperty('workload');
    expect(saved).not.toHaveProperty('salary');
  });

  it('says what keeps a workload range from being saved', () => {
    const errorsOf = (workload: Partial<typeof form.workload>) => {
      const built = criteriaKind.build(
        { ...form, workload: { ...form.workload, ...workload } },
        full,
      );
      return built.ok ? {} : built.errors;
    };
    expect(errorsOf({ maxPercent: '' })).toEqual({ 'workload.maxPercent': 'required' });
    expect(errorsOf({ minPercent: 'half' })).toEqual({ 'workload.minPercent': 'format' });
    expect(errorsOf({ minPercent: '70' })).toEqual({ workload: 'format' });
    expect(errorsOf({ strongFitMaxPercent: '50' })).toEqual({ workload: 'format' });
  });

  it('refuses a missing weight and weights that are all 0', () => {
    const zero = Object.fromEntries(Object.keys(form.weights).map((name) => [name, '0']));
    const weights = zero as typeof form.weights;
    expect(criteriaKind.build({ ...form, weights }, full)).toEqual({
      ok: false,
      errors: { weights: 'format' },
    });
    expect(criteriaKind.build({ ...form, weights: { ...form.weights, skills: '' } }, full)).toEqual(
      { ok: false, errors: { 'weights.skills': 'required' } },
    );
  });

  it('keeps the currency and period chosen while no amount is set', () => {
    const euro = { minimum: '', currency: 'EUR', period: 'month', basis: 'actual' };
    const none = emptyCriteria();
    const shown = criteriaKind.toForm(none);
    const cleared = { ...shown, salary: euro };
    expect(keepSalaryChoices(cleared, shown)).toEqual(cleared);
    expect(keepSalaryChoices(cleared, form)).toEqual(form);
    // Typed before the page took in the save that removed the old amount.
    const typed = { ...cleared, salary: { ...euro, minimum: '5500' } };
    expect(editedCriteria(none, typed, cleared)?.salary).toEqual({ ...euro, minimum: 5500 });
  });

  it('keeps a stored name with a comma when the list beside it is edited', () => {
    const stored = { ...full, companies: { prefer: [], avoid: ['Beispiel, Muster & Co.'] } };
    const base = criteriaKind.toForm(stored);
    const typed = { ...base, companies: { ...base.companies, prefer: 'Quellwerk' } };
    expect(editedCriteria(stored, typed, base)?.companies).toEqual({
      prefer: ['Quellwerk'],
      avoid: ['Beispiel, Muster & Co.'],
    });
  });

  it('keeps an outside edit to a field the person did not change', () => {
    const outside = { ...full, freeText: 'Outside', location: { ...full.location, origin: 'Zug' } };
    const typed = { ...form, location: { ...form.location, maxCommuteMinutes: '45' } };
    expect(editedCriteria(outside, typed, form)).toEqual({
      ...outside,
      location: { ...outside.location, maxCommuteMinutes: 45 },
    });
  });
});

it.each([
  ["80'000", '80000'],
  ['80’000', '80000'],
  ['80 000', '80000'],
  ['80,000', '80000'],
  ['1.200.000', '1200000'],
  ['30,50', '30,50'],
  ['30.5', '30.5'],
  ['a lot', 'alot'],
])('reads the amount %s as %s', (typed, read) => {
  expect(parseAmount(typed)).toBe(read);
});

it('shows each weight as a share of the whole', () => {
  expect(weightShares({ skills: '3', growth: '1', workload: '', commute: 'x' })).toEqual({
    skills: 75,
    growth: 25,
    workload: 0,
    commute: 0,
  });
});
