import type { MasterProfile } from '@career-aid/core';
import { describe, expect, it, vi } from 'vitest';

import { bulletKind, experienceKind, personKind } from './profile-form';

vi.mock('@/trpc', () => ({ trpc: {} }));
const {
  degreeText,
  evidenceEntries,
  linkEvidence,
  searchEvidence,
  moveEntry,
  neighbourOf,
  periodText,
  pickText,
  saveEdit,
  skillsProvenBy,
} = await import('./profile');

const JOB = '01M8R9W9Z8JANE000000000201';
const BULLET = '01M8R9W9Z8JANE000000000202';
const SCHOOL = '01M8R9W9Z8JANE000000000301';
const COURSE = '01M8R9W9Z8JANE000000000302';
const manual = { source: 'manual', verified: true } as const;

const profile: MasterProfile = {
  person: { firstName: 'Jane', lastName: 'Doe' },
  headlines: [],
  summaries: [],
  links: [],
  experience: [
    {
      id: JOB,
      provenance: manual,
      organisation: 'Quellwerk Software AG',
      role: { en: 'Intern' },
      start: '2024-08',
      bullets: [{ id: BULLET, text: { en: 'Built a calendar' }, tags: [] }],
      tags: [],
      visibility: ['cv'],
    },
  ],
  education: [
    {
      id: SCHOOL,
      provenance: manual,
      institution: 'Universität Reusstal',
      degree: { de: 'Master' },
      field: { de: 'Informatik' },
      start: '2025-09',
      courses: [{ id: COURSE, name: { en: 'Statistics' }, tags: [] }],
      bullets: [],
      tags: [],
      visibility: ['cv'],
    },
  ],
  projects: [],
  skills: [
    ['01M8R9W9Z8JANE000000000501', [JOB]],
    ['01M8R9W9Z8JANE000000000502', [COURSE, JOB]],
    ['01M8R9W9Z8JANE000000000503', []],
  ].map(([id, evidence]) => ({
    id: id as string,
    provenance: manual,
    name: 'Python',
    category: 'language' as const,
    evidence: evidence as string[],
    tags: [],
  })),
  languages: [],
  certificates: [],
  awards: [],
  volunteering: [],
  publications: [],
  references: [],
  interests: [],
};

describe('saveEdit', () => {
  const [job] = profile.experience;
  if (!job) throw new Error('no job');
  const base = experienceKind.toForm(job);
  const form = { ...base, organisation: 'Quellwerk' };

  it('replaces the item as it is now, so a bullet added meanwhile stays', () => {
    const newer = structuredClone(profile);
    newer.experience[0]?.bullets.push({ id: COURSE, text: { en: 'New' }, tags: [] });
    const edit = saveEdit(experienceKind, { section: 'experience' }, newer, JOB, form, base);
    expect(edit).toMatchObject({ op: 'update', section: 'experience' });
    expect(edit?.op === 'update' && edit.item).toEqual({
      ...newer.experience[0],
      organisation: 'Quellwerk',
    });
  });

  it('changes only what the person changed: an outside edit to another field stays', () => {
    const newer = structuredClone(profile);
    const [outside] = newer.experience;
    if (outside) outside.location = 'Zug';
    const edit = saveEdit(experienceKind, { section: 'experience' }, newer, JOB, form, base);
    expect(edit?.op === 'update' && edit.item).toEqual({ ...outside, organisation: 'Quellwerk' });
  });

  it('adds a new item on top of its section, without an id', () => {
    const edit = saveEdit(experienceKind, { section: 'experience' }, profile, null, form, base);
    expect(edit).toMatchObject({ op: 'add', section: 'experience', at: 0 });
    expect(edit?.op === 'add' && Object.keys(edit.item)).not.toContain('id');
  });

  it('addresses a bullet inside its item, and adds a new one at the end', () => {
    const target = { section: 'experience', itemId: JOB, list: 'bullets' } as const;
    const text = { ...bulletKind.empty(), text: { de: '', en: 'Tested it' } };
    expect(saveEdit(bulletKind, target, profile, BULLET, text, bulletKind.empty())).toEqual({
      op: 'update',
      ...target,
      item: { id: BULLET, text: { en: 'Tested it' }, tags: [] },
    });
    const added = saveEdit(bulletKind, target, profile, null, text, bulletKind.empty());
    expect(added).toEqual({ op: 'add', ...target, item: { text: { en: 'Tested it' }, tags: [] } });
  });

  it('saves the person with what the form does not show, and with outside edits to other fields', () => {
    const newer = structuredClone(profile);
    newer.person = { ...newer.person, photo: 'photo.jpg', phone: '079' };
    const before = personKind.toForm(profile.person);
    const typed = { ...before, address: { ...before.address, city: 'Luzern' } };
    expect(saveEdit(personKind, { section: 'person' }, newer, 'person', typed, before)).toEqual({
      op: 'set-person',
      person: { ...newer.person, address: { city: 'Luzern' } },
    });
    const nameless = { ...typed, lastName: '' };
    expect(
      saveEdit(personKind, { section: 'person' }, newer, 'person', nameless, before),
    ).toBeNull();
  });

  it('is null when the item is gone, or no longer fits', () => {
    expect(
      saveEdit(experienceKind, { section: 'experience' }, profile, COURSE, form, base),
    ).toBeNull();
    const broken = { ...form, start: 'soon' };
    expect(
      saveEdit(experienceKind, { section: 'experience' }, profile, JOB, broken, base),
    ).toBeNull();
  });
});

it('counts the skills an item proves, through its courses too, each once', () => {
  expect(skillsProvenBy(profile, JOB)).toBe(2);
  expect(skillsProvenBy(profile, SCHOOL)).toBe(1);
  expect(skillsProvenBy(profile, BULLET)).toBe(0);
});

it('moves an entry of a section or of a list inside an item, leaving the original alone', () => {
  const two = structuredClone(profile);
  two.experience[0]?.bullets.push({ id: COURSE, text: { en: 'Second' }, tags: [] });
  const target = { section: 'experience', itemId: JOB, list: 'bullets' } as const;
  const moved = moveEntry(two, target, COURSE, 0);
  expect(moved.experience[0]?.bullets.map((b) => b.id)).toEqual([COURSE, BULLET]);
  expect(two.experience[0]?.bullets.map((b) => b.id)).toEqual([BULLET, COURSE]);
});

it('names the entry that takes the focus when one goes: the next, else the one before', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  expect(neighbourOf(list, 'b')).toBe('c');
  expect(neighbourOf(list, 'c')).toBe('b');
  expect(neighbourOf([{ id: 'a' }], 'a')).toBeUndefined();
});

it('shows a text in the UI language, or in the one there is', () => {
  expect(pickText({ de: 'Praktikant', en: 'Intern' }, 'de')).toBe('Praktikant');
  expect(pickText({ en: 'Intern' }, 'de')).toBe('Intern');
  const [school] = profile.education;
  expect(school && degreeText(school, 'en')).toBe('Master, Informatik');
});

it('writes a period with an open end, a single date, or nothing', () => {
  expect(periodText({ start: '2024-08', end: '2025-06' }, 'now')).toBe('08.2024 – 06.2025');
  expect(periodText({ start: '2026-02' }, 'now')).toBe('02.2026 – now');
  expect(periodText({ end: '2026-02' }, 'now')).toBe('02.2026');
  expect(periodText({}, 'now')).toBe('');
});

describe('evidence', () => {
  it('lists what can prove a skill; a course is as confirmed as its education', () => {
    const two = structuredClone(profile);
    const [school] = two.education;
    if (school) school.provenance = { source: 'cv-import', verified: false };
    const place = 'Universität Reusstal';
    expect(evidenceEntries(two, 'en')).toEqual([
      {
        id: JOB,
        group: 'experience',
        title: 'Intern',
        place: 'Quellwerk Software AG',
        verified: true,
      },
      { id: SCHOOL, group: 'education', title: 'Master, Informatik', place, verified: false },
      { id: COURSE, group: 'courses', title: 'Statistics', place, verified: false },
    ]);
  });

  it('is linked once and unlinked, on the one skill', () => {
    const [first] = profile.skills;
    const evidence = (after: MasterProfile) => after.skills.map((skill) => skill.evidence);
    const id = first?.id ?? '';
    expect(evidence(linkEvidence(profile, id, COURSE, true))).toEqual([
      [JOB, COURSE],
      [COURSE, JOB],
      [],
    ]);
    expect(evidence(linkEvidence(profile, id, JOB, true))[0]).toEqual([JOB]);
    expect(evidence(linkEvidence(profile, id, JOB, false))[0]).toEqual([]);
  });

  it('is searched by words of the title and the place, in any case and order', () => {
    const entries = evidenceEntries(profile, 'en');
    const found = (query: string) => searchEvidence(entries, query).map((entry) => entry.id);
    expect(found('')).toHaveLength(3);
    expect(found('quellwerk INTERN')).toEqual([JOB]);
    expect(found('reusstal stat')).toEqual([COURSE]);
    expect(found('universitat reusstal')).toEqual([SCHOOL, COURSE]);
    expect(found('baker')).toEqual([]);
  });
});
