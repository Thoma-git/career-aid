// The rules each data schema adds beyond its shape, with Jane Doe's data (docs/design/persona.md).
import { describe, expect, it } from 'vitest';

import { Application } from './application';
import { Criteria, DEFAULT_WEIGHTS, SOFT_DIMENSIONS, emptyCriteria } from './criteria';
import { CvVariant, Theme } from './cv';
import { DocumentRecord } from './document';
import { Job } from './job';
import { Letter } from './letter';
import { MasterProfile } from './profile';
import { RunLog, Schedule } from './searches';
import { SalaryEstimate } from './evaluation';
import { Email, HttpUrl, RelativePath, Tag, Text } from './shared';

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

const ID = '01JF8Z3K4M5N6P7Q8R9S0T1V2W';
const ID2 = '01JF8Z3K4M5N6P7Q8R9S0T1V2X';
const AT = '2026-12-04T09:30:00+01:00';
const SHA = 'a'.repeat(64);

describe('shared building blocks', () => {
  it('Text needs a non-space character', () => {
    expect(ok(Text, 'Jane')).toBe(true);
    expect(ok(Text, '')).toBe(false);
    expect(ok(Text, ' \n\t')).toBe(false);
  });

  it('HttpUrl accepts only absolute http(s) URLs', () => {
    expect(ok(HttpUrl, 'https://example.com/jobs/42?ref=a')).toBe(true);
    expect(ok(HttpUrl, 'http://example.com')).toBe(true);
    for (const bad of [
      'javascript:alert(1)',
      'file:///home/jane/cv.pdf',
      'ftp://example.com',
      ' https://example.com',
      'https://example.com\n',
      'https://example.com/a b',
      'example.com',
      '/jobs/42',
      '',
    ]) {
      expect(ok(HttpUrl, bad), bad).toBe(false);
    }
  });

  it('Email checks only for one @ between text', () => {
    expect(ok(Email, 'jane.doe@example.com')).toBe(true);
    expect(ok(Email, 'jane+jobs@example')).toBe(true);
    for (const bad of ['jane', '@example.com', 'jane@', 'jane doe@example.com', 'a@b@c']) {
      expect(ok(Email, bad), bad).toBe(false);
    }
  });

  it('RelativePath stays inside its folder', () => {
    for (const good of ['photo.jpg', 'prep/round-1.md', 'files/Zeugnis 2024.pdf', '.hidden/a']) {
      expect(ok(RelativePath, good), good).toBe(true);
    }
    for (const bad of [
      '../secret',
      'x\n/../../etc/passwd',
      'a\tb',
      'a/../../b',
      'a/./b',
      '.',
      '/etc/passwd',
      'C:/Users/jane',
      'a\\b',
      'a//b',
      'a/',
      '',
    ]) {
      expect(ok(RelativePath, bad), bad).toBe(false);
    }
  });
});

describe('MasterProfile', () => {
  const minimal = {
    person: { firstName: 'Jane', lastName: 'Doe', email: 'jane.doe@example.com' },
    headlines: [],
    summaries: [],
    links: [],
    experience: [],
    education: [],
    projects: [],
    skills: [],
    languages: [],
    certificates: [],
    awards: [],
    volunteering: [],
    publications: [],
    references: [],
    interests: [],
  };

  it('accepts a profile with no items yet, and no schemaVersion (the manifest carries it)', () => {
    expect(ok(MasterProfile, minimal)).toBe(true);
    expect(ok(MasterProfile, { ...minimal, schemaVersion: 1 })).toBe(false);
  });

  it('keeps provenance on the item and requires it', () => {
    const experience = {
      id: ID,
      organisation: 'Universität Reusstal',
      role: { en: 'Teaching assistant', de: 'Hilfsassistentin' },
      start: '2025-09',
      employmentType: 'teaching-assistant',
      workloadPercent: 20,
      bullets: [
        { id: ID2, text: { en: 'Ran weekly exercise sessions for 40 students' }, tags: [] },
      ],
      tags: ['teaching'],
      visibility: ['cv'],
    };
    const verified = { source: 'cv-import', verified: true, verifiedAt: AT };
    expect(ok(MasterProfile, { ...minimal, experience: [experience] })).toBe(false);
    expect(
      ok(MasterProfile, { ...minimal, experience: [{ ...experience, provenance: verified }] }),
    ).toBe(true);
    expect(
      ok(MasterProfile, {
        ...minimal,
        experience: [
          { ...experience, provenance: { source: 'manual', verified: false, verifiedAt: AT } },
        ],
      }),
    ).toBe(false);
  });
});

describe('Criteria', () => {
  const criteria = {
    roles: ['software engineer'],
    keywords: [],
    excludeKeywords: [],
    seniority: ['student'],
    workload: { minPercent: 40, maxPercent: 60 },
    location: {
      origin: 'Lucerne',
      maxCommuteMinutes: 60,
      transport: 'public',
      remote: 'hybrid-ok',
    },
    industries: { prefer: [], avoid: [] },
    companies: { prefer: [], avoid: [] },
    freeText: '',
    weights: DEFAULT_WEIGHTS,
  };

  it('needs a weight for every soft dimension, and the defaults add up to 100', () => {
    expect(ok(Criteria, criteria)).toBe(true);
    const missingOne = Object.fromEntries(
      Object.entries(DEFAULT_WEIGHTS).filter(([dimension]) => dimension !== 'growth'),
    );
    expect(ok(Criteria, { ...criteria, weights: missingOne })).toBe(false);
    expect(Object.keys(DEFAULT_WEIGHTS)).toEqual([...SOFT_DIMENSIONS]);
    expect(Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('refuses weights that are all 0: the fit score would have nothing to weigh', () => {
    const zero = Object.fromEntries(SOFT_DIMENSIONS.map((dimension) => [dimension, 0]));
    expect(ok(Criteria, { ...criteria, weights: zero })).toBe(false);
    expect(ok(Criteria, { ...criteria, weights: { ...zero, skills: 1 } })).toBe(true);
  });

  it('accepts criteria with nothing set yet', () => {
    expect(ok(Criteria, emptyCriteria())).toBe(true);
  });

  it('refuses a workload range out of order', () => {
    expect(ok(Criteria, { ...criteria, workload: { minPercent: 80, maxPercent: 40 } })).toBe(false);
    expect(
      ok(Criteria, {
        ...criteria,
        workload: { minPercent: 40, maxPercent: 60, strongFitMaxPercent: 50 },
      }),
    ).toBe(false);
    expect(
      ok(Criteria, {
        ...criteria,
        workload: { minPercent: 40, maxPercent: 60, strongFitMaxPercent: 80 },
      }),
    ).toBe(true);
  });

  it('refuses a workload above 100 % and transport other than public', () => {
    expect(ok(Criteria, { ...criteria, workload: { minPercent: 40, maxPercent: 120 } })).toBe(
      false,
    );
    expect(
      ok(Criteria, { ...criteria, location: { ...criteria.location, transport: 'car' } }),
    ).toBe(false);
  });
});

describe('Job', () => {
  const job = {
    id: ID,
    sources: [{ kind: 'link', url: 'https://jobs.example.com/42', seenAt: AT }],
    company: 'Example Analytics AG',
    title: 'Working Student Data Engineering (40–60 %)',
    location: 'Zug',
    postingLanguage: 'de',
    postedAtConfidence: 'stated',
    summary: '',
    responsibilities: [],
    requirements: [],
    niceToHave: [],
    requiredDocuments: ['Notenauszug'],
    fingerprint: 'example-analytics|working student data engineering|zug',
    state: 'new',
  };

  it('needs at least one source, and takes any language tag for the posting', () => {
    expect(ok(Job, job)).toBe(true);
    expect(ok(Job, { ...job, sources: [] })).toBe(false);
    expect(ok(Job, { ...job, postingLanguage: 'fr' })).toBe(true);
    expect(ok(Job, { ...job, postingLanguage: 'French' })).toBe(false);
  });

  it('refuses a stated salary or workload whose min is above its max', () => {
    const salary = { currency: 'CHF', period: 'hour', text: 'CHF 30–35 per hour' };
    expect(ok(Job, { ...job, statedSalary: { ...salary, min: 30, max: 35 } })).toBe(true);
    expect(ok(Job, { ...job, statedSalary: { ...salary, min: 35, max: 30 } })).toBe(false);
    expect(ok(Job, { ...job, statedSalary: { ...salary, max: 30 } })).toBe(true);
    expect(ok(Job, { ...job, workload: { minPercent: 60, maxPercent: 40 } })).toBe(false);
  });

  it('takes dismiss reasons from the fixed list only', () => {
    expect(ok(Job, { ...job, state: 'dismissed', dismissal: { reason: 'workload', at: AT } })).toBe(
      true,
    );
    expect(ok(Job, { ...job, state: 'dismissed', dismissal: { reason: 'boring', at: AT } })).toBe(
      false,
    );
  });
});

describe('Letter', () => {
  const letter = {
    id: ID,
    type: 'cover-letter',
    language: 'de',
    body: 'Sehr geehrte Damen und Herren',
    readiness: 'generated',
    review: { notes: '' },
    createdAt: AT,
    updatedAt: AT,
  };

  it('stores the form question only on a form answer (decision 0015)', () => {
    const form = { question: 'Why do you want to work with us?', charLimit: 1000 };
    expect(ok(Letter, letter)).toBe(true);
    expect(ok(Letter, { ...letter, form })).toBe(false);
    expect(ok(Letter, { ...letter, type: 'form-answer' })).toBe(false);
    expect(ok(Letter, { ...letter, type: 'form-answer', form })).toBe(true);
    expect(ok(Letter, { ...letter, type: 'poem' })).toBe(false);
  });
});

describe('CvVariant and Theme', () => {
  it('derives from the master profile or from another variant, nothing else', () => {
    const variant = {
      id: ID,
      name: 'Data Engineering DE',
      language: 'de',
      themeId: ID2,
      sections: [],
      readiness: 'needs-work',
      review: { sectionsRead: ['experience'], notes: '', changedSinceApproval: false },
      createdAt: AT,
      updatedAt: AT,
    };
    expect(ok(CvVariant, { ...variant, derivedFrom: { kind: 'master' } })).toBe(true);
    expect(ok(CvVariant, { ...variant, derivedFrom: { kind: 'variant', id: ID } })).toBe(true);
    expect(ok(CvVariant, { ...variant, derivedFrom: { kind: 'variant' } })).toBe(false);
    expect(ok(CvVariant, { ...variant, derivedFrom: { kind: 'master', id: ID } })).toBe(false);
  });

  it('takes a built-in template or a user template name, and a #RRGGBB accent', () => {
    const theme = {
      id: ID,
      name: 'Calm',
      template: 'classic',
      accentColor: '#4F5BD5',
      font: 'Inter',
      baseSizePt: 10,
      marginsMm: 18,
      photo: false,
      personalDetails: ['workPermit'],
      dateFormat: 'MM.yyyy',
      sectionOrder: ['summary', 'experience', 'education'],
      maxPages: 2,
    };
    expect(ok(Theme, theme)).toBe(true);
    expect(ok(Theme, { ...theme, template: 'my-template' })).toBe(true);
    expect(ok(Theme, { ...theme, template: 'Modern_CV' })).toBe(true);
    expect(ok(Theme, { ...theme, template: '../evil' })).toBe(false);
    expect(ok(Theme, { ...theme, accentColor: 'indigo' })).toBe(false);
    expect(ok(Theme, { ...theme, maxPages: 4 })).toBe(false);
    expect(ok(Theme, { ...theme, sectionOrder: ['hobbies'] })).toBe(false);
  });
});

describe('Application, documents and runs', () => {
  it('refuses a snapshot file path that leaves the snapshot or a bad hash', () => {
    const app = {
      id: ID,
      jobId: ID2,
      createdAt: AT,
      status: 'submitted',
      statusHistory: [{ status: 'submitted', at: AT }],
      checklist: [],
      letterIds: [],
      rounds: [],
      processKnown: false,
      contacts: [],
      reminders: [],
      notes: '',
    };
    const submission = (path: string, sha256: string) => ({
      submissions: [{ id: ID, at: AT, channel: 'portal', files: [{ path, sha256, role: 'cv' }] }],
    });
    expect(ok(Application, { ...app, ...submission('cv.pdf', SHA) })).toBe(true);
    expect(ok(Application, { ...app, ...submission('../cv.pdf', SHA) })).toBe(false);
    expect(ok(Application, { ...app, ...submission('cv.pdf', SHA.toUpperCase()) })).toBe(false);
    expect(ok(Application, { ...app, status: 'hired' })).toBe(false);
  });

  it('describes document files by size and MIME type', () => {
    const doc = {
      id: ID,
      title: 'Notenauszug MSc',
      category: 'transcript',
      files: [
        { path: 'transcript.pdf', sha256: SHA, sizeBytes: 120_000, mimeType: 'application/pdf' },
      ],
      tags: [],
      sensitive: true,
    };
    expect(ok(DocumentRecord, doc)).toBe(true);
    expect(ok(DocumentRecord, { ...doc, files: [{ ...doc.files[0], sizeBytes: -1 }] })).toBe(false);
    expect(ok(DocumentRecord, { ...doc, files: [{ ...doc.files[0], mimeType: 'pdf' }] })).toBe(
      false,
    );
  });

  it('Schedule needs five cron fields and an IANA time zone', () => {
    expect(ok(Schedule, { cron: '30 7 * * 1-5', timeZone: 'Europe/Zurich' })).toBe(true);
    expect(ok(Schedule, { cron: '30 7 * * 1-5', timeZone: 'UTC' })).toBe(true);
    expect(ok(Schedule, { cron: '30  7 * * 1-5', timeZone: 'America/Argentina/Salta' })).toBe(true);
    expect(ok(Schedule, { cron: '30 7 * * 1-5', timeZone: 'EST5EDT' })).toBe(true);
    expect(ok(Schedule, { cron: '30 7 * *', timeZone: 'Europe/Zurich' })).toBe(false);
    expect(ok(Schedule, { cron: '0 30 7 * * 1-5', timeZone: 'Europe/Zurich' })).toBe(false);
    expect(ok(Schedule, { cron: '30 7 * * 1-5', timeZone: '+01:00' })).toBe(false);
  });

  it('a run log counts candidates and gives every rejection a reason', () => {
    const run = {
      id: ID,
      kind: 'saved-search',
      savedSearchId: ID2,
      startedAt: AT,
      finishedAt: AT,
      result: 'completed',
      queries: ['Werkstudent Data Engineering Luzern'],
      candidatesFound: 14,
      recommended: [],
      nearMisses: [],
      rejected: [
        { title: 'Data Engineer', company: 'Example AG', reason: '80–100 %, outside workload' },
      ],
    };
    expect(ok(RunLog, run)).toBe(true);
    expect(
      ok(RunLog, { ...run, rejected: [{ title: 'Data Engineer', company: 'Example AG' }] }),
    ).toBe(false);
    expect(ok(RunLog, { ...run, candidatesFound: -1 })).toBe(false);
    expect(ok(RunLog, { ...run, stopReason: 'budget' })).toBe(false);
    expect(ok(RunLog, { ...run, result: 'stopped' })).toBe(false);
    expect(ok(RunLog, { ...run, result: 'stopped', stopReason: 'search-quota' })).toBe(true);
  });
});

describe('SalaryEstimate', () => {
  it('keeps low ≤ median ≤ high', () => {
    const estimate = {
      currency: 'CHF',
      period: 'hour',
      basis: 'fte',
      low: 28,
      median: 32,
      high: 36,
      confidence: 'medium',
      sources: [],
      reasoning: '',
    };
    expect(ok(SalaryEstimate, estimate)).toBe(true);
    expect(ok(SalaryEstimate, { ...estimate, median: 40 })).toBe(false);
    expect(ok(SalaryEstimate, { ...estimate, low: 37 })).toBe(false);
  });
});

describe('Tag', () => {
  it('joins words with single spaces only', () => {
    expect(ok(Tag, 'machine learning')).toBe(true);
    expect(ok(Tag, 'machine  learning')).toBe(false);
  });
});
