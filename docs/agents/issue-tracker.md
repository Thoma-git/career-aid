# Issue tracker: the roadmap

Work for this repo is tracked in one file: [`docs/roadmap.md`](../roadmap.md) (decision 0012). There are no GitHub Issues and no `.scratch/` folder. Nothing is mirrored to GitHub.

## Conventions

- A **ticket** is a numbered **step** under its phase or milestone heading: `- [ ] **M1.3** · M · <what it delivers>`. Steps are numbered `<phase>.<n>` (`P.2`, `D.1`, `M1.3`) and are never renumbered; a step added later takes the next free number, or a letter suffix (`M1.3a`) when it has to sit between two existing steps.
- **Size** is S (< 2 h of agent work), M (about half a day) or L (1–2 days). Anything bigger is split before it starts.
- **Markers** after the text: §n (spec section), 🔑 (needs a cloud AI call, ask first), 👤 (needs the owner's hands), 🔒 (security-relevant).
- **Blocking:** steps run top to bottom inside a milestone, and a milestone starts only after the previous gate. A step that depends on a step elsewhere says so in its text: `Blocked by: M0.5`.
- **Status** is the checkbox. A done step gets ` — YYYY-MM-DD, PR #n` appended. The line `> **▶ Current step:**` near the top names the next step to work on.
- **Details** that don't fit on the step line go into the spec, a decision note (`docs/decisions/`) or `docs/milestones.md`, and the step links to them. The roadmap stays one line per step.
- Findings from real use go under `## Real-use findings`; owner approvals still open go under `## Pending owner approvals`; process changes go under `## Process log`.

## When a skill says "publish to the issue tracker"

Add the tickets as new steps in `docs/roadmap.md` under the right milestone, in dependency order (blockers first), using the format above. Show the owner the proposed lines before writing them. Don't create other files for tickets.

## When a skill says "fetch the relevant ticket"

Read the step's line in `docs/roadmap.md` (the owner usually names it by id, e.g. `M1.3`), then the spec sections and decision notes it references.

## Triage

The `triage` skill isn't part of this project's workflow, so there are no triage labels. A step's checkbox is its only state.

## Wayfinding operations

Not used. Planning happens in grill rounds and lands in the roadmap and in decision notes.
