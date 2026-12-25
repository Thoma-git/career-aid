# 0047 — Profile editor: every item confirmable, evidence, hints

Status: accepted · 2026-12-25 · Roadmap: M2.3, M2.13, M2.14, M3.5, M5.3 · Spec: §5 "Master profile", §6 "Review screen", "Profile editor" · Amends: spec §5 (provenance on five more lists), spec §6 (completeness hints), [0045](0045-profile-service.md) (`set-verified` reaches every section) · Builds on: [0028](0028-data-file-schemas.md), [0046](0046-profile-editor.md)

## Context

M2.3 adds the remaining pages of the profile editor. Headlines, summaries, links, languages and interests had no provenance in the data model, so an import could not mark them unconfirmed, although spec §6 says that unverified items MUST NOT feed any generating skill. The spec also doesn't say where completeness hints show, how evidence is chosen, or how a photo and linked documents get into the profile before the app can store such files. The owner accepted all six recommendations in the M2.3 question round on 2026-12-25.

## Decision

- **Every item carries provenance.** Headlines, summaries, links, languages and interests get the same required `provenance` as the other sections, and `set-verified` takes any section. The person has none: it is a single record, not a list of claims.
- **No migration.** A profile written before this with any of the five fails validation. The roadmap asks for migrations from v0.6.0 on, and no real data exists yet, so `schemaVersion` stays.
- **Pages.** One page per section, except **Headline**, which holds headlines and summaries, and **Personal**, which is one form for the person and the page `/profile` opens on.
- **Evidence** is linked from the skill, through a searchable list of jobs, projects, education, courses and volunteering. Each tick is one `link-evidence` or `unlink-evidence` edit, saved at once. Unconfirmed entries can be linked and are marked; a course counts as confirmed when its education entry is. A link that names nothing any more is shown, so it can be removed.
- **Hints** are quiet lines in the open entry, or on the bullet or course they are about. They block nothing, aren't counted and can't be dismissed. In the list, only a skill without evidence says so.
  - A bullet: no digit in its text and nothing under results.
  - A project: neither start nor end; neither website nor source code. A certificate, award or publication: no date.
  - A missing language: only when the profile has text in both languages somewhere, so a profile in one language isn't nagged.
- **The sidebar** counts the unconfirmed entries on Profile, and shows nothing at zero.
- **References** start as `on-request`, so contact details stay off the CV until the person decides otherwise.
- **Left out:** choosing a photo (M3.5) and linking documents (M5.3). Values already in the file are kept.

## Consequences

- M2.13 marks every imported item unconfirmed. The person's details have no such flag, so the review screen (M2.14) must show them to be checked before they are stored.
- Input builders for skills (M2.10) can filter every section by `provenance.verified`, with no exceptions but the person.
- A new section needs its form kind, its page in `lib/profile-pages.ts`, its entry in `lib/profile-sections.ts` and its inputs in `section-fields.tsx`; the types and a test fail if one is missing.
- A required choice shows a placeholder, never an empty option that disappears: Base UI resets a select's value when its options change.
