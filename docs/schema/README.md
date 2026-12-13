# JSON Schemas of the data folder

Generated from the Zod schemas in `packages/core/src/schema/`, one file per kind listed in `DATA_FILES` (`schema/files.ts`; decisions 0027, 0028). Do not edit these files by hand: change the Zod schema and run `pnpm schema`. `pnpm test` fails when a file here is out of date.

| File | Validates |
| --- | --- |
| [`manifest.schema.json`](manifest.schema.json) | `career-aid.json`, the data-folder manifest (spec §4) |
| [`profile.schema.json`](profile.schema.json) | `profile/profile.yaml`, the master profile |
| [`criteria.schema.json`](criteria.schema.json) | `profile/criteria.yaml`, what the user is looking for |
| [`theme.schema.json`](theme.schema.json) | `cv/themes/<theme-id>.yaml`, a CV theme |
| [`cv-variant.schema.json`](cv-variant.schema.json) | `cv/variants/<variant-id>/variant.yaml`, a CV variant |
| [`letter.schema.json`](letter.schema.json) | `letters/<letter-id>/letter.yaml`, a cover letter or message |
| [`company.schema.json`](company.schema.json) | `companies/<company-id>/company.yaml`, facts about one employer |
| [`job.schema.json`](job.schema.json) | `jobs/<job-id>/job.yaml`, one posting |
| [`evaluation.schema.json`](evaluation.schema.json) | `jobs/<job-id>/evaluation.yaml`, fit, coverage and salary for a job |
| [`application.schema.json`](application.schema.json) | `applications/<app-id>/application.yaml`, one application |
| [`contacts.schema.json`](contacts.schema.json) | `applications/contacts.yaml`, contacts shared by all applications |
| [`document.schema.json`](document.schema.json) | `documents/<doc-id>/meta.yaml`, a stored document and its files |
| [`saved-searches.schema.json`](saved-searches.schema.json) | `searches/saved.yaml`, saved search prompts and schedules |
| [`watchlist.schema.json`](watchlist.schema.json) | `searches/watchlist.yaml`, watched companies and one schedule |
| [`watchlist-state.schema.json`](watchlist-state.schema.json) | `searches/watchlist-state.json`, last check per watched company (app-written) |
| [`run-log.schema.json`](run-log.schema.json) | `searches/runs/<yyyy-mm-dd>-<run-id>.yaml`, one search run |
| [`usage.schema.json`](usage.schema.json) | each line of `usage/<yyyy-mm>.jsonl`, one AI call and its cost |
