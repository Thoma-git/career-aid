// Every data-file kind: where it lives, its format and its schema (spec §4, §5). Validation on open
// (M1.9) and the JSON Schemas in docs/schema/ both read this list.
import type { z } from 'zod';

import { Application } from './application';
import { Company } from './company';
import { ContactsFile } from './contact';
import { Criteria } from './criteria';
import { CvVariant, Theme } from './cv';
import { DocumentRecord } from './document';
import { Evaluation } from './evaluation';
import { Job } from './job';
import { Letter } from './letter';
import { Manifest } from './manifest';
import { MasterProfile } from './profile';
import { RunLog, SavedSearchesFile, WatchlistFile, WatchlistState } from './searches';
import { UsageLine } from './usage';

interface DataFileKind {
  /** Where the file lives in the data folder; `<id>` and similar name a folder or file part. */
  readonly path: string;
  readonly schema: z.ZodType;
}

export const DATA_FILES = {
  manifest: { path: 'career-aid.json', schema: Manifest },
  profile: { path: 'profile/profile.yaml', schema: MasterProfile },
  criteria: { path: 'profile/criteria.yaml', schema: Criteria },
  theme: { path: 'cv/themes/<theme-id>.yaml', schema: Theme },
  'cv-variant': {
    path: 'cv/variants/<variant-id>/variant.yaml',
    schema: CvVariant,
  },
  letter: { path: 'letters/<letter-id>/letter.yaml', schema: Letter },
  company: { path: 'companies/<company-id>/company.yaml', schema: Company },
  job: { path: 'jobs/<job-id>/job.yaml', schema: Job },
  evaluation: { path: 'jobs/<job-id>/evaluation.yaml', schema: Evaluation },
  application: {
    path: 'applications/<app-id>/application.yaml',
    schema: Application,
  },
  contacts: { path: 'applications/contacts.yaml', schema: ContactsFile },
  document: { path: 'documents/<doc-id>/meta.yaml', schema: DocumentRecord },
  'saved-searches': { path: 'searches/saved.yaml', schema: SavedSearchesFile },
  watchlist: { path: 'searches/watchlist.yaml', schema: WatchlistFile },
  'watchlist-state': {
    path: 'searches/watchlist-state.json',
    schema: WatchlistState,
  },
  'run-log': { path: 'searches/runs/<yyyy-mm-dd>-<run-id>.yaml', schema: RunLog },
  usage: { path: 'usage/<yyyy-mm>.jsonl', schema: UsageLine },
} as const satisfies Record<string, DataFileKind>;
export type DataFileKindName = keyof typeof DATA_FILES;

/** A file's format, from its extension. `jsonl`: one JSON object per line, each checked alone. */
export function formatOf(path: string): 'json' | 'jsonl' | 'yaml' {
  if (path.endsWith('.jsonl')) return 'jsonl';
  if (path.endsWith('.json')) return 'json';
  if (path.endsWith('.yaml')) return 'yaml';
  throw new Error(`No data-file format for ${path}`);
}
