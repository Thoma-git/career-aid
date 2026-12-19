// The in-memory index of one data folder (spec §2 "Storage", §4 step 6; decisions 0005, 0035): typed
// maps per file kind and one MiniSearch full-text index, built from files that passed their schema
// and never stored. `put` and `remove` change one file's entries, for the app's own writes and the
// watcher.
import MiniSearch from 'minisearch';

import { compareCodeUnits } from '../platform/platform';
import { type FileKey, pathFor, postingTextPath } from '../repository/paths';
import type { FileValue } from '../repository/repository';
import type { Application } from '../schema/application';
import type { Company } from '../schema/company';
import type { Contact } from '../schema/contact';
import type { Criteria } from '../schema/criteria';
import type { CvVariant, Theme } from '../schema/cv';
import type { DocumentRecord } from '../schema/document';
import type { Evaluation } from '../schema/evaluation';
import { DATA_FILES, type DataFileKindName } from '../schema/files';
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

/** Data files checked on open and by the watcher but not indexed: the usage log, the watchlist state. */
export const NOT_INDEXED_KINDS = (Object.keys(DATA_FILES) as DataFileKindName[]).filter(
  (kind) => kind !== 'manifest' && !(INDEXED_KINDS as readonly string[]).includes(kind),
);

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
  /** The data-folder paths of the files it holds, posting texts included, sorted. */
  paths(): string[];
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

type DocFields = Omit<SearchDoc, 'id' | 'kind' | 'ref'>;

/** How one file kind enters the index and leaves it again. */
interface Handler<K extends IndexedKind> {
  put(key: FileKey<K>, value: FileValue<K>): void;
  remove(key: FileKey<K>): void;
}

/** An empty index; fill it with `put` and `setPostingText`, or use `loadIndex`. */
export function createDataIndex(): DataIndex {
  const jobs = new Map<string, Job>();
  const applications = new Map<string, Application>();
  const contacts = new Map<string, Contact>();
  const postingTexts = new Map<string, string>();
  /** The path of every file held, for the watcher when a whole folder goes (decision 0038). */
  const held = new Set<string>();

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

  function setDoc(kind: SearchKind, ref: string, fields: DocFields) {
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

  /** A map keyed by one part of the file key, optionally with a search entry per file. */
  function keyed<K extends IndexedKind>(
    map: Map<string, FileValue<K>>,
    idOf: (key: FileKey<K>) => string,
    search?: { kind: SearchKind; fields: (value: FileValue<K>) => DocFields },
  ): Handler<K> {
    return {
      put: (key, value) => {
        map.set(idOf(key), value);
        if (search) setDoc(search.kind, idOf(key), search.fields(value));
      },
      remove: (key) => {
        map.delete(idOf(key));
        if (search) dropDoc(search.kind, idOf(key));
      },
    };
  }

  const index = {
    jobs,
    evaluations: new Map<string, Evaluation>(),
    companies: new Map<string, Company>(),
    applications,
    contacts,
    letters: new Map<string, Letter>(),
    cvVariants: new Map<string, CvVariant>(),
    themes: new Map<string, Theme>(),
    documents: new Map<string, DocumentRecord>(),
    runLogs: new Map<string, RunLog>(),
    profile: undefined as MasterProfile | undefined,
    criteria: undefined as Criteria | undefined,
    savedSearches: undefined as SavedSearchesFile | undefined,
    watchlist: undefined as WatchlistFile | undefined,

    put(entry: IndexEntry) {
      // The table holds one handler per kind; TypeScript can't pair the union's key and value.
      (handlers[entry.kind].put as (key: unknown, value: unknown) => void)(entry.key, entry.value);
      held.add(pathFor(entry.kind, entry.key));
    },

    remove(entry: IndexKey) {
      (handlers[entry.kind].remove as (key: unknown) => void)(entry.key);
      held.delete(pathFor(entry.kind, entry.key));
    },

    setPostingText(jobId: string, text: string | undefined) {
      if (text === undefined) {
        postingTexts.delete(jobId);
        held.delete(postingTextPath(jobId));
      } else {
        postingTexts.set(jobId, text);
        held.add(postingTextPath(jobId));
      }
      indexJob(jobId);
    },

    paths: () => [...held].sort(compareCodeUnits),

    search(query: string, { kinds, limit }: SearchOptions = {}): SearchHit[] {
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

  const handlers: { [K in IndexedKind]: Handler<K> } = {
    job: {
      put: (key, value) => {
        jobs.set(key['job-id'], value);
        indexJob(key['job-id']);
        indexApplicationsOf(key['job-id']);
      },
      remove: (key) => {
        jobs.delete(key['job-id']);
        dropDoc('job', key['job-id']);
        indexApplicationsOf(key['job-id']);
      },
    },
    application: {
      put: (key, value) => {
        applications.set(key['app-id'], value);
        indexApplication(key['app-id']);
      },
      remove: (key) => {
        applications.delete(key['app-id']);
        dropDoc('application', key['app-id']);
      },
    },
    contacts: {
      put: (_key, value) => {
        setContacts(value.contacts);
      },
      remove: () => {
        setContacts([]);
      },
    },
    evaluation: keyed(index.evaluations, (key) => key['job-id']),
    theme: keyed(index.themes, (key) => key['theme-id']),
    'run-log': keyed(index.runLogs, (key) => key['run-id']),
    company: keyed(index.companies, (key) => key['company-id'], {
      kind: 'company',
      fields: (company) => ({ title: company.name, company: '', text: lines(company.aliases) }),
    }),
    letter: keyed(index.letters, (key) => key['letter-id'], {
      kind: 'letter',
      fields: (letter) => ({
        title: letter.subject ?? '',
        company: letter.recipient?.organisation ?? '',
        text: letter.recipient?.name ?? '',
      }),
    }),
    'cv-variant': keyed(index.cvVariants, (key) => key['variant-id'], {
      kind: 'cv-variant',
      fields: (variant) => ({ title: variant.name, company: '', text: '' }),
    }),
    document: keyed(index.documents, (key) => key['doc-id'], {
      kind: 'document',
      fields: (document) => ({ title: document.title, company: '', text: '' }),
    }),
    profile: single((value) => {
      index.profile = value;
    }),
    criteria: single((value) => {
      index.criteria = value;
    }),
    'saved-searches': single((value) => {
      index.savedSearches = value;
    }),
    watchlist: single((value) => {
      index.watchlist = value;
    }),
  };

  return index;
}

/** A kind with one file per folder, held as a plain field. */
function single<K extends IndexedKind>(set: (value: FileValue<K> | undefined) => void): Handler<K> {
  return {
    put: (_key, value) => {
      set(value);
    },
    remove: () => {
      set(undefined);
    },
  };
}
