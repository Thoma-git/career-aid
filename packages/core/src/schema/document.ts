// A stored document such as a diploma or transcript: `documents/<id>/meta.yaml` (spec §5, §13).
import { z } from 'zod';

import { ISODate, Id, Lang, RelativePath, Sha256, Tag, Text } from './shared';

export const DocumentRecord = z
  .strictObject({
    id: Id,
    title: Text,
    category: z.enum([
      'cv',
      'letter',
      'reference-letter',
      'diploma',
      'transcript',
      'language-certificate',
      'certificate',
      'work-sample',
      'photo',
      'identity',
      'other',
    ]),
    language: Lang.optional(),
    issuedAt: ISODate.optional(),
    issuer: Text.optional(),
    expiresAt: ISODate.optional(),
    files: z.array(
      z.strictObject({
        /** Relative to the document folder. */
        path: RelativePath,
        sha256: Sha256,
        pages: z.int().min(1).optional(),
        sizeBytes: z.int().min(0),
        mimeType: z.string().regex(/^[a-z]+\/[a-z0-9.+-]+$/, 'Expected a MIME type'),
      }),
    ),
    tags: z.array(Tag),
    /** Never sent to an AI provider (spec §14). */
    sensitive: z.boolean(),
    notes: z.string().optional(),
  })
  .meta({
    title: 'career-aid document',
    description: 'documents/<id>/meta.yaml: one stored document and its files (spec §5, §13).',
  });
export type DocumentRecord = z.infer<typeof DocumentRecord>;
