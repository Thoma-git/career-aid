# 0046 — Profile editor: saving, confirming, unsaved text

Status: accepted · 2026-12-25 · Roadmap: M2.2, M2.3, M2.14 · Spec: §6 "Profile editor", "Review screen" · Amends: spec §6 and §10 (wording), `components.md` (`BilingualField`), wireframes 03, 17, 21 and index (wording) · Builds on: [0008](0008-ui-and-tooling-updates.md), [0018](0018-electron-shell.md), [0044](0044-workspace-switching-and-watching.md), [0045](0045-profile-service.md)

## Context

M2.2 builds the editor's shell and the pages for experience, education and projects. Wireframe 17 says that editing saves as you go. The spec doesn't say when exactly, what happens to text that can't be saved, whether typing or editing an item confirms it, whether deleting asks, or how an empty workspace begins. The spec and wireframes said "Unverified" and "Verify" where `voice-and-copy.md` says "Not confirmed" and "Confirm". The owner accepted all seven recommendations in the M2.2 question round on 2026-12-25.

## Decision

- **Typed by hand is confirmed.** A new item gets `source: manual, verified: true`. Copies and imports start unconfirmed (decision 0045).
- **Editing keeps the status.** A confirmed item stays confirmed, an unconfirmed one stays unconfirmed until **Confirm**.
- **Saving on leaving a field.** Leaving a field, or choosing a value, saves the item if all of it fits the schema. Otherwise nothing is saved, the field says what is needed and the text stays. A new item is stored once its required fields are filled. Visibility is stored at once, whatever the other fields hold.
- **Unsaved text is never dropped silently.** Moving on (another item, page or workspace) first saves what can be saved, then asks "Discard unsaved changes?" about the rest. The router's blocker covers navigation; opening a workspace asks through `lib/leave-check.ts`, since it replaces the page without navigating. If `profile.yaml` breaks outside the app, the page keeps the last profile it could read, with the text.
- **Only changed fields are written.** Each save reads the profile afresh and replaces the fields the person changed since the form last matched the file, so an edit made outside the app to other fields or bullets stays. Values an input can't show in full, such as a technology containing a comma, stay as stored until that field is edited.
- **Deleting asks**, and says how many skills lose the item as evidence. There is no Undo: core can't restore an item's id and links.
- **An empty workspace** starts with a form for the first and last name (`set-person`). It checks again that no profile has arrived before it writes.
- **Words.** The UI says "Not confirmed" and "Confirm" ("Nicht bestätigt", "Bestätigen"). The data field stays `verified`.
- **Forms.** React Hook Form holds the inputs. `lib/profile-form.ts` turns each field into its stored value and back, and checks the result against core's own Zod schema. The renderer may import `@career-aid/core/forms` at run time: schemas and pure helpers only, nothing that reaches files or keys. Everything else still goes over IPC.
- **CSP.** The policy is unchanged. Zod runs `jitless` in the renderer, because its probe for `new Function` is a violation. Base UI's `CSPProvider` turns off its `<style>` tags.
- **dnd-kit classic.** `SortableList` uses `@dnd-kit/core` and `@dnd-kit/sortable`. `@dnd-kit/react` was at 0.5 and adds a `<style>` tag at run time.

## Consequences

- A section is defined by its codecs (`lib/profile-form.ts`), its entry in `lib/profile-sections.ts` and its inputs (`section-fields.tsx`), since M2.3 (decision 0047). `/profile` opens on Personal.
- **Translate with AI**, "Used in CV variants" and an item's history appear with the features behind them (M2.15, M3, and a later step for history).
- An outside edit in the milliseconds between a save's read and its write can still be overwritten.
- Tags are typed with commas for now; the combobox in `components.md` can replace the input without changing the data.
