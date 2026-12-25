import { PROFILE_SECTIONS } from '@career-aid/core';
import { expect, it, vi } from 'vitest';

import { isProfilePage, PROFILE_PAGES } from './profile-pages';
import { unconfirmedTotal } from './profile-query';

vi.mock('@/trpc', () => ({ trpc: {} }));
const { sectionDef, shorten } = await import('./profile-sections');

it('every section of the profile has exactly one page', () => {
  expect(Object.values(PROFILE_PAGES).flat().sort()).toEqual([...PROFILE_SECTIONS].sort());
  expect(isProfilePage('skills')).toBe(true);
  expect(isProfilePage('headlines')).toBe(false);
  expect(isProfilePage('toString')).toBe(false);
});

it('a new entry of every section starts confirmed, once its required fields are filled', () => {
  for (const section of PROFILE_SECTIONS) {
    const built = sectionDef(section).kind.build(sectionDef(section).kind.empty(), null);
    // Every section needs something, but never the person's word on where the entry came from.
    expect(built.ok, section).toBe(false);
    expect(!built.ok && Object.keys(built.errors), section).not.toContain('provenance');
  }
});

it('cuts a long text at a word', () => {
  expect(shorten('Short', 10)).toBe('Short');
  expect(shorten('Computer science student', 12)).toBe('Computer …');
});

it('counts the unconfirmed entries of the whole profile, and none without one', () => {
  expect(unconfirmedTotal(undefined)).toBe(0);
  expect(unconfirmedTotal({ outcome: 'loaded', profile: null })).toBe(0);
  const lists = Object.fromEntries(PROFILE_SECTIONS.map((name) => [name, []]));
  const item = (verified: boolean) => ({ provenance: { source: 'cv-import', verified } });
  const profile = {
    ...lists,
    person: { firstName: 'Jane', lastName: 'Doe' },
    skills: [item(false), item(true)],
    languages: [item(false)],
  };
  expect(unconfirmedTotal({ outcome: 'loaded', profile } as never)).toBe(2);
});
