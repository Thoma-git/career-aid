// One application to one job: `applications/<id>/application.yaml` (spec §5, §9, §12).
import { z } from 'zod';

import {
  Amount,
  Currency,
  Id,
  ISODate,
  ISODateTime,
  PayPeriod,
  Percent,
  RelativePath,
  Sha256,
  Text,
} from './shared';

/** Spec §9; the transitions are the state machine's job, not the schema's. */
export const APP_STATUSES = [
  'interested',
  'preparing',
  'submitted',
  'in-process',
  'offer',
  'accepted',
  'rejected',
  'withdrawn',
  'ghosted',
  'closed',
] as const;
export const AppStatus = z.enum(APP_STATUSES).meta({ id: 'AppStatus' });
export type AppStatus = z.infer<typeof AppStatus>;

export const ChecklistItem = z
  .strictObject({
    id: Id,
    label: Text,
    kind: z.enum([
      'cv',
      'letter',
      'transcript',
      'reference-letter',
      'diploma',
      'certificate',
      'work-sample',
      'photo',
      'language-proof',
      'other',
    ]),
    origin: z.enum(['posting', 'default', 'user']),
    required: z.boolean(),
    state: z.enum(['missing', 'available', 'needs-update', 'ready', 'not-applicable']),
    matchedDocumentIds: z.array(Id),
    matchedProfileItemIds: z.array(Id),
    note: Text.optional(),
  })
  .meta({ id: 'ChecklistItem' });

/** What was sent, frozen: the files live in snapshots/<id>/ and never change (spec §9). */
export const Submission = z
  .strictObject({
    id: Id,
    at: ISODateTime,
    channel: z.enum(['portal', 'email', 'in-person', 'other']),
    channelNote: Text.optional(),
    files: z.array(
      z.strictObject({
        /** Relative to snapshots/<submission-id>/. */
        path: RelativePath,
        sha256: Sha256,
        role: Text,
      }),
    ),
  })
  .meta({ id: 'Submission' });

export const Reflection = z
  .strictObject({
    questionsAsked: z.array(Text),
    wentWell: z.string(),
    improve: z.string(),
    feeling: z
      .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
      .optional(),
  })
  .meta({ id: 'Reflection' });

export const Round = z
  .strictObject({
    id: Id,
    order: z.int().min(0),
    kind: z.enum([
      'screening',
      'recruiter-call',
      'technical',
      'take-home',
      'case',
      'assessment',
      'on-site',
      'final',
      'reference-check',
      'offer',
      'other',
    ]),
    name: Text,
    state: z.enum(['unknown', 'planned', 'scheduled', 'waiting', 'passed', 'failed', 'cancelled']),
    scheduledAt: ISODateTime.optional(),
    durationMinutes: z.int().min(1).optional(),
    /** A place or a video link. */
    location: Text.optional(),
    interviewerContactIds: z.array(Id),
    /** Relative to the application folder, e.g. prep/<round-id>.md. */
    prepFile: RelativePath.optional(),
    reflection: Reflection.optional(),
  })
  .meta({ id: 'Round' });

export const Reminder = z
  .strictObject({
    id: Id,
    dueAt: ISODateTime,
    kind: z.enum(['deadline', 'follow-up', 'interview', 'thank-you', 'ghost-check', 'custom']),
    text: Text,
    done: z.boolean(),
    auto: z.boolean(),
  })
  .meta({ id: 'Reminder' });

export const Offer = z
  .strictObject({
    salary: Amount,
    currency: Currency,
    period: PayPeriod,
    workloadPercent: Percent,
    startDate: ISODate.optional(),
    vacationDays: z.number().min(0).optional(),
    contractType: Text.optional(),
    benefits: z.array(Text),
    deadline: ISODate.optional(),
    notes: z.string().optional(),
  })
  .meta({ id: 'Offer' });

export const Application = z
  .strictObject({
    id: Id,
    jobId: Id,
    createdAt: ISODateTime,
    status: AppStatus,
    statusHistory: z.array(
      z.strictObject({
        status: AppStatus,
        at: ISODateTime,
        note: Text.optional(),
        auto: z.boolean().optional(),
      }),
    ),
    checklist: z.array(ChecklistItem),
    cvVariantId: Id.optional(),
    letterIds: z.array(Id),
    submissions: z.array(Submission),
    rounds: z.array(Round),
    /** True when the full process is known up front. */
    processKnown: z.boolean(),
    /** Contact ids, from applications/contacts.yaml. */
    contacts: z.array(Id),
    reminders: z.array(Reminder),
    /** Markdown. */
    notes: z.string(),
    offer: Offer.optional(),
    outcome: z
      .strictObject({
        kind: z.enum(['accepted', 'rejected', 'withdrawn', 'ghosted', 'closed']),
        at: ISODateTime,
        /** The round the process ended at. */
        stage: Id.optional(),
        reason: Text.optional(),
      })
      .optional(),
  })
  .meta({
    title: 'career-aid application',
    description: 'applications/<id>/application.yaml: one application (spec §5, §9).',
  });
export type Application = z.infer<typeof Application>;
