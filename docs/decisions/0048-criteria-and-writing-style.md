# 0048 — Criteria and writing style

Status: accepted · 2026-12-27 · Roadmap: M2.4, M2.10, M2.16, M4.7 · Spec: §5 "Criteria", §6 "Onboarding flow", §8 "Hard filters" · Amends: spec §5 and §8 (languages, optional criteria), wireframe 02 (languages, stop picker) · Builds on: [0015](0015-design-review-d6.md), [0028](0028-data-file-schemas.md), [0045](0045-profile-service.md), [0046](0046-profile-editor.md)

## Context

M2.4 builds the criteria wizard and the writing-style input. Spec §8 checks a posting's languages "at the required level", but `criteria.languagesSpoken` held only `de` and `en`, without levels, while the master profile has every language with its level. The wireframe saves as the person goes, but the schema refused criteria without a workload, an origin and a maximum commute. The spec didn't say where the pages live before onboarding exists (M2.16), or how `writing-style.md` is laid out. The owner accepted all five recommendations in the M2.4 question round on 2026-12-27.

## Decision

- **Languages come from the master profile.** `languagesSpoken` is gone. The language filter reads the profile's confirmed languages with their levels; the criteria page lists them and links to their page.
- **Not set is allowed.** `workload`, `location.origin` and `location.maxCommuteMinutes` are optional. A filter whose criterion isn't set answers `unknown`. Remote starts as `any`.
- **A weight above 0.** Weights that are all 0 are refused, because the fit score is a weighted mean.
- **No migration.** A `criteria.yaml` with `languagesSpoken` doesn't validate until the line is removed. The roadmap asks for migrations from v0.6.0.
- **Pages.** `/profile/criteria` and `/profile/writing-style` are in the Profile page's list, below the sections, and work before the profile has a name. Without criteria, **Set up criteria** starts the wizard's three groups. Finishing it, even with nothing filled in, writes the file; from then on the page shows all groups and the weights. The wizard doesn't ask for weights.
- **Saving** works as in the profile editor (0046): on leaving a field, only changed fields, outside edits kept. The numbers of the workload range are saved together, on leaving all of them.
- **The origin is plain text.** Nothing is sent. Suggested stops need the commute lookup and come with M4.7.
- **`writing-style.md` is one text.** The page shows the whole file in one field and never takes it apart. **Add a sample letter** inserts a `##` heading at the end. A save names the text it began with; if the file holds something else by then, core refuses it with `changed`, and the person chooses between the file's text and their own.

## Consequences

- M4.7 matches a posting's language names against the profile's, which are free text ("Deutsch", "German").
- A skill that writes gets `writing-style.md` whole (M2.10). The page warns that a model reads it.
- `useSaver` holds what the three editors share: the queue, the status and the question before unsaved text is lost.
- M2.16 puts the wizard and the writing-style field into the onboarding steps.
- The slider is ours (`components/app/range-slider.tsx`): shadcn's can't name its two thumbs for a screen reader.
