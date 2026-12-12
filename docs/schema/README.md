# JSON Schemas of the data folder

Generated from the Zod schemas in `packages/core/src/schema/` (decision 0027). Do not edit these files by hand: change the Zod schema and run `pnpm schema`. `pnpm test` fails when a file here is out of date.

| File | Validates |
| --- | --- |
| [`manifest.schema.json`](manifest.schema.json) | `career-aid.json`, the data-folder manifest (spec §4) |
