// The criteria in words: the choices' labels, and each wizard group on one line once it is done.
import type { Criteria } from '@career-aid/core';
import type { TFunction } from 'i18next';

import type { Label } from './nav';
import { formatDateInput } from './profile-form';

type Salary = NonNullable<Criteria['salary']>;

export const SENIORITY_LABELS: Record<Criteria['seniority'][number], Label> = {
  student: (t) => t('criteria.seniority.student'),
  intern: (t) => t('criteria.seniority.intern'),
  junior: (t) => t('criteria.seniority.junior'),
  mid: (t) => t('criteria.seniority.mid'),
  senior: (t) => t('criteria.seniority.senior'),
};
export const REMOTE_LABELS: Record<Criteria['location']['remote'], Label> = {
  no: (t) => t('criteria.remote.no'),
  'hybrid-ok': (t) => t('criteria.remote.hybrid'),
  'remote-only': (t) => t('criteria.remote.only'),
  any: (t) => t('criteria.remote.any'),
};
export const PERIODS: Record<Salary['period'], Label> = {
  hour: (t) => t('criteria.period.hour'),
  month: (t) => t('criteria.period.month'),
  year: (t) => t('criteria.period.year'),
};
export const BASES: Record<Salary['basis'], Label> = {
  fte: (t) => t('criteria.basis.fte'),
  actual: (t) => t('criteria.basis.actual'),
};
export const DIMENSION_LABELS: Record<keyof Criteria['weights'], { label: Label; hint: Label }> = {
  skills: {
    label: (t) => t('criteria.dimension.skills'),
    hint: (t) => t('criteria.dimension.skillsHint'),
  },
  interest: {
    label: (t) => t('criteria.dimension.interest'),
    hint: (t) => t('criteria.dimension.interestHint'),
  },
  growth: {
    label: (t) => t('criteria.dimension.growth'),
    hint: (t) => t('criteria.dimension.growthHint'),
  },
  workload: {
    label: (t) => t('criteria.dimension.workload'),
    hint: (t) => t('criteria.dimension.workloadHint'),
  },
  commute: {
    label: (t) => t('criteria.dimension.commute'),
    hint: (t) => t('criteria.dimension.commuteHint'),
  },
  company: {
    label: (t) => t('criteria.dimension.company'),
    hint: (t) => t('criteria.dimension.companyHint'),
  },
  'seniority-fit': {
    label: (t) => t('criteria.dimension.seniority'),
    hint: (t) => t('criteria.dimension.seniorityHint'),
  },
};

export const GROUPS = ['role', 'place', 'pay'] as const;
export type CriteriaGroup = (typeof GROUPS)[number];
export const GROUP_LABELS: Record<CriteriaGroup, Label> = {
  role: (t) => t('criteria.group.role'),
  place: (t) => t('criteria.group.place'),
  pay: (t) => t('criteria.group.pay'),
};

/** What a group holds, on one line; empty if nothing in it is set. */
export function groupSummary(group: CriteriaGroup, criteria: Criteria, t: TFunction): string {
  const parts = {
    role: () => [
      criteria.roles.join(', '),
      criteria.seniority.map((level) => SENIORITY_LABELS[level](t)).join(', '),
      criteria.keywords.join(', '),
    ],
    place: () => {
      const { workload, location, earliestStart } = criteria;
      return [
        workload &&
          t('criteria.value.range', { from: workload.minPercent, to: workload.maxPercent }),
        location.origin,
        location.maxCommuteMinutes !== undefined &&
          t('criteria.value.minutes', { value: location.maxCommuteMinutes }),
        location.remote !== 'any' && REMOTE_LABELS[location.remote](t),
        earliestStart && t('criteria.value.from', { date: formatDateInput(earliestStart) }),
      ];
    },
    pay: () => {
      const { salary, industries, companies, freeText } = criteria;
      return [
        salary &&
          t('criteria.value.salary', {
            currency: salary.currency,
            amount: salary.minimum,
            period: PERIODS[salary.period](t),
          }),
        [...industries.prefer, ...companies.prefer].join(', '),
        freeText,
      ];
    },
  }[group]();
  return parts.filter(Boolean).join(' · ');
}
