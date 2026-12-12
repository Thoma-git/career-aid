// JSON Schemas generated from the Zod schemas, one self-contained file per data-file kind in
// docs/schema/ (decision 0027). Shared types appear as $defs inside each file.
import { z } from 'zod';

import { Manifest } from './manifest';

const fileSchemas = {
  'manifest.schema.json': Manifest,
} as const;

export function jsonSchemas(): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fileSchemas).map(([file, schema]) => [
      file,
      {
        $id: `https://raw.githubusercontent.com/Thoma-git/career-aid/main/docs/schema/${file}`,
        ...z.toJSONSchema(schema, { target: 'draft-2020-12', io: 'input' }),
      },
    ]),
  );
}
