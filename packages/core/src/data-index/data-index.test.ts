import { describe, expect, it } from 'vitest';

import { SAMPLE_ID, sampleKey } from '../repository/testing/sample-key';
import { type DataIndex, INDEXED_KINDS, type IndexEntry, createDataIndex } from './data-index';
import { normalizeTerm } from './normalize-term';
import { Contact } from '../schema/contact';
import { sampleOf, sampleValue } from '../schema/testing/sample';

const JOB = SAMPLE_ID;
const JOB2 = '01JF0000000000000000000001';
const APP = '01JF00000000000000000000A0';
const COMPANY = '01JF00000000000000000000C0';

const job = (id: string, fields: Record<string, unknown> = {}) =>
  sampleValue('job', {
    id,
    title: 'Data Engineer',
    company: 'Example Analytics AG',
    location: 'Zürich',
    summary: 'Pipelines for a fictional retailer.',
    responsibilities: ['Build batch jobs'],
    requirements: ['Python', 'SQL'],
    niceToHave: ['dbt'],
    notes: undefined,
    ...fields,
  });

const ids = (hits: { kind: string; id: string }[]) => hits.map((h) => `${h.kind}:${h.id}`);

describe('normalizeTerm', () => {
  it('folds case, accents and ß', () => {
    expect(normalizeTerm('Zürich')).toBe('zurich');
    expect(normalizeTerm('STRASSE')).toBe('strasse');
    expect(normalizeTerm('Straße')).toBe('strasse');
    expect(normalizeTerm('Genève')).toBe('geneve');
  });
});

describe('DataIndex', () => {
  it('keeps typed maps per kind, keyed by the file key', () => {
    const index = createDataIndex();
    const value = job(JOB);
    index.put({ kind: 'job', key: { 'job-id': JOB }, value });
    const evaluation = sampleValue('evaluation');
    index.put({ kind: 'evaluation', key: { 'job-id': JOB }, value: evaluation });
    expect(index.jobs.get(JOB)).toBe(value);
    expect(index.evaluations.get(JOB)).toBe(evaluation);
    expect(index.jobs.size).toBe(1);
  });

  it('holds single files and clears them on remove', () => {
    const index = createDataIndex();
    const profile = sampleValue('profile');
    index.put({ kind: 'profile', key: {}, value: profile });
    expect(index.profile).toBe(profile);
    index.remove({ kind: 'profile', key: {} });
    expect(index.profile).toBeUndefined();
  });

  it('finds jobs by title, company, requirements and posting text', () => {
    const index = createDataIndex();
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB) });
    index.setPostingText(JOB, 'Wir arbeiten mit Kafka und Spark.');
    expect(ids(index.search('engineer'))).toEqual([`job:${JOB}`]);
    expect(ids(index.search('analytics'))).toEqual([`job:${JOB}`]);
    expect(ids(index.search('sql'))).toEqual([`job:${JOB}`]);
    expect(ids(index.search('kafka'))).toEqual([`job:${JOB}`]);
    expect(index.search('kotlin')).toEqual([]);
  });

  it('matches regardless of case and accents, by prefix and with small typos', () => {
    const index = createDataIndex();
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB) });
    expect(index.search('ZURICH')).toHaveLength(1);
    expect(index.search('engin')).toHaveLength(1);
    expect(index.search('enginer')).toHaveLength(1);
  });

  it('ranks a title match above a match in the text', () => {
    const index = createDataIndex();
    index.put({
      kind: 'job',
      key: { 'job-id': JOB },
      value: job(JOB, { title: 'Backend Developer' }),
    });
    index.put({
      kind: 'job',
      key: { 'job-id': JOB2 },
      value: job(JOB2, { title: 'Python Developer' }),
    });
    expect(index.search('python')[0]?.id).toBe(JOB2);
  });

  it('replaces an entry on put and drops it on remove', () => {
    const index = createDataIndex();
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB) });
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB, { title: 'Analyst' }) });
    expect(index.search('engineer')).toEqual([]);
    expect(index.search('analyst')).toHaveLength(1);
    index.setPostingText(JOB, 'Kafka');
    index.setPostingText(JOB, undefined);
    expect(index.search('kafka')).toEqual([]);
    index.remove({ kind: 'job', key: { 'job-id': JOB } });
    expect(index.jobs.size).toBe(0);
    expect(index.search('analyst')).toEqual([]);
  });

  it('keeps a posting text that arrives before its job', () => {
    const index = createDataIndex();
    index.setPostingText(JOB, 'Kafka');
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB) });
    expect(index.search('kafka')).toHaveLength(1);
  });

  it('finds an application by its job, in either load order', () => {
    const application = sampleValue('application', {
      id: APP,
      jobId: JOB,
      notes: 'Recruiter call went well',
    });
    for (const order of ['job first', 'application first']) {
      const index = createDataIndex();
      const putJob = () => {
        index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB) });
      };
      const putApp = () => {
        index.put({ kind: 'application', key: { 'app-id': APP }, value: application });
      };
      if (order === 'job first') {
        putJob();
        putApp();
      } else {
        putApp();
        putJob();
      }
      expect(ids(index.search('analytics', { kinds: ['application'] })), order).toEqual([
        `application:${APP}`,
      ]);
      expect(ids(index.search('recruiter'))).toEqual([`application:${APP}`]);
    }
  });

  it('updates an application when its job changes or goes', () => {
    const index = createDataIndex();
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB) });
    index.put({
      kind: 'application',
      key: { 'app-id': APP },
      value: sampleValue('application', { id: APP, jobId: JOB }),
    });
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB, { company: 'Other Ltd' }) });
    expect(index.search('analytics', { kinds: ['application'] })).toEqual([]);
    expect(index.search('other', { kinds: ['application'] })).toHaveLength(1);
    index.remove({ kind: 'job', key: { 'job-id': JOB } });
    expect(index.search('other', { kinds: ['application'] })).toEqual([]);
    expect(index.applications.size).toBe(1);
  });

  it('finds companies, contacts, letters, CV variants and documents', () => {
    const index = createDataIndex();
    index.put({
      kind: 'company',
      key: { 'company-id': COMPANY },
      value: sampleValue('company', {
        id: COMPANY,
        name: 'Example Analytics AG',
        aliases: ['ExA'],
      }),
    });
    const contact = sampleOf(Contact, { id: COMPANY, name: 'Max Muster' });
    index.put({ kind: 'contacts', key: {}, value: { contacts: [contact] } });
    index.put({
      kind: 'letter',
      key: { 'letter-id': JOB },
      value: sampleValue('letter', { id: JOB, subject: 'Bewerbung Werkstudent' }),
    });
    index.put({
      kind: 'cv-variant',
      key: { 'variant-id': JOB },
      value: sampleValue('cv-variant', { id: JOB, name: 'Data Science EN' }),
    });
    index.put({
      kind: 'document',
      key: { 'doc-id': JOB },
      value: sampleValue('document', { id: JOB, title: 'Notenauszug HS 2026' }),
    });
    expect(ids(index.search('exa'))).toContain(`company:${COMPANY}`);
    expect(ids(index.search('muster'))).toEqual([`contact:${COMPANY}`]);
    expect(index.contacts.get(COMPANY)).toEqual(contact);
    expect(ids(index.search('werkstudent'))).toEqual([`letter:${JOB}`]);
    expect(ids(index.search('science'))).toEqual([`cv-variant:${JOB}`]);
    expect(ids(index.search('notenauszug'))).toEqual([`document:${JOB}`]);
  });

  it('replaces all contacts when the contacts file changes', () => {
    const index = createDataIndex();
    const contacts = (id: string, name: string) => ({
      contacts: [sampleOf(Contact, { id, name })],
    });
    index.put({ kind: 'contacts', key: {}, value: contacts(JOB, 'Ana') });
    index.put({ kind: 'contacts', key: {}, value: contacts(JOB2, 'Ben') });
    expect([...index.contacts.keys()]).toEqual([JOB2]);
    expect(index.search('ana')).toEqual([]);
    index.remove({ kind: 'contacts', key: {} });
    expect(index.contacts.size).toBe(0);
    expect(index.search('ben')).toEqual([]);
  });

  it('lists the paths of the files it holds, posting texts included', () => {
    const index = createDataIndex();
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB) });
    index.put({ kind: 'job', key: { 'job-id': JOB2 }, value: job(JOB2) });
    index.put({ kind: 'profile', key: {}, value: sampleValue('profile') });
    index.setPostingText(JOB, 'Posting');
    expect(index.paths()).toEqual([
      `jobs/${JOB}/job.yaml`,
      `jobs/${JOB}/posting/text.md`,
      `jobs/${JOB2}/job.yaml`,
      'profile/profile.yaml',
    ]);
    index.remove({ kind: 'job', key: { 'job-id': JOB } });
    index.setPostingText(JOB, undefined);
    index.remove({ kind: 'profile', key: {} });
    expect(index.paths()).toEqual([`jobs/${JOB2}/job.yaml`]);
  });

  it('filters by kind and caps the number of hits', () => {
    const index = createDataIndex();
    index.put({ kind: 'job', key: { 'job-id': JOB }, value: job(JOB) });
    index.put({ kind: 'job', key: { 'job-id': JOB2 }, value: job(JOB2) });
    index.put({
      kind: 'company',
      key: { 'company-id': COMPANY },
      value: sampleValue('company', { id: COMPANY, name: 'Example Analytics AG', aliases: [] }),
    });
    expect(index.search('analytics')).toHaveLength(3);
    expect(ids(index.search('analytics', { kinds: ['company'] }))).toEqual([`company:${COMPANY}`]);
    expect(index.search('analytics', { limit: 1 })).toHaveLength(1);
    expect(index.search('   ')).toEqual([]);
  });

  /** How many values the index holds, over all maps and single files. */
  const held = (index: DataIndex) =>
    [
      index.jobs,
      index.evaluations,
      index.companies,
      index.applications,
      index.contacts,
      index.letters,
      index.cvVariants,
      index.themes,
      index.documents,
      index.runLogs,
    ].reduce((sum, map) => sum + map.size, 0) +
    [index.profile, index.criteria, index.savedSearches, index.watchlist].filter(
      (value) => value !== undefined,
    ).length;

  it.each(INDEXED_KINDS)('%s: put adds the file and remove drops it again', (kind) => {
    const index = createDataIndex();
    // Files that hold one record carry its id; the others (profile, criteria …) have none.
    const value =
      kind === 'contacts'
        ? { contacts: [sampleOf(Contact)] }
        : 'id' in sampleValue(kind)
          ? sampleValue(kind, { id: JOB })
          : sampleValue(kind);
    const entry = { kind, key: sampleKey(kind, JOB), value } as IndexEntry;
    index.put(entry);
    expect(held(index)).toBe(1);
    index.remove(entry);
    expect(held(index)).toBe(0);
    index.remove(entry);
    expect(held(index)).toBe(0);
  });

  it('drops the search entries of removed letters, CV variants, documents and companies', () => {
    const index = createDataIndex();
    const entries: IndexEntry[] = [
      {
        kind: 'letter',
        key: { 'letter-id': JOB },
        value: sampleValue('letter', { id: JOB, subject: 'Zebrafish' }),
      },
      {
        kind: 'cv-variant',
        key: { 'variant-id': JOB },
        value: sampleValue('cv-variant', { id: JOB, name: 'Zebrafish' }),
      },
      {
        kind: 'document',
        key: { 'doc-id': JOB },
        value: sampleValue('document', { id: JOB, title: 'Zebrafish' }),
      },
      {
        kind: 'company',
        key: { 'company-id': JOB },
        value: sampleValue('company', { id: JOB, name: 'Zebrafish' }),
      },
    ];
    for (const entry of entries) index.put(entry);
    expect(index.search('zebrafish')).toHaveLength(4);
    for (const entry of entries) index.remove(entry);
    expect(index.search('zebrafish')).toEqual([]);
  });
});
