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
  /** `jsonl`: one JSON object per line, each checked against the schema. */
  readonly format: 'json' | 'jsonl' | 'yaml';
  readonly schema: z.ZodType;
}

export const DATA_FILES = {
  manifest: { path: 'career-aid.json', format: 'json', schema: Manifest },
  profile: { path: 'profile/profile.yaml', format: 'yaml', schema: MasterProfile },
  criteria: { path: 'profile/criteria.yaml', format: 'yaml', schema: Criteria },
  theme: { path: 'cv/themes/<theme-id>.yaml', format: 'yaml', schema: Theme },
  'cv-variant': {
    path: 'cv/variants/<variant-id>/variant.yaml',
    format: 'yaml',
    schema: CvVariant,
  },
  letter: { path: 'letters/<letter-id>/letter.yaml', format: 'yaml', schema: Letter },
  company: { path: 'companies/<company-id>/company.yaml', format: 'yaml', schema: Company },
  job: { path: 'jobs/<job-id>/job.yaml', format: 'yaml', schema: Job },
  evaluation: { path: 'jobs/<job-id>/evaluation.yaml', format: 'yaml', schema: Evaluation },
  application: {
    path: 'applications/<app-id>/application.yaml',
    format: 'yaml',
    schema: Application,
  },
  contacts: { path: 'applications/contacts.yaml', format: 'yaml', schema: ContactsFile },
  document: { path: 'documents/<doc-id>/meta.yaml', format: 'yaml', schema: DocumentRecord },
  'saved-searches': { path: 'searches/saved.yaml', format: 'yaml', schema: SavedSearchesFile },
  watchlist: { path: 'searches/watchlist.yaml', format: 'yaml', schema: WatchlistFile },
  'watchlist-state': {
    path: 'searches/watchlist-state.json',
    format: 'json',
    schema: WatchlistState,
  },
  'run-log': { path: 'searches/runs/<yyyy-mm-dd>-<run-id>.yaml', format: 'yaml', schema: RunLog },
  usage: { path: 'usage/<yyyy-mm>.jsonl', format: 'jsonl', schema: UsageLine },
} as const satisfies Record<string, DataFileKind>;
export type DataFileKindName = keyof typeof DATA_FILES;
