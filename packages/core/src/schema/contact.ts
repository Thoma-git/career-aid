// People met during applications, reused across them: `applications/contacts.yaml` (spec §5, §12).
import { z } from 'zod';

import { Email, HttpUrl, Id, Text } from './shared';

export const Contact = z
  .strictObject({
    id: Id,
    name: Text,
    role: Text.optional(),
    organisation: Text.optional(),
    email: Email.optional(),
    phone: Text.optional(),
    linkedin: HttpUrl.optional(),
    notes: z.string().optional(),
  })
  .meta({ id: 'Contact' });
export type Contact = z.infer<typeof Contact>;

export const ContactsFile = z.strictObject({ contacts: z.array(Contact) }).meta({
  title: 'career-aid contacts',
  description: 'applications/contacts.yaml: recruiters, interviewers and other contacts.',
});
export type ContactsFile = z.infer<typeof ContactsFile>;
