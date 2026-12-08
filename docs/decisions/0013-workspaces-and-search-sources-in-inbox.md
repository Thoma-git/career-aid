# 0013 — "Workspace" in the UI; searches live in the Inbox

Status: accepted · 2026-12-08 · Roadmap: D.3 · Amends: spec §1, §15

## Context

Roadmap step D.3 (information architecture) surfaced four questions the spec leaves open. The owner answered them on 2026-12-08:

- Spec §15 calls a data folder a **profile**. The app also has the **master profile**, and the sidebar has a **Profile** item for it. Users would see "Profile" in the switcher and "Profile" in the nav, meaning two different things.
- Spec §15 puts saved searches and the company watchlist under Settings → Search & schedule. The search run logs (recommended, near-miss and rejected jobs, spec §7) have no screen at all. Editing a search prompt is part of finding jobs, not app configuration.
- Contacts (spec §12) and the offer comparison (spec §12) have no place in the sidebar the roadmap lists.
- The Inbox lists only `new` and `saved` jobs (spec §7). Dismissed jobs stay in the index but can't be found again, so a wrong dismiss can't be undone.

## Decision

1. **Workspace.** In the UI, a data folder that the switcher opens is called a **workspace** (de: *Arbeitsbereich*). The switcher shows the workspace name and folder path; Settings → Profiles becomes Settings → **Workspaces**. "Profile" in the UI only ever means the master profile. Code and the spec's data model may keep the identifier `profile` where it already exists (`profileName` in the manifest, `<profile-id>/<provider-id>` keychain accounts); renaming those is not required.
2. **Inbox → Sources.** Saved searches, the company watchlist and search run logs live in an Inbox sub-view, **Sources** (`/inbox/sources`). Settings → Search & schedule keeps only app behaviour: start at login, close to tray, catch-up, notification preferences, and the search-source and quota settings stay under Settings → AI. The files don't move (`searches/saved.yaml`, `searches/watchlist.yaml`, `searches/runs/`).
3. **Tracker sub-views.** The Tracker has four views: Board · Table · Contacts · Offers. Offers appears only once at least one offer is recorded. Reminders have no page of their own: Home shows Today and Upcoming, each application shows its own.
4. **Inbox state filter.** The Inbox has a state filter: **New & saved** (default, as spec §7) · **Dismissed** · **All seen**. A dismissed job can be restored from there.

## Consequences

- Spec §1 gets a glossary row for *Workspace*; spec §15's settings table is updated (Workspaces; Search & schedule without saved searches and watchlist).
- Roadmap and design texts that say "profile switcher" or "profile accent stripe" (M0.8, M1.16, `principles.md`, `direction.md`) mean the workspace switcher and the workspace accent stripe. New text uses the new names.
- D.10 (voice and copy) adds *workspace / Arbeitsbereich* to the terms list.
- `docs/design/information-architecture.md` is the reference for navigation, routes and screens.
