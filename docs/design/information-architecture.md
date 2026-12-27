# Information architecture

Where everything lives in career-aid: the sidebar, the routes, every screen and the elements that are always on screen. Read it before D.5 (components), D.6 (wireframes), D.7 (mock-ups) and any UI step from M0.8 on. It follows the [principles](principles.md) and the [visual direction](direction.md); naming choices are in [decision 0013](../decisions/0013-workspaces-and-search-sources-in-inbox.md).

Labels are given in English with a working German label. [`voice-and-copy.md`](voice-and-copy.md) (D.10) settles the final wording; layouts are sized for the German one (principle 7).

## 1. The model in one paragraph

A **workspace** is one data folder: one person's data (decision 0013; spec §15 calls it a profile). Inside a workspace, work flows left to right through the core loop (spec §2): jobs arrive in the **Inbox**, the user decides, an accepted job becomes an application in the **Tracker**, and the application pulls material from **Profile**, **CVs**, **Letters** and **Documents**. **Home** collects what needs attention today from all of them. Everything about the app itself (AI, schedules, appearance, backups) sits in **Settings**.

## 2. Sidebar

```
┌──────────────────────────────┐
│ ▌ Jane Doe              ⌄   │  workspace switcher: accent stripe, name, folder path
│ ▌ ~/Documents/career-aid     │
│                              │
│ ⌂  Home                      │  ┐
│ ✉  Inbox                 3   │  │ Daily work
│ ▤  Tracker                   │  ┘
│                              │
│ ☺  Profile                   │  ┐
│ ▧  CVs                       │  │ Material
│ ✎  Letters                   │  │
│ ▢  Documents                 │  ┘
│                              │
│ ▥  Statistics                │    Insight
│                              │
│ ⚠  Repair Center         2   │  only while issues exist
│ ⚙  Settings                  │
│ ──────────────────────────── │
│ ● Local only                 │  shown while "Keep my data on this device" is on
│ <model> · Ollama             │  active strong-tier model; opens Settings → AI
└──────────────────────────────┘
```

| # | Item | DE (working) | Route | Badge | Shortcut |
| --- | --- | --- | --- | --- | --- |
| 1 | Home | Start | `/` | — | Ctrl/⌘ 1 |
| 2 | Inbox | Eingang | `/inbox` | count of `new` jobs | Ctrl/⌘ 2 |
| 3 | Tracker | Bewerbungen | `/tracker` | — | Ctrl/⌘ 3 |
| 4 | Profile | Profil | `/profile` | count of unverified items, while > 0 | Ctrl/⌘ 4 |
| 5 | CVs | Lebensläufe | `/cvs` | — | Ctrl/⌘ 5 |
| 6 | Letters | Briefe | `/letters` | — | Ctrl/⌘ 6 |
| 7 | Documents | Dokumente | `/documents` | — | Ctrl/⌘ 7 |
| 8 | Statistics | Statistik | `/statistics` | — | Ctrl/⌘ 8 |
| 9 | Settings | Einstellungen | `/settings` | — | Ctrl/⌘ , |
| — | Repair Center | Reparatur-Center | `/repair` | issue count | via palette |

Rules:

- **Badges only for things that need action** (principle 3): new jobs, unverified profile items, repair issues. No badge for totals.
- **Profile** groups the master profile, criteria and writing style (spec §6). It always means the master profile; the data folder is the workspace (decision 0013).
- **Tracker** is the home of applications; there is no separate "Applications" item. An application opens as a workspace screen under `/tracker/:applicationId`.
- The sidebar collapses to icons (with tooltips) below about 900 px window width, so the app works in half a 14" screen (persona). Badges stay visible as dots.
- Nav item names are the page titles; the user never sees a different word for the same place.

## 3. Routes

TanStack Router, file-based (M0.8b). One workspace is open at a time, so routes carry no workspace id. Search params hold filters and view state, so the back button and the palette can restore them.

```
/welcome                                   first run, no workspace open (outside the shell)
/onboarding/:step                          ai | source | review | criteria | style | first-cv | done (outside the shell)

/                                          Home
/inbox                                     Inbox            ?state=new-saved|dismissed|all&sort=&source=&score=…
/inbox/search                              Find me … results (live run)       ?run=<run-id>
/inbox/sources                             Sources: saved searches, watchlist, run logs
/inbox/sources/runs/:runId                 Run log
/inbox/:jobId                              Job detail + evaluation

/tracker                                   Tracker board    ?view=board (default)
/tracker/table                             Tracker table
/tracker/contacts                          Contacts
/tracker/offers                            Offer comparison (only when an offer exists)
/tracker/:applicationId/:tab               Application workspace; tab = posting | checklist | cv | letter | messages | documents | contacts | notes | process
/tracker/:applicationId/cv/tailor          Tailoring step 1: CV brief (decision 0015)
/tracker/:applicationId/cv/tailor/review   Tailoring step 2: review in three panels
/tracker/:applicationId/process/:roundId   Round side panel open over the Process tab

/profile                                   → /profile/personal
/profile/:section                          Profile editor; section = personal | headline | experience | education | projects | skills | languages | certificates | awards | volunteering | publications | references | interests | links
/profile/import                            CV import review (later imports; onboarding uses /onboarding/review)
/profile/criteria                          Criteria
/profile/writing-style                     Writing style

/cvs                                       CV library
/cvs/themes                                Themes
/cvs/themes/:themeId                       Theme editor
/cvs/:variantId                            Variant editor
/cvs/:variantId/review                     Review mode

/letters                                   Letters & messages
/letters/:letterId                         Letter or message editor      ?version=<n>&compare=<n>

/documents                                 Documents library            ?category=
/documents/:documentId                     Document detail
/documents/dossier                         Dossier builder              ?application=<id>

/statistics                                Statistics

/repair                                    Repair Center

/settings                                  → /settings/workspaces
/settings/:page                            workspaces | ai | search-schedule | reminders | documents | language | backups | appearance | about

/dev/kitchen-sink                          development builds only (M0.8b)
```

Detail screens keep the parent's sidebar item active (a job keeps **Inbox** active, an application keeps **Tracker** active). Every detail screen has a breadcrumb back to its list, with the list's filters restored.

## 4. Screen inventory

29 screens: 3 outside the shell, 26 inside (the roadmap estimated about 25). The round panel is counted because it holds a lot (prep, reflection); other dialogs and panels are listed under [Not a screen](#not-a-screen). "Empty" says what the screen shows when it has nothing yet; it explains what will appear and offers one next step (principle 3).

### Outside the shell

| # | Screen | Route | Purpose | Spec | Main actions | Empty / first state |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Welcome | `/welcome` | Choose UI language, then open or create a workspace | §4 | Create a new data folder · Open an existing data folder · Try with example data | Always the first state. Refusals (folder inside the app's source tree, not empty) show inline under the picker. |
| 2 | Onboarding | `/onboarding/:step` | Guided setup: AI → profile source → review → criteria → writing style → first CV → done. A step indicator shows where the user is; skippable steps say what is lost. | §6, §14 | Per step: pick a **primary** and an optional **backup** model, each with a Local | Cloud switch starting on Local (installed, recommended and Hugging Face GGUF models; cloud providers with cost, privacy, openness labels, key + test), **Use these**, Keep my data on this device (decision 0015); Import a CV (PDF) · Start from scratch · Import JSON Resume; criteria form; paste letters; pick theme | AI step with no runtime found: the short install guide and **Skip for now** ("AI features stay off until you set them up"). |
| 3 | CV import review | `/onboarding/review`, `/profile/import` | Check every extracted item against the PDF | §6 | Confirm · Edit · Delete per item · Confirm all in section (asks once) · click an item → highlight in PDF | Not reachable without an import. Extraction failed: the error, **Try again**, **Start from scratch instead**. |

### Daily work

| # | Screen | Route | Purpose | Spec | Main actions | Empty state |
| --- | --- | --- | --- | --- | --- | --- |
| 4 | Home | `/` | What needs me today, what is new, what am I waiting for | §12 | Cards: **Today** (due reminders, interviews today/tomorrow, deadlines ≤ 7 days, missed notifications), **New** (count + top 3 recommendations), **Waiting** (applications with days waited), **Needs attention** (CVs/letters not ready on active applications, repair issues). Primary action: **Add a job**. | New workspace: three suggested next steps from onboarding: Add a job by link · Set up daily recommendations · Upload your transcripts and references. Each card is hidden while it has nothing, except Today, which says "Nothing due today". |
| 5 | Inbox | `/inbox` | Decide on jobs: list of `new` and `saved`, sorted by fit, with salary | §7, §8 | "Find me …" search bar · **Add a job** (link, text, image, mixed) · per row: Open, Save, Dismiss… (reasons 1–9), Start application · state filter: New & saved / Dismissed / All seen (decision 0013) · filters: source, score, workload, location, date · keyboard J/K, S, D, Enter | "No jobs yet. Paste a link to a posting, or set up a saved search to get recommendations." **Add a job** · link to Sources. Filters that hide everything say so and offer **Clear filters**. |
| 6 | Find me … results | `/inbox/search` | Live on-demand search with progress and results | §7 B | Stop · criteria on/off for this search · results act like Inbox rows · **Save as scheduled search** | No search source configured: search bar disabled with "Set up a search source in Settings → AI"; manual input still works. Run with no matches: "No matches: 41 checked, 0 passed the filters", with the rejected list. |
| 7 | Job detail | `/inbox/:jobId` | One posting and its evaluation; the place to decide | §7, §8 | In this order (decision 0015): company header (logo, size, founded, summary, sources) · at a glance (level, type and contract length, workload, place, salary, deadline) · your criteria met / not met / unknown · required and preferred requirements with coverage · posting next to the salary card · fit details, pros/cons and gaps last · **Start application** (primary) · Save · Dismiss… · Watch this company · Re-evaluate (when stale) · Merge / Keep separate for a possible duplicate · open posting text / source URLs | Evaluation not run (no AI): the posting and hard filters that need no AI, with "Evaluation needs an AI model" and a link to Settings → AI. Salary with no sources: "Insufficient data", never a number. |
| 8 | Sources | `/inbox/sources` | Saved searches, company watchlist and the history of runs | §7 A, D | Add / edit saved search (prompt, schedule, results wanted, freshness, near-misses) · Run now · Add company (URL, detected source shown) · watchlist schedule · run list (date, checked, recommended, cost) | "No saved searches. A saved search runs on a schedule and brings up to 3 fitting jobs." **Add a saved search** pre-filled from criteria. Watchlist: "Add companies you'd like to work for; checking them costs no AI tokens unless something changes." |
| 9 | Run log | `/inbox/sources/runs/:runId` | What one run did and why | §7 A | Recommended (with one-line reasons) · near-misses · rejected with reasons · queries used · stop reason (budget, quota) · open a job | Not reachable when empty; a run that found nothing still lists what it checked. |
| 10 | Tracker board | `/tracker` | Every live application by status | §12, §9 | Columns Interested · Preparing · Submitted · In process · Offer, collapsed Closed group · drag between columns (illegal moves refused with the reason) · search across jobs, applications, notes, contacts · view switch Board / Table / Contacts / Offers | "No applications yet. Start one from a job in the Inbox." Link to Inbox. |
| 11 | Tracker table | `/tracker/table` | The same applications as a sortable, filterable table | §12 | Columns: company, title, status, current round, last activity, days waiting, next action, deadline, fit, source, CV variant · sort, filter, column choice | As the board. |
| 12 | Contacts | `/tracker/contacts` | Recruiters and interviewers across applications | §12 | Add, edit, merge duplicates · see the applications and rounds a contact is on · Write… a message to them | "Contacts appear here when you add them to an application or round, or take them from a posting." |
| 13 | Offers | `/tracker/offers` | Compare open offers | §12 | Table: salary (yearly FTE and actual), workload, start, vacation, benefits, commute, fit, estimate range · Write negotiation message | Hidden from the view switch until an offer exists. |
| 14 | Application workspace | `/tracker/:applicationId/:tab` | Prepare, submit and follow one application | §9, §10, §11, §12 | Top bar: status, deadline countdown, fit label, next action, **Mark as submitted** (primary while preparing), Write… menu · CV dropdown in the checklist with the recommended variant preselected · Download per item and Download all (zip) · tabs Posting · Checklist · CV · Letter · Messages · Documents · Contacts · Notes · Process · blocking checklist items pinned above the tabs · "CV changed since you applied" banner · missing posting archive warning | A fresh application opens on **Checklist** with the next action. CV tab before a variant is linked: the reuse-before-create ranking (Use as is · Tailor a copy · Create from master). Process tab before submission: the planned rounds or one "?" node. |
| 15 | Round panel | `/tracker/:applicationId/process/:roundId` | One round: when, who, prep, reflection | §9, §12 | Date and time (.ics export), duration, place or link, interviewers, prep pack (generate, edit), reflection form, attachments, "what they have from you" (snapshot), mark passed / failed (asks) / cancelled | A "?" node opens as "What's next?": pick kind, name, date, interviewers. |
| 16 | Tailoring | `/tracker/:applicationId/cv/tailor`, `…/review` | Set a CV brief, then accept, edit or regenerate each AI-written section | §10 | Step 1 brief: sections and order, items per section, max pages, language, length, design (workspace default theme) · **Generate CV** · Step 2: master profile with "→ section" mapping · coverage · section cards with diff, reason, sources, Accept / Edit / Regenerate · preview · grounding violations (edit, remove, "I confirm this is true") · **Save variant** (starts as Generated) | While the skill runs: progress and Stop. Skill failed: the readable error and **Try again**. |

### Material

| # | Screen | Route | Purpose | Spec | Main actions | Empty state |
| --- | --- | --- | --- | --- | --- | --- |
| 17 | Profile editor | `/profile/:section` | Maintain the master profile, one section per page | §6 | List/detail, drag to reorder, duplicate · DE / EN tabs per field, Translate with AI · bullet library · skill evidence links · visibility (CV, portfolio, private) · completeness hints · item history · Export public profile · Import a CV | Per section: "No experience yet." **Add experience**. Unverified items show dashed with a "Not confirmed" badge and **Confirm**. |
| 18 | Criteria | `/profile/criteria` | What Jane is looking for | §6, §8 | The wizard's fields as one form · weights (Advanced) · languages from the master profile · criteria suggestions from dismiss patterns (accept / ignore) | Before onboarding filled it: **Set up criteria** starts the wizard. |
| 19 | Writing style | `/profile/writing-style` | Tone notes and sample letters for writing skills | §6, §11 | Paste a letter · describe tone · edit `writing-style.md` | "Optional. Paste one or two letters you've written so drafts sound like you." |
| 20 | CV library | `/cvs` | All CV variants | §10 | Grid cards (thumbnail, name, language, theme, readiness, "Master profile changed", last used, applications, response rate) · New variant · Open, Duplicate, Rename, Download PDF, Delete · filters readiness, language, tag · Themes | "No CVs yet. Create a General CV from your master profile." **Create a CV**. |
| 21 | Variant editor | `/cvs/:variantId`, `/cvs/:variantId/review` | Build one CV; review mode for approval | §10 | Left: master profile tree (check in/out, bullets, reorder, local override, Save to master) · right: live preview, page count, overflow warning · top: language toggle, theme picker, readiness control · AI drafts: Write a summary, Rephrase bullets (decision 0015) · review mode: section by section, Mark as read, Needs work notes, Thumbs up when all read | A new variant from master opens with everything verified checked in. Unverified items are disabled with "Verify first". |
| 22 | Theme editor | `/cvs/themes`, `/cvs/themes/:themeId` | Parameters of a theme, with live preview | §10 | Template, accent, font, size, margins, photo, personal details, date format, section order, max pages · preview with Jane Doe or the General variant · user template errors shown with fallback to classic | The three built-in themes are always there. |
| 23 | Letters & messages | `/letters` | Every letter and message across applications | §11 | List grouped by application, filter by type, readiness, language · **Write…** (type, application) | "Letters and messages you write for applications appear here." **Write…** |
| 24 | Letter / message editor | `/letters/:letterId` | Draft, review, version, copy; letters, messages and form answers | §11 | Letters: Markdown with live PDF preview · messages: plain text with character count · readiness (letters per section, messages one read-through) · Ask AI (whole text) and AI on a selection with inline suggestions (decision 0015) · versions and compare · grounding violations · Copy · Copy subject · Open in mail app · Mark as sent | Reached only with content; generation in progress shows progress and Stop. |
| 25 | Documents library | `/documents`, `/documents/:documentId` | Every document for applications, plus what was sent | §13 | Categories (CVs with latest thumbs-up per language pinned) · upload by drop or picker with suggested metadata to confirm · detail: preview, metadata, tags, expiry, notes, "used in" · type, pages and size per file · Tools: shrink images, images to PDF, split/extract pages, merge (decision 0015) · Download, Download several (zip) · read-only "Sent" groups per application · Dossier builder | "Upload transcripts, references and certificates once; applications pick them from here." **Upload documents**. |
| 26 | Dossier builder | `/documents/dossier` | Merge chosen documents into one PDF | §13 | Pick CV, letter, documents · order (default from the checklist) · cover page, table of contents · size with warning above the limit, compress images · **Build dossier** | Opened from an application: pre-filled from its checklist. Opened alone: "Pick the documents to merge." |

### Insight and system

| # | Screen | Route | Purpose | Spec | Main actions | Empty state |
| --- | --- | --- | --- | --- | --- | --- |
| 27 | Statistics | `/statistics` | How the search is going | §12 | Period picker · funnel · response rate and time to first response by channel, CV variant, fit label · dismiss reasons over time · search runs and AI cost · "view data" table per chart | "Statistics start once you've applied to a few jobs." Charts with too little data say how many more points they need. |
| 28 | Repair Center | `/repair` | Issues found on open, with fixes | §4 | Per issue: what is wrong, the file, open in system editor, restore from backup, revalidate, accept suggested fix, discard (asks) | "No issues. The data folder was checked when it opened." (Reached only through the palette when clean.) |
| 29 | Settings | `/settings/:page` | App and workspace configuration; nine pages | §15, §14 | Workspaces · AI (providers, local runtimes and model download, This is my own machine, Keep my data on this device, keys with Test / Remove, primary and backup model (tiers and per-skill under Advanced), search sources and quota guard, budget, redaction, what's sent) · Search & schedule (start at login, close to tray, catch-up, notifications; decision 0013) · Reminders · Documents · Language & locale · Backups · Appearance · About | AI page with nothing configured: the onboarding AI step in place. |

### Not a screen

| Element | Where | Spec |
| --- | --- | --- |
| Add a job | Dialog over any screen (Home and Inbox primary action, palette, Ctrl/⌘ N): link(s), text, image drop, note. Fetch failure offers paste text, drop screenshot, or the capture window. | §7 C |
| Capture window | A separate, isolated window for archiving and blocked pages: the page plus one bar with **Capture this page** and **Cancel**. | §14 |
| Mark as submitted | Dialog: date, channel, files (pre-selected from the checklist), then the snapshot is written. | §9 |
| Dismiss… | Popover with the 12 reasons (1–9 for the first nine) and an optional note. | §8 |
| What will be sent | Expandable panel before every AI action that sends data off the device. | §14 |
| Catch-up prompt | Dialog on launch: "3 scheduled searches were missed. Run one now?" | §3 |
| Ghost check | A reminder on Home with **Still waiting** / **Mark ghosted**. | §9 |

## 5. Global elements

Present on every screen inside the shell.

- **Workspace switcher** (top of the sidebar). A white card with the workspace accent stripe, workspace name and data-folder path (principle 2). Opens a menu: known workspaces with last opened, **Open another folder…**, **Create a new workspace…**, **Manage workspaces** (Settings → Workspaces). Switching closes the current folder cleanly and validates the next one; a short full-window progress state shows while it opens. The window title is `<workspace name> — career-aid` (spec §15).
- **Workspace accent stripe.** A 4 px stripe in the workspace's accent colour on the switcher card and along the top edge of the window, so two workspaces never look alike (spec §15). The colour palette is D.4's.
- **Command palette** (Ctrl/⌘ K; the search field in the page header opens it). Searches screens, jobs, applications, CV variants, letters, documents and contacts, and runs actions: Add a job, Find me …, Write <type> for <company>, Mark as submitted, Switch workspace, Open Repair Center, toggle theme. Every shortcut in the app is listed in it (principle 6).
- **Page header.** Page title, the palette's search field with its `Ctrl K` hint, and at most one primary action (principle 3).
- **AI status** (sidebar bottom). The active strong-tier model and runtime; the **Local only** badge while *Keep my data on this device* is on. With no AI configured: "AI off" with a link to Settings → AI. With the monthly budget past 80 %: the share used, in amber.
- **Repair Center entry.** A sidebar item with an issue count, shown only while issues exist; issues also appear in Home → Needs attention.
- **Status banners** (top of the main area, one at a time, most serious first):
  1. Read-only: "Opened read-only: <reason>" (lock held by another process, newer `schemaVersion`), with what the user can do.
  2. Demo: "Example data. Changes are thrown away when you close the app." with **Create your own workspace**.
  3. Running work: a scheduled run or search in progress, with Stop.
- **Notifications** appear as OS notifications and, when missed, on Home → Today (spec §12).
- **Global shortcuts:** Ctrl/⌘ K palette · Ctrl/⌘ N add a job · Ctrl/⌘ 1–8 sidebar items · Ctrl/⌘ , Settings · Esc closes the topmost dialog or panel. List shortcuts (Inbox J/K, S, D, Enter, 1–9) apply only while the list has focus.

## 6. Cross-links

The paths Jane takes most, and the screens they cross. Wireframes (D.6) must make each one at most two clicks or one shortcut.

| From | To | How |
| --- | --- | --- |
| Home → Today item | Application workspace or round panel | Click the item |
| Home → New | Job detail | Click a recommendation |
| Inbox row | Application workspace | **Start application** (row action or job detail) |
| Application → CV tab | Variant editor / Tailoring review | Use as is · Tailor a copy · Create from master |
| Application → Checklist missing item | Documents upload, category pre-filled | **Upload** on the item |
| Application → Write… | Letter / message editor | Menu or palette ("Write follow-up for <company>") |
| Application → Documents tab | Dossier builder | **Build dossier** |
| CV library card | Applications it was sent to | "Used in" list |
| Document detail | Applications whose snapshots include it | "Used in" list |
| Any unverified item badge | Profile editor at that item | Click the badge |
| Any AI-off explanation | Settings → AI | Link in the explanation |
| Job detail | Sources (company watchlist) | **Watch this company** |

## 7. Principles traded off

- **Calm over busy (3) vs keyboard-first (6):** the sidebar shows no shortcut hints, to stay quiet; shortcuts are in tooltips and the palette instead.
- **Calm over busy (3):** Offers hides until an offer exists, and Repair Center until an issue exists, so the sidebar and view switch show only what has content. The cost is that a user can't find these places in advance; the palette always lists them.
- **Built for two languages (7):** "Lebensläufe", "Einstellungen" and "Reparatur-Center" are the longest nav labels and must fit the 220 px sidebar at 14 px next to a badge without truncating (D.6 checks this with real text). Collapsed icon mode below 900 px keeps both languages workable in half a 14" screen.
