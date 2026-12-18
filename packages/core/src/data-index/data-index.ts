// The in-memory index of one data folder (spec §2 "Storage", §4 step 6; decisions 0005, 0035): typed
// maps per file kind and one MiniSearch full-text index, built from files that passed their schema
// and never stored. `put` and `remove` change one file's entries, for the app's own writes and the
// watcher.
import MiniSearch from 'minisearch';

import { assertNever } from '../assert-never';
import type { FileKey } from '../repository/paths';
import type { FileValue } from '../repository/repository';
import type { Application } from '../schema/application';
import type { Company } from '../schema/company';
import type { Contact } from '../schema/contact';
import type { Criteria } from '../schema/criteria';
import type { CvVariant, Theme } from '../schema/cv';
import type { DocumentRecord } from '../schema/document';
import type { Evaluation } from '../schema/evaluation';
import type { DataFileKindName } from '../schema/files';
import type { Job } from '../schema/job';
import type { Letter } from '../schema/letter';
import type { MasterProfile } from '../schema/profile';
import type { RunLog, SavedSearchesFile, WatchlistFile } from '../schema/searches';

/**
 * The kinds the index holds. The manifest is read by validation on open, the usage log by the
 * cost log, and the watchlist state only by the watchlist check.
 */
export const INDEXED_KINDS = [
  'profile',
  'criteria',
  'theme',
  'cv-variant',
  'letter',
  'company',
  'job',
  'evaluation',
  'application',
  'contacts',
  'document',
  'saved-searches',
  'watchlist',
  'run-log',
] as const satisfies readonly DataFileKindName[];
export type IndexedKind = (typeof INDEXED_KINDS)[number];

/** One file's key and checked value. */
export type IndexEntry = {
  [K in IndexedKind]: { kind: K; key: FileKey<K>; value: FileValue<K> };
}[IndexedKind];

/** One file, by key. */
export type IndexKey = { [K in IndexedKind]: { kind: K; key: FileKey<K> } }[IndexedKind];

/** What a search hit names; `id` is the key of the matching map. */
export const SEARCH_KINDS = [
  'job',
  'application',
  'company',
  'contact',
  'letter',
  'cv-variant',
  'document',
] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export interface SearchHit {
  kind: SearchKind;
  id: string;
  score: number;
}

export interface SearchOptions {
  /** Only these kinds; all when absent. */
  kinds?: readonly SearchKind[];
  /** At most this many hits, best first. */
  limit?: number;
}

export interface DataIndex {
  readonly jobs: ReadonlyMap<string, Job>;
  /** By job id. */
  readonly evaluations: ReadonlyMap<string, Evaluation>;
  readonly companies: ReadonlyMap<string, Company>;
  readonly applications: ReadonlyMap<string, Application>;
  /** From `applications/contacts.yaml`, by contact id. */
  readonly contacts: ReadonlyMap<string, Contact>;
  readonly letters: ReadonlyMap<string, Letter>;
  readonly cvVariants: ReadonlyMap<string, CvVariant>;
  readonly themes: ReadonlyMap<string, Theme>;
  readonly documents: ReadonlyMap<string, DocumentRecord>;
  /** By run id. */
  readonly runLogs: ReadonlyMap<string, RunLog>;
  readonly profile: MasterProfile | undefined;
  readonly criteria: Criteria | undefined;
  readonly savedSearches: SavedSearchesFile | undefined;
  readonly watchlist: WatchlistFile | undefined;

  /** Add or replace one file's entries. */
  put(entry: IndexEntry): void;
  /** Drop one file's entries; a file the index doesn't hold is ignored. */
  remove(entry: IndexKey): void;
  /**
   * Set or clear a job's posting text (`jobs/<id>/posting/text.md`), searched with the job. The
   * texts mirror those files: removing a job keeps its text, which the watcher clears when the
   * file itself goes, so a job written again finds its text.
   */
  setPostingText(jobId: string, text: string | undefined): void;
  /** Full-text search, best first; case, accents and "ß"/"ss" don't matter. */
  search(query: string, options?: SearchOptions): SearchHit[];
}

/** Lowercase, without accents, "ß" as "ss": "Zürich" and "zurich" are one term. */
export function normalizeTerm(term: string): string {
  return term.toLowerCase().replaceAll('ß', 'ss').normalize('NFKD').replace(/\p{M}/gu, '');
}

interface SearchDoc {
  /** `<kind>:<id>`, unique across kinds. */
  id: string;
  kind: SearchKind;
  ref: string;
  title: string;
  company: string;
  text: string;
}

const lines = (...parts: (string | readonly string[] | undefined)[]) =>
  parts
    .flat()
    .filter((part) => part !== undefined && part !== '')
    .join('\n');

/** An empty index; fill it with `put` and `setPostingText`, or use `loadIndex`. */
export function createDataIndex(): DataIndex {
  const jobs = new Map<string, Job>();
  const evaluations = new Map<string, Evaluation>();
  const companies = new Map<string, Company>();
  const applications = new Map<string, Application>();
  const contacts = new Map<string, Contact>();
  const letters = new Map<string, Letter>();
  const cvVariants = new Map<string, CvVariant>();
  const themes = new Map<string, Theme>();
  const documents = new Map<string, DocumentRecord>();
  const runLogs = new Map<string, RunLog>();
  const postingTexts = new Map<string, string>();
  const singles: {
    profile?: MasterProfile | undefined;
    criteria?: Criteria | undefined;
    savedSearches?: SavedSearchesFile | undefined;
    watchlist?: WatchlistFile | undefined;
  } = {};

  const mini = new MiniSearch<SearchDoc>({
    fields: ['title', 'company', 'text'],
    storeFields: ['kind', 'ref'],
    processTerm: normalizeTerm,
    searchOptions: {
      boost: { title: 3, company: 2 },
      prefix: true,
      fuzzy: 0.2,
      combineWith: 'AND',
    },
  });

  function setDoc(kind: SearchKind, ref: string, fields: Omit<SearchDoc, 'id' | 'kind' | 'ref'>) {
    const doc = { id: `${kind}:${ref}`, kind, ref, ...fields };
    if (mini.has(doc.id)) mini.replace(doc);
    else mini.add(doc);
  }

  function dropDoc(kind: SearchKind, ref: string) {
    const id = `${kind}:${ref}`;
    if (mini.has(id)) mini.discard(id);
  }

  function indexJob(id: string) {
    const job = jobs.get(id);
    if (job === undefined) return;
    setDoc('job', id, {
      title: job.title,
      company: job.company,
      text: lines(
        job.location,
        job.summary,
        job.responsibilities,
        job.requirements,
        job.niceToHave,
        job.notes,
        postingTexts.get(id),
      ),
    });
  }

  /** An application is found by its job's title and company too. */
  function indexApplication(id: string) {
    const application = applications.get(id);
    if (application === undefined) return;
    const job = jobs.get(application.jobId);
    setDoc('application', id, {
      title: job?.title ?? '',
      company: job?.company ?? '',
      text: lines(
        application.notes,
        application.rounds.map((round) => round.name),
        application.reminders.map((reminder) => reminder.text),
      ),
    });
  }

  function indexApplicationsOf(jobId: string) {
    for (const [id, application] of applications) {
      if (application.jobId === jobId) indexApplication(id);
    }
  }

  function setContacts(next: readonly Contact[]) {
    for (const id of contacts.keys()) dropDoc('contact', id);
    contacts.clear();
    for (const contact of next) {
      contacts.set(contact.id, contact);
      setDoc('contact', contact.id, {
        title: contact.name,
        company: contact.organisation ?? '',
        text: contact.role ?? '',
      });
    }
  }

  return {
    jobs,
    evaluations,
    companies,
    applications,
    contacts,
    letters,
    cvVariants,
    themes,
    documents,
    runLogs,
    get profile() {
      return singles.profile;
    },
    get criteria() {
      return singles.criteria;
    },
    get savedSearches() {
      return singles.savedSearches;
    },
    get watchlist() {
      return singles.watchlist;
    },

    put(entry) {
      switch (entry.kind) {
        case 'job': {
          const id = entry.key['job-id'];
          jobs.set(id, entry.value);
          indexJob(id);
          indexApplicationsOf(id);
          return;
        }
        case 'evaluation':
          evaluations.set(entry.key['job-id'], entry.value);
          return;
        case 'application': {
          const id = entry.key['app-id'];
          applications.set(id, entry.value);
          indexApplication(id);
          return;
        }
        case 'company': {
          const id = entry.key['company-id'];
          companies.set(id, entry.value);
          setDoc('company', id, {
            title: entry.value.name,
            company: '',
            text: lines(entry.value.aliases),
          });
          return;
        }
        case 'contacts':
          setContacts(entry.value.contacts);
          return;
        case 'letter': {
          const id = entry.key['letter-id'];
          letters.set(id, entry.value);
          setDoc('letter', id, {
            title: entry.value.subject ?? '',
            company: entry.value.recipient?.organisation ?? '',
            text: entry.value.recipient?.name ?? '',
          });
          return;
        }
        case 'cv-variant': {
          const id = entry.key['variant-id'];
          cvVariants.set(id, entry.value);
          setDoc('cv-variant', id, { title: entry.value.name, company: '', text: '' });
          return;
        }
        case 'document': {
          const id = entry.key['doc-id'];
          documents.set(id, entry.value);
          setDoc('document', id, { title: entry.value.title, company: '', text: '' });
          return;
        }
        case 'theme':
          themes.set(entry.key['theme-id'], entry.value);
          return;
        case 'run-log':
          runLogs.set(entry.key['run-id'], entry.value);
          return;
        case 'profile':
          singles.profile = entry.value;
          return;
        case 'criteria':
          singles.criteria = entry.value;
          return;
        case 'saved-searches':
          singles.savedSearches = entry.value;
          return;
        case 'watchlist':
          singles.watchlist = entry.value;
          return;
        default:
          assertNever(entry);
      }
    },

    remove(entry) {
      switch (entry.kind) {
        case 'job': {
          const id = entry.key['job-id'];
          jobs.delete(id);
          dropDoc('job', id);
          indexApplicationsOf(id);
          return;
        }
        case 'evaluation':
          evaluations.delete(entry.key['job-id']);
          return;
        case 'application':
          applications.delete(entry.key['app-id']);
          dropDoc('application', entry.key['app-id']);
          return;
        case 'company':
          companies.delete(entry.key['company-id']);
          dropDoc('company', entry.key['company-id']);
          return;
        case 'contacts':
          setContacts([]);
          return;
        case 'letter':
          letters.delete(entry.key['letter-id']);
          dropDoc('letter', entry.key['letter-id']);
          return;
        case 'cv-variant':
          cvVariants.delete(entry.key['variant-id']);
          dropDoc('cv-variant', entry.key['variant-id']);
          return;
        case 'document':
          documents.delete(entry.key['doc-id']);
          dropDoc('document', entry.key['doc-id']);
          return;
        case 'theme':
          themes.delete(entry.key['theme-id']);
          return;
        case 'run-log':
          runLogs.delete(entry.key['run-id']);
          return;
        case 'profile':
          singles.profile = undefined;
          return;
        case 'criteria':
          singles.criteria = undefined;
          return;
        case 'saved-searches':
          singles.savedSearches = undefined;
          return;
        case 'watchlist':
          singles.watchlist = undefined;
          return;
        default:
          assertNever(entry);
      }
    },

    setPostingText(jobId, text) {
      if (text === undefined) postingTexts.delete(jobId);
      else postingTexts.set(jobId, text);
      indexJob(jobId);
    },

    search(query, { kinds, limit } = {}) {
      const wanted = kinds === undefined ? undefined : new Set<unknown>(kinds);
      const hits = mini.search(
        query,
        wanted === undefined ? {} : { filter: (result) => wanted.has(result['kind']) },
      );
      // `kind` and `ref` are the stored fields of SearchDoc.
      return hits.slice(0, limit).map((hit): SearchHit => ({
        kind: hit['kind'] as SearchKind,
        id: hit['ref'] as string,
        score: hit.score,
      }));
    },
  };
}
