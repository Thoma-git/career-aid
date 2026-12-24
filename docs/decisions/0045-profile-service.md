# 0045 — Profile service

Status: accepted · 2026-12-25 · Roadmap: M2.1, M2.2, M2.3, M2.14, M3 · Spec: §5 "Master profile", §6 "Profile editor", §10 "Readiness states" · Builds on: [0019](0019-typed-ipc.md), [0031](0031-repository-layer.md), [0033](0033-version-history.md), [0041](0041-workspace-session-and-first-run.md)

## Context

M2.1 builds the core behind the profile editor (spec §6): editing each section, reordering, duplicating, the bullet library, skill evidence links, visibility and verified flags, and change events that will later mark CV variants `changedSinceApproval`. The spec doesn't say how an edit is described, what a folder with no profile yet allows, what deleting an item that proves a skill does, which items can be evidence, what a duplicate's provenance is, or whether an edit resets verification. The owner chose all six recommendations in the M2.1 question round on 2026-12-25.

## Decision

- **One typed edit at a time.** `ProfileEdit` (`packages/core/src/profile/operations.ts`) is a union of strict Zod objects. The list operations `add`, `update` (replaces the whole item), `delete`, `move` and `duplicate` work on a section, or on a list inside an item: `bullets` of experience, volunteering, education and project items, and `courses` of education items. The other operations are `set-person`, `set-verified`, `set-visibility`, `link-evidence` and `unlink-evidence`. Each item is typed by its section's schema, so the same union is the IPC input (decision 0019). `add` takes the item without an id, and the service assigns one. `move` clamps the place to the list.
- **Pure apply, checked result.** `applyProfileEdit(profile, edit, context)` works on a copy, then checks the whole profile against `MasterProfile` (`invalid-item` with the issues) and checks that every id (items, bullets, courses) is unique (`duplicate-id`). Other refusals: `no-profile`, `not-found`, `invalid-evidence`. An edit that changes nothing (same value, same place, a link that is already there) returns no changes, and the service writes nothing.
- **No profile yet.** A new folder has no `profile.yaml`. `get` returns null. `set-person` creates the file with empty sections, since the schema requires first and last name. Every other edit is refused with `no-profile`.
- **Deleting unlinks evidence.** Deleting an item, or a course, removes its id (and the ids of an education item's courses) from every skill's `evidence`, with an `updated` change for each skill it touched. Variant references to a deleted item are left alone: the `missing-profile-item` repair (decision 0037) handles them.
- **Evidence targets** are experience, volunteering, education and project items, and education courses. The spec names experience, project and course; volunteering and education prove skills just as well. `update` unlinks the courses it drops, like a delete. A skill sent whole by `add` or `update` is checked like `link-evidence`, but only for the ids it gains, so a skill with a stale link from a hand edit can still be edited.
- **Duplicate** gives the copy, its bullets and its courses new ids, puts it right after the original, and sets `source: manual, verified: false`: a draft to confirm, so a copy never feeds generation unchecked. Skills keep pointing at the original.
- **Provenance as sent.** `update` stores the item's provenance as sent, so the editor decides. `set-verified` sets `verifiedAt` to now on confirming and drops it on undoing. `set-visibility` stores each place once, in the order `cv`, `portfolio`, `private`.
- **Change events by id.** Every change is `{ section, itemId?, nested?: { list, id }, action }`, with action `created`, `updated`, `deleted` or `moved`; `person` changes carry no id. M3 marks the variants that use a changed item.
- **The service.** `createProfileService` reads the file fresh for every edit, so an edit made outside the app is kept. It writes through the open folder's repository (the watcher's, so the index stays current, and `updateYaml` keeps comments), notes the save for version history as "master profile", and tells listeners. A listener that throws doesn't undo the save; the session logs it. Refusals are results, not errors: `no-folder`, `read-only`, `unreadable` (a broken file stays in place for the Repair Center) and the edit's own codes.
- **In the session's queue.** `WorkspaceSession.profile` runs every call in the session's queue, so a folder can't close or switch mid-edit. The IPC procedures are `profile.get` and `profile.edit`.

## Consequences

- M2.2 and M2.3 build the editor on `profile.edit`. A form that adds bullets or courses while editing an item either sends separate `add` edits, or gives the new entries ULIDs itself: `update` needs every nested entry to have an id, and refuses a clash.
- Every edit rewrites the whole file through `updateYaml`, which is fine at profile size. A list reorder moves comments by position (decision 0031).
- History messages say "Updated master profile" without the item's name; per-item history (spec §6 "History") comes with the editor.
- M2.14's "Confirm all in section" is a series of `set-verified` edits, or a new operation added then.
