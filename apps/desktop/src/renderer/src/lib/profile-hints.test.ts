import type { MasterProfile } from '@career-aid/core';
import { describe, expect, it } from 'vitest';

import { itemHints, nestedHints, usesBothLanguages } from './profile-hints';

const ID = '01M8R9W9Z8JANE000000000401';
const provenance = { source: 'manual', verified: true } as const;
const project: MasterProfile['projects'][number] = {
  id: ID,
  provenance,
  name: 'Dashboard',
  description: { en: 'Predicts delays' },
  bullets: [],
  tech: [],
  tags: [],
  visibility: ['cv'],
};

describe('hints on an entry', () => {
  it('asks a project for a date and a link, until it has one of each', () => {
    expect(itemHints('projects', project)).toEqual(['no-date', 'no-link']);
    const done = { ...project, start: '2024-09', repoUrl: 'https://git.example.com/x' };
    expect(itemHints('projects', done)).toEqual([]);
  });

  it('asks an award for its date, and an interest for nothing', () => {
    const award = { id: ID, provenance, name: { en: 'Prize' } };
    expect(itemHints('awards', award)).toEqual(['no-date']);
    expect(itemHints('awards', { ...award, date: '2024-09' })).toEqual([]);
    expect(itemHints('interests', { id: ID, provenance, text: { en: 'Cycling' } })).toEqual([]);
  });
});

describe('hints on a bullet or course', () => {
  const bullet = (en: string, metrics?: string[]) => ({
    id: ID,
    text: { en },
    tags: [],
    ...(metrics && { metrics }),
  });

  it('asks a bullet for a result, unless it names a number or a result', () => {
    expect(nestedHints(bullet('Ran exercises'), false)).toEqual([{ kind: 'no-result' }]);
    expect(nestedHints(bullet('Ran exercises for 40 students'), false)).toEqual([]);
    expect(nestedHints(bullet('Ran exercises', ['a full room']), false)).toEqual([]);
    expect(nestedHints({ id: ID, name: { en: 'Statistics' }, tags: [] }, false)).toEqual([]);
  });

  it('names the missing language only in a profile that uses both', () => {
    const german = { kind: 'missing-language', lang: 'de' };
    expect(nestedHints(bullet('40 students'), true)).toEqual([german]);
    expect(nestedHints(bullet('40 students'), false)).toEqual([]);
  });
});

it('a profile uses both languages once each has a text anywhere, bullets included', () => {
  const empty = {
    headlines: [],
    summaries: [],
    links: [],
    experience: [],
    education: [],
    skills: [],
    languages: [],
    certificates: [],
    awards: [],
    volunteering: [],
    publications: [],
    references: [],
    interests: [],
  };
  const person = { firstName: 'Jane', lastName: 'Doe', address: { city: 'Luzern' } };
  const english: MasterProfile = { ...empty, person, projects: [project] };
  expect(usesBothLanguages(english)).toBe(false);
  const bullets = [{ id: ID, text: { de: 'Sagt Verspätungen voraus' }, tags: [] }];
  expect(usesBothLanguages({ ...english, projects: [{ ...project, bullets }] })).toBe(true);
});
