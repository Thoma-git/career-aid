// The master profile `profile/profile.yaml` (spec §5, decision 0028). Every CV, letter and
// evaluation draws on it. Every item carries provenance, as only verified ones feed generation
// (decision 0047).
import { z } from 'zod';

import {
  Email,
  HttpUrl,
  I18nText,
  Id,
  ISODate,
  Percent,
  Provenance,
  Rating,
  RelativePath,
  Tag,
  Text,
  Visibility,
} from './shared';

/** One phrasing of an achievement. An item may hold several phrasings of the same one. */
export const Bullet = z
  .strictObject({
    id: Id,
    text: I18nText,
    tags: z.array(Tag),
    /** The concrete numbers this bullet claims, for the grounding checks. */
    metrics: z.array(Text).optional(),
  })
  .meta({ id: 'Bullet' });

const visibility = z.array(Visibility);

export const EmploymentType = z
  .enum([
    'full-time',
    'part-time',
    'internship',
    'working-student',
    'freelance',
    'teaching-assistant',
    'other',
  ])
  .meta({ id: 'EmploymentType' });

/** A job or volunteering role. No `end` means current. */
export const ExperienceItem = z
  .strictObject({
    id: Id,
    provenance: Provenance,
    organisation: Text,
    role: I18nText,
    location: Text.optional(),
    start: ISODate,
    end: ISODate.optional(),
    employmentType: EmploymentType.optional(),
    workloadPercent: Percent.optional(),
    description: I18nText.optional(),
    bullets: z.array(Bullet),
    tags: z.array(Tag),
    visibility,
  })
  .meta({ id: 'ExperienceItem' });

export const EducationItem = z
  .strictObject({
    id: Id,
    provenance: Provenance,
    institution: Text,
    degree: I18nText,
    field: I18nText,
    start: ISODate,
    end: ISODate.optional(),
    expectedEnd: ISODate.optional(),
    /** As printed, e.g. "5.3 / 6". */
    grade: Text.optional(),
    thesis: z
      .strictObject({ title: I18nText, grade: Text.optional(), url: HttpUrl.optional() })
      .optional(),
    courses: z.array(
      z.strictObject({
        id: Id,
        name: I18nText,
        credits: z.number().min(0).optional(),
        grade: Text.optional(),
        tags: z.array(Tag),
      }),
    ),
    bullets: z.array(Bullet),
    transcriptDocumentId: Id.optional(),
    tags: z.array(Tag),
    visibility,
  })
  .meta({ id: 'EducationItem' });

export const ProjectItem = z
  .strictObject({
    id: Id,
    provenance: Provenance,
    name: Text,
    role: I18nText.optional(),
    start: ISODate.optional(),
    end: ISODate.optional(),
    url: HttpUrl.optional(),
    repoUrl: HttpUrl.optional(),
    description: I18nText,
    bullets: z.array(Bullet),
    tech: z.array(Text),
    tags: z.array(Tag),
    visibility,
    /** Can satisfy a "send a work sample" checklist item. */
    isWorkSample: z.boolean().optional(),
  })
  .meta({ id: 'ProjectItem' });

export const SkillItem = z
  .strictObject({
    id: Id,
    provenance: Provenance,
    name: Text,
    category: z.enum(['language', 'framework', 'tool', 'method', 'domain', 'soft', 'other']),
    level: Rating.optional(),
    years: z.number().min(0).optional(),
    /** Ids of the experience, project or course items that prove it. */
    evidence: z.array(Id),
    tags: z.array(Tag),
  })
  .meta({ id: 'SkillItem' });

export const ReferenceItem = z
  .strictObject({
    id: Id,
    provenance: Provenance,
    name: Text,
    role: Text.optional(),
    organisation: Text.optional(),
    relation: I18nText,
    email: Email.optional(),
    phone: Text.optional(),
    /** Whether the CV may print the contact details, or says "on request". */
    shareMode: z.enum(['on-request', 'may-list']),
  })
  .meta({ id: 'ReferenceItem' });

const textItem = z.strictObject({
  id: Id,
  provenance: Provenance,
  text: I18nText,
  tags: z.array(Tag),
});

export const MasterProfile = z
  .strictObject({
    person: z.strictObject({
      firstName: Text,
      lastName: Text,
      email: Email.optional(),
      phone: Text.optional(),
      address: z
        .strictObject({
          street: Text.optional(),
          postalCode: Text.optional(),
          city: Text.optional(),
          country: Text.optional(),
        })
        .optional(),
      birthDate: ISODate.optional(),
      nationality: Text.optional(),
      workPermit: Text.optional(),
      /** Relative to `profile/`. */
      photo: RelativePath.optional(),
    }),
    /** "Software Engineer | MSc student" */
    headlines: z.array(textItem),
    /** Short profile paragraphs. */
    summaries: z.array(textItem),
    links: z.array(
      z.strictObject({
        id: Id,
        provenance: Provenance,
        kind: z.enum(['github', 'linkedin', 'portfolio', 'website', 'other']),
        label: I18nText,
        url: HttpUrl,
        visibility,
      }),
    ),
    experience: z.array(ExperienceItem),
    education: z.array(EducationItem),
    projects: z.array(ProjectItem),
    skills: z.array(SkillItem),
    languages: z.array(
      z.strictObject({
        id: Id,
        provenance: Provenance,
        language: Text,
        level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native']),
        certificateDocId: Id.optional(),
      }),
    ),
    certificates: z.array(
      z.strictObject({
        id: Id,
        provenance: Provenance,
        name: I18nText,
        issuer: Text.optional(),
        date: ISODate.optional(),
        documentId: Id.optional(),
        tags: z.array(Tag),
      }),
    ),
    awards: z.array(
      z.strictObject({
        id: Id,
        provenance: Provenance,
        name: I18nText,
        issuer: Text.optional(),
        date: ISODate.optional(),
        description: I18nText.optional(),
      }),
    ),
    volunteering: z.array(ExperienceItem),
    publications: z.array(
      z.strictObject({
        id: Id,
        provenance: Provenance,
        title: Text,
        venue: Text.optional(),
        date: ISODate.optional(),
        url: HttpUrl.optional(),
      }),
    ),
    references: z.array(ReferenceItem),
    interests: z.array(z.strictObject({ id: Id, provenance: Provenance, text: I18nText })),
  })
  .meta({
    title: 'career-aid master profile',
    description: 'profile/profile.yaml: every fact about the person (spec §5).',
  });
export type MasterProfile = z.infer<typeof MasterProfile>;
