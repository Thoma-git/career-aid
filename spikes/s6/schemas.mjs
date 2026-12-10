// Throwaway Zod schemas, close enough to spec §5 to cost what the real ones (M1.2) will cost:
// strict objects, enums, ULID and date regexes, nested arrays. Not the contract.
import { z } from 'zod';

const Id = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const IsoDate = z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/);
const IsoDateTime = z.iso.datetime({ offset: true });
const Lang = z.enum(['de', 'en']);
const I18nText = z.partialRecord(Lang, z.string()).refine((o) => Object.keys(o).length > 0);
const Tag = z.string().regex(/^[a-z0-9-]+$/);
const Visibility = z.enum(['cv', 'portfolio', 'private']);
const Provenance = {
  source: z.enum(['manual', 'cv-import', 'ai-translation', 'ai-suggestion']),
  verified: z.boolean(),
  verifiedAt: IsoDateTime.optional(),
};
const Bullet = z.strictObject({ id: Id, text: I18nText, tags: z.array(Tag), metrics: z.array(z.string()).optional() });

export const Manifest = z.strictObject({
  app: z.literal('career-aid'),
  schemaVersion: z.int().positive(),
  createdAt: IsoDateTime,
  createdWithAppVersion: z.string(),
  profileName: z.string(),
  defaultDocumentLanguage: Lang,
  locale: z.string(),
  defaultThemeId: Id,
});

const Experience = z.strictObject({
  id: Id,
  ...Provenance,
  organisation: z.string(),
  role: I18nText,
  location: z.string().optional(),
  start: IsoDate,
  end: IsoDate.optional(),
  employmentType: z.enum(['full-time', 'part-time', 'internship', 'working-student', 'freelance', 'teaching-assistant', 'other']).optional(),
  workloadPercent: z.number().min(0).max(100).optional(),
  description: I18nText.optional(),
  bullets: z.array(Bullet),
  tags: z.array(Tag),
  visibility: z.array(Visibility),
});

export const Profile = z.strictObject({
  schemaVersion: z.int(),
  person: z.strictObject({
    firstName: z.string(),
    lastName: z.string(),
    email: z.email().optional(),
    phone: z.string().optional(),
    address: z.strictObject({ street: z.string().optional(), postalCode: z.string().optional(), city: z.string().optional(), country: z.string().optional() }).optional(),
  }),
  headlines: z.array(z.strictObject({ id: Id, text: I18nText, tags: z.array(Tag) })),
  summaries: z.array(z.strictObject({ id: Id, text: I18nText, tags: z.array(Tag) })),
  links: z.array(z.strictObject({ id: Id, kind: z.enum(['github', 'linkedin', 'portfolio', 'website', 'other']), label: I18nText, url: z.url(), visibility: z.array(Visibility) })),
  experience: z.array(Experience),
  education: z.array(
    z.strictObject({
      id: Id,
      ...Provenance,
      institution: z.string(),
      degree: I18nText,
      field: I18nText,
      start: IsoDate,
      end: IsoDate.optional(),
      expectedEnd: IsoDate.optional(),
      courses: z.array(z.strictObject({ id: Id, name: I18nText, credits: z.number().optional(), grade: z.string().optional(), tags: z.array(Tag) })),
      bullets: z.array(Bullet),
      tags: z.array(Tag),
      visibility: z.array(Visibility),
    }),
  ),
  projects: z.array(z.strictObject({ id: Id, ...Provenance, name: z.string(), description: I18nText, bullets: z.array(Bullet), tech: z.array(z.string()), tags: z.array(Tag), visibility: z.array(Visibility) })),
  skills: z.array(z.strictObject({ id: Id, ...Provenance, name: z.string(), category: z.enum(['language', 'framework', 'tool', 'method', 'domain', 'soft', 'other']), level: z.int().min(1).max(5).optional(), evidence: z.array(Id), tags: z.array(Tag) })),
  languages: z.array(z.strictObject({ id: Id, language: z.string(), level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native']) })),
  certificates: z.array(z.unknown()),
  awards: z.array(z.unknown()),
  volunteering: z.array(Experience),
  publications: z.array(z.unknown()),
  references: z.array(z.unknown()),
  interests: z.array(z.strictObject({ id: Id, text: I18nText })),
});

export const Criteria = z.strictObject({
  roles: z.array(z.string()),
  keywords: z.array(z.string()),
  excludeKeywords: z.array(z.string()),
  seniority: z.array(z.enum(['student', 'intern', 'junior', 'mid', 'senior'])),
  workload: z.strictObject({ minPercent: z.number(), maxPercent: z.number(), strongFitMaxPercent: z.number().optional() }),
  location: z.strictObject({ origin: z.string(), maxCommuteMinutes: z.number(), transport: z.literal('public'), remote: z.enum(['no', 'hybrid-ok', 'remote-only', 'any']) }),
  languagesSpoken: z.array(Lang),
  industries: z.strictObject({ prefer: z.array(z.string()), avoid: z.array(z.string()) }),
  companies: z.strictObject({ prefer: z.array(z.string()), avoid: z.array(z.string()) }),
  freeText: z.string(),
  weights: z.record(z.string(), z.number()),
});

const Source = z.strictObject({ kind: z.enum(['manual', 'posting', 'website', 'wikidata', 'user']), url: z.url().optional(), retrievedAt: IsoDateTime });
export const Company = z.strictObject({
  id: Id,
  name: z.string(),
  aliases: z.array(z.string()),
  website: z.url().optional(),
  logoFile: z.string().optional(),
  facts: z.array(z.strictObject({ field: z.enum(['size', 'founded', 'headquarters', 'industry', 'summary']), value: z.string(), source: Source })),
  watch: z.boolean().optional(),
});

export const Job = z.strictObject({
  id: Id,
  sources: z.array(z.strictObject({ kind: z.enum(['scheduled', 'search', 'watchlist', 'link', 'text', 'image']), url: z.url().optional(), site: z.string().optional(), seenAt: IsoDateTime, runId: Id.optional() })).min(1),
  company: z.string(),
  companyId: Id.optional(),
  title: z.string(),
  location: z.string(),
  remote: z.enum(['onsite', 'hybrid', 'remote']).optional(),
  workload: z.strictObject({ minPercent: z.number().optional(), maxPercent: z.number().optional(), text: z.string().optional() }).optional(),
  seniority: z.string().optional(),
  employmentType: z.string().optional(),
  contractDuration: z.string().optional(),
  postingLanguage: z.string(),
  postedAt: IsoDate.optional(),
  postedAtConfidence: z.enum(['stated', 'inferred', 'unknown']),
  postedAtNote: z.string().optional(),
  deadline: IsoDate.optional(),
  startDate: z.string().optional(),
  summary: z.string(),
  responsibilities: z.array(z.string()),
  requirements: z.array(z.string()),
  niceToHave: z.array(z.string()),
  requiredDocuments: z.array(z.string()),
  applyUrl: z.url().optional(),
  applyEmail: z.email().optional(),
  fingerprint: z.string(),
  duplicateOf: Id.optional(),
  state: z.enum(['new', 'seen', 'saved', 'dismissed', 'applying']),
  dismissal: z.strictObject({ reason: z.string(), note: z.string().optional(), at: IsoDateTime }).optional(),
  archivedAt: IsoDateTime.optional(),
});

const Evidence = z.strictObject({ profileItemId: Id.optional(), postingQuote: z.string().optional(), note: z.string().optional() });
export const Evaluation = z.strictObject({
  createdAt: IsoDateTime,
  skill: z.string(),
  skillVersion: z.string(),
  model: z.string(),
  profileHash: z.string(),
  criteriaHash: z.string(),
  hardFilters: z.array(z.strictObject({ criterion: z.string(), result: z.enum(['pass', 'fail', 'unknown']), detail: z.string() })),
  soft: z.array(z.strictObject({ dimension: z.string(), score: z.number().min(0).max(100), rationale: z.string(), evidence: z.array(Evidence) })),
  fitScore: z.number().min(0).max(100),
  fitLabel: z.enum(['strong', 'good', 'partial', 'weak']),
  pros: z.array(z.string()),
  cons: z.array(z.string()),
  gaps: z.array(z.strictObject({ requirement: z.string(), suggestion: z.string() })),
  coverage: z.array(z.strictObject({ requirement: z.string(), layer: z.enum(['required', 'preferred']), status: z.enum(['covered', 'partly', 'missing']), evidence: z.array(Evidence) })),
});

export const Application = z.strictObject({
  id: Id,
  jobId: Id,
  createdAt: IsoDateTime,
  status: z.string(),
  statusHistory: z.array(z.strictObject({ status: z.string(), at: IsoDateTime, note: z.string().optional(), auto: z.boolean().optional() })),
  checklist: z.array(
    z.strictObject({
      id: Id,
      label: z.string(),
      kind: z.enum(['cv', 'letter', 'transcript', 'reference-letter', 'diploma', 'certificate', 'work-sample', 'photo', 'language-proof', 'other']),
      origin: z.enum(['posting', 'default', 'user']),
      required: z.boolean(),
      state: z.enum(['missing', 'available', 'needs-update', 'ready', 'not-applicable']),
      matchedDocumentIds: z.array(Id),
      matchedProfileItemIds: z.array(Id),
      note: z.string().optional(),
    }),
  ),
  cvVariantId: Id.optional(),
  letterIds: z.array(Id),
  submissions: z.array(z.unknown()),
  rounds: z.array(z.strictObject({ id: Id, order: z.int(), kind: z.string(), name: z.string(), state: z.enum(['unknown', 'planned', 'scheduled', 'waiting', 'passed', 'failed', 'cancelled']), interviewerContactIds: z.array(Id) })),
  processKnown: z.boolean(),
  contacts: z.array(Id),
  reminders: z.array(z.unknown()),
  notes: z.string(),
});

export const SearchRun = z.strictObject({ id: Id, startedAt: IsoDateTime, finishedAt: IsoDateTime, source: z.string(), query: z.string(), found: z.int(), added: z.int() });
export const UsageLine = z.strictObject({ at: IsoDateTime, skill: z.string(), provider: z.string(), model: z.string(), inputTokens: z.int(), outputTokens: z.int(), costUsd: z.number() });
