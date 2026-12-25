import type { MasterProfile } from '@career-aid/core';
import { describe, expect, it } from 'vitest';

import {
  bulletKind,
  courseKind,
  educationKind,
  experienceKind,
  formatDateInput,
  isDirty,
  mergeForm,
  parseDateInput,
  personKind,
  projectKind,
  referenceKind,
  skillKind,
} from './profile-form';

const ID = '01M8R9W9Z8JANE000000000201';
const DOC = '01M8R9W9Z8JANE000000000901';

const job: MasterProfile['experience'][number] = {
  id: ID,
  provenance: { source: 'cv-import', verified: false },
  organisation: 'Quellwerk Software AG',
  role: { en: 'Software engineering intern' },
  location: 'Bern',
  start: '2024-08',
  end: '2025-06',
  employmentType: 'internship',
  workloadPercent: 100,
  bullets: [{ id: '01M8R9W9Z8JANE000000000205', text: { en: 'Built a calendar' }, tags: [] }],
  tags: ['typescript', 'software engineering'],
  visibility: ['cv'],
};

const school: MasterProfile['education'][number] = {
  id: ID,
  provenance: { source: 'manual', verified: true },
  institution: 'Hochschule Aaregg',
  degree: { en: 'Bachelor of Science' },
  field: { en: 'Computer Science' },
  start: '2021-09',
  thesis: { title: { en: 'Bus delays' }, grade: '5.5' },
  courses: [],
  bullets: [],
  transcriptDocumentId: DOC,
  tags: [],
  visibility: ['cv'],
};

describe('dates', () => {
  it.each([
    ['02.2026', '2026-02'],
    ['2/2026', '2026-02'],
    ['2026-02', '2026-02'],
    ['3.2.2026', '2026-02-03'],
    ['2026-02-03', '2026-02-03'],
    [' 02.2026 ', '2026-02'],
  ])('reads %s', (typed, iso) => {
    expect(parseDateInput(typed)).toBe(iso);
  });

  it('leaves text it cannot read as typed, for the schema to refuse', () => {
    expect(parseDateInput('last summer')).toBe('last summer');
  });

  it('shows a stored date the way it reads it back', () => {
    for (const iso of ['2026-02', '2026-02-03']) {
      expect(parseDateInput(formatDateInput(iso))).toBe(iso);
    }
    expect(formatDateInput('2026-02')).toBe('02.2026');
  });
});

describe('a form of an item', () => {
  it('gives the same item back when nothing was changed', () => {
    expect(experienceKind.build(experienceKind.toForm(job), job)).toEqual({ ok: true, item: job });
    expect(educationKind.build(educationKind.toForm(school), school)).toEqual({
      ok: true,
      item: school,
    });
  });

  it('keeps what the form does not show: id, provenance, bullets, the transcript', () => {
    const form = { ...educationKind.toForm(school), institution: 'Universität Reusstal' };
    const built = educationKind.build(form, school);
    expect(built).toEqual({ ok: true, item: { ...school, institution: 'Universität Reusstal' } });
  });

  it('leaves a value alone that its input cannot show in full, until it is edited', () => {
    const project: MasterProfile['projects'][number] = {
      id: ID,
      provenance: { source: 'manual', verified: true },
      name: 'Office',
      description: { en: 'x' },
      bullets: [],
      tech: ['Microsoft Office (Word, Excel)'],
      tags: ['a,b'],
      visibility: ['cv'],
    };
    const form = { ...projectKind.toForm(project), name: 'Office tools' };
    expect(projectKind.build(form, project)).toEqual({
      ok: true,
      item: { ...project, name: 'Office tools' },
    });
  });

  it('drops a cleared optional field instead of storing an empty text', () => {
    const form = { ...experienceKind.toForm(job), location: '  ', end: '', workloadPercent: '' };
    const built = experienceKind.build(form, job);
    if (!built.ok) throw new Error('expected an item');
    expect(Object.keys(built.item)).not.toContain('location');
    expect(Object.keys(built.item)).not.toContain('end');
    expect(Object.keys(built.item)).not.toContain('workloadPercent');
  });

  it('drops a thesis once all its fields are empty, and asks for its title otherwise', () => {
    const form = educationKind.toForm(school);
    const empty = { title: { de: '', en: '' }, grade: '', url: '' };
    const built = educationKind.build({ ...form, thesis: empty }, school);
    expect(built.ok && built.item.thesis).toBe(undefined);
    expect(educationKind.build({ ...form, thesis: { ...empty, grade: '5' } }, school)).toEqual({
      ok: false,
      errors: { 'thesis.title': 'required' },
    });
  });

  it('names each missing required field of a new item', () => {
    expect(experienceKind.build(experienceKind.empty(), null)).toEqual({
      ok: false,
      errors: { organisation: 'required', role: 'required', start: 'required' },
    });
    expect(projectKind.build(projectKind.empty(), null)).toEqual({
      ok: false,
      errors: { name: 'required', description: 'required' },
    });
  });

  it('tells a wrong value from a missing one', () => {
    const form = { ...experienceKind.toForm(job), start: 'soon', workloadPercent: '140' };
    expect(experienceKind.build(form, job)).toEqual({
      ok: false,
      errors: { start: 'format', workloadPercent: 'format' },
    });
    expect(
      experienceKind.build({ ...experienceKind.toForm(job), workloadPercent: 'half' }, job),
    ).toEqual({ ok: false, errors: { workloadPercent: 'format' } });
  });

  it('a new item is typed by the person: confirmed, on the CV, nothing in its lists', () => {
    const form = {
      ...experienceKind.empty(),
      organisation: 'Quellwerk',
      role: { de: '', en: 'Developer' },
      start: '01.2026',
    };
    const built = experienceKind.build(form, null, '2026-12-25T10:00:00.000Z');
    expect(built).toMatchObject({
      ok: true,
      item: {
        provenance: { source: 'manual', verified: true, verifiedAt: '2026-12-25T10:00:00.000Z' },
        role: { en: 'Developer' },
        start: '2026-01',
        bullets: [],
        visibility: ['cv'],
      },
    });
  });

  it('reads tags in any case and spacing, once each; tech keeps its case', () => {
    const form = {
      ...projectKind.empty(),
      name: 'Dashboard',
      description: { de: '', en: 'x' },
      tags: 'Python,  Machine   Learning, python,',
      tech: 'TypeScript, React',
    };
    const built = projectKind.build(form, null);
    expect(built.ok && built.item.tags).toEqual(['python', 'machine learning']);
    expect(built.ok && built.item.tech).toEqual(['TypeScript', 'React']);
  });

  it('adds https:// to an address typed without it, and refuses another scheme', () => {
    const form = {
      ...projectKind.empty(),
      name: 'Dashboard',
      description: { de: '', en: 'x' },
      url: 'janedoe.example.com/app',
    };
    const built = projectKind.build(form, null);
    expect(built.ok && built.item.url).toBe('https://janedoe.example.com/app');
    expect(projectKind.build({ ...form, url: 'file:///etc' }, null)).toEqual({
      ok: false,
      errors: { url: 'format' },
    });
  });

  it('a bullet keeps commas in its results, one per line', () => {
    const form = { ...bulletKind.empty(), text: { de: 'x', en: '' }, metrics: 'CHF 4,800\n\n12 %' };
    const built = bulletKind.build(form, null);
    expect(built.ok && built.item.metrics).toEqual(['CHF 4,800', '12 %']);
  });

  it('a course takes its credits with a comma or a point', () => {
    const form = { ...courseKind.empty(), name: { de: '', en: 'Statistics' }, credits: '7,5' };
    const built = courseKind.build(form, null);
    expect(built.ok && built.item.credits).toBe(7.5);
  });
});

describe('the forms of the other sections', () => {
  it('a skill needs a category; its level is stored as a number, its evidence starts empty', () => {
    const form = { ...skillKind.empty(), name: 'Python' };
    expect(skillKind.build(form, null)).toEqual({ ok: false, errors: { category: 'required' } });
    const built = skillKind.build(
      { ...form, category: 'language', level: '4', years: '2,5' },
      null,
    );
    expect(built).toMatchObject({
      ok: true,
      item: { level: 4, years: 2.5, evidence: [], provenance: { verified: true } },
    });
  });

  it('a new reference keeps its contact details off the CV until told otherwise', () => {
    const form = { ...referenceKind.empty(), name: 'Marco', relation: { de: '', en: 'Manager' } };
    const built = referenceKind.build(form, null);
    expect(built.ok && built.item.shareMode).toBe('on-request');
  });

  it('a person keeps the photo, drops an emptied address and refuses a wrong email', () => {
    const person = {
      firstName: 'Jane',
      lastName: 'Doe',
      address: { city: 'Luzern' },
      photo: 'photo.jpg',
    };
    const form = personKind.toForm(person);
    const moved = { ...form, address: { ...form.address, city: ' ' } };
    expect(personKind.build(moved, person)).toEqual({
      ok: true,
      item: { firstName: 'Jane', lastName: 'Doe', photo: 'photo.jpg' },
    });
    expect(personKind.build({ ...form, email: 'jane' }, person)).toEqual({
      ok: false,
      errors: { email: 'format' },
    });
  });
});

describe('unsaved text and a newer item', () => {
  const base = experienceKind.toForm(job);

  it('is unsaved only when the item would differ', () => {
    expect(isDirty(experienceKind, base, base)).toBe(false);
    expect(isDirty(experienceKind, base, { ...base, organisation: `${base.organisation} ` })).toBe(
      false,
    );
    expect(isDirty(experienceKind, base, { ...base, organisation: 'Other' })).toBe(true);
  });

  it('takes the newer value where the person changed nothing, and keeps their text elsewhere', () => {
    const current = { ...base, organisation: 'Typing…', role: { de: 'Prakt', en: base.role.en } };
    const incoming = {
      ...base,
      organisation: 'Edited outside',
      location: 'Zug',
      role: { de: '', en: 'Intern' },
    };
    expect(mergeForm(base, current, incoming)).toEqual({
      ...base,
      organisation: 'Typing…',
      location: 'Zug',
      role: { de: 'Prakt', en: 'Intern' },
    });
  });
});
