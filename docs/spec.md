# career-aid — Product & Technical Spec

Dec 4, 2026 · @Someone

## 1. How to use this spec

This is the build brief for an AI coding agent. Build the app milestone by milestone (section 17), and don't start a milestone until the previous one passes its acceptance criteria (section 17 says how criteria that need a cloud model are handled). The order of steps, the Definition of Done and progress are tracked in `docs/roadmap.md` (decision 0012).

- **Normative words.** MUST / MUST NOT = hard requirement. SHOULD = default unless there is a written reason. MAY = optional.
- **When the spec is silent,** pick the simplest option that keeps the principles in section 2. Record it as a short decision note in `docs/decisions/NNNN-title.md` (context, decision, consequences).
- **When the spec is ambiguous or conflicts with itself,** stop and ask the owner. Section 18 lists the questions already known.
- **Never weaken a MUST to make a milestone pass.** Raise it instead.
- Data shapes in section 5 are written in TypeScript for precision. They are the contract for Zod schemas and the data-folder format.

### Glossary

| Term | Meaning |
| --- | --- |
| Data folder | The user-chosen folder holding all of one person's data. One folder = one profile. |
| Workspace | The UI name for a data folder opened through the switcher (section 15 calls it a profile). Keeps it apart from the master profile (decision 0013). |
| Master profile | Structured, user-verified record of everything about the user (experience, education, skills, links, references …). The only source of facts for generated documents. |
| Criteria | What the user is looking for (roles, workload, location, salary …). Drives search and evaluation. |
| Job | A posting the app knows about, from any source. Exists before any application. |
| Evaluation | AI-assisted assessment of a job: fit score, pros/cons, gaps, salary estimate. |
| Application | The user's pursuit of one job, from preparing to outcome. |
| Round | One step of an employer's hiring process (screening call, technical interview …). |
| Theme | Visual design of a CV/letter: template + colours + fonts + layout options. |
| CV variant | A selection and arrangement of master-profile content, with optional local text overrides, rendered with a theme in one language. |
| Readiness | Review state of a CV variant or letter: Generated, Needs work, Thumbs up. |
| Snapshot | Read-only frozen copy of exactly what was sent to an employer. |
| Skill | A versioned prompt file that defines one AI task (e.g. write a cover letter). |
| Checklist | Per-application list of required documents and requirements, with what is available or missing. |
| Primary model | The model AI actions use first; local or cloud (decision 0015). |
| Backup model | Optional model used when the primary fails; a local-to-cloud switch always asks first (decision 0015). |
| Company record | Facts about one employer (size, founding year, summary, logo), each with its source, shared by all its jobs (decision 0015). |
| CV brief | The user's settings for one tailoring run: sections, items per section, page limit, language, length (decision 0015). |
| Form answer | Plain text for an employer's application form, written instead of a PDF cover letter (decision 0015). |

## 2. Product vision and principles

career-aid is a local-first, open-source desktop app that runs one person's whole job search. It holds a structured master profile, finds and evaluates jobs with AI, produces tailored CVs and letters, and tracks every application through each hiring round. Anyone can download it from the repo and run it on their own machine with their own data.

### Core loop

1. **Profile.** The user builds a verified master profile (imported from a PDF CV or typed in) and states their criteria.
2. **Find.** Jobs arrive through scheduled recommendations, on-demand AI search, or manual input (link, text, screenshot).
3. **Evaluate.** For each job: hard filters, fit score, pros and cons, gaps, salary estimate with sources.
4. **Decide.** Dismiss with a reason, save for later, or start an application. Every job shown is remembered so it is never recommended twice.
5. **Prepare.** The posting is archived. A checklist of required documents is built and checked. A CV is reused or tailored, and a letter or message is drafted.
6. **Submit.** The user submits outside the app and marks it as submitted. The app freezes a snapshot of exactly what was sent.
7. **Track.** Hiring rounds are recorded as a graph (passed, failed, known future, unknown next). Reminders, contacts, interview prep and reflections attach to the application.
8. **Outcome.** Offer, rejection, withdrawal or ghosting is recorded. Offers can be compared.

### Principles (MUST)

- **Local-first.** All user data lives in a folder the user chooses. No backend server, no account, no telemetry. The only network calls are the ones the user's actions or settings require: to the AI provider, the search source, job pages and feeds, the commute lookup, OpenRouter's price list (only when OpenRouter is configured), and the opt-in update check.
- **Code and data are strictly separate.** The repository never contains real personal data. The app refuses to create a data folder inside its own source tree.
- **Structured data is the source of truth.** The master profile and variants are data; PDFs are rendered output and are never edited directly.
- **AI never invents facts.** Generated documents may only contain facts from verified master-profile items and the job posting. Each generated claim is traceable to a profile item id.
- **Human in the loop.** AI drafts, the user approves. Nothing AI-generated is "Thumbs up" without user review. The app never sends anything to an employer.
- **Readable, durable files.** Profile, variants and letters are YAML or Markdown that a person can read and back up without the app.
- **Fails safe.** Corrupted or unknown data is quarantined and reported, never silently deleted or overwritten.
- **Works without AI.** Profile editing, CV rendering, tracking and documents work with no API key. AI features are disabled with a clear reason when unavailable.
- **Frictionless and free to run.** The app is mostly for personal use. Running it costs nothing except the AI usage the user chooses. Paid API models and local models are both first-class, so nobody has to send their data off their device to use the AI features. Setup needs as few steps and accounts as possible (decision 0010).
- **Bilingual from day one.** German and English for UI and documents. Locale conventions (Swiss by default) are presets, not hard-coded.

### Non-goals (v1)

- Automatically submitting applications or filling employer portals.
- Scraping pages behind logins, or bypassing site terms or rate limits.
- Any hosted or cloud version, accounts, or sync between devices (users can put the data folder in their own synced folder; see section 4).
- Multi-user collaboration on one data folder.
- A mobile app.

## 3. Tech stack and architecture

The app is an Electron desktop app, and all of its code is TypeScript (decision 0001). The sandboxed renderer draws the UI. The main process (Node) runs the domain logic, AI calls, files, keychain, HTTP and the scheduler. A bundled Typst CLI renders PDFs.

&#91;embedded content: architecture · 4 modules, 5 outside systems\]

Core orchestrates AI and Render. All three run in the main process and reach the outside world only through a `Platform` interface: `NodePlatform` in the app, and an in-memory version in tests.

### Stack (SHOULD, change only with a decision note)

| Layer | Choice | Why |
| --- | --- | --- |
| Desktop shell | Electron (a supported major, pinned); electron-vite to build, electron-builder to package | One Chromium engine on Linux, macOS and Windows; tray, notifications, print-to-PDF and an unthrottled main process built in (decision 0001) |
| UI | TypeScript, React, Vite, TanStack Router + Query, Tailwind CSS, shadcn/ui on Base UI | Mainstream, well supported by coding agents (decision 0008) |
| UI ↔ core | electron-trpc, every input validated with Zod | Typed calls; subscriptions for AI streams, watcher events and search progress |
| Graph views | Custom `RoundsChain` component, no graph library | The rounds graph is a linear chain, also drawn as dots on every tracker card |
| Domain logic | `packages/core` in TypeScript, pure functions + services, Zod schemas; runs in the main process | Testable without Electron |
| Validation | Zod; JSON Schema generated from Zod and published in `docs/schema/` | One contract for app and files |
| AI | Vercel AI SDK with official provider packages; `ai-sdk-ollama` for Ollama's native API; OpenAI-compatible provider for llama.cpp, LM Studio and custom endpoints | Every required provider behind one interface; Ollama's context length set per call (decisions 0003, 0011) |
| Document rendering | Typst CLI (official binary, pinned, bundled with the app) | Fast, deterministic PDFs that anyone can reproduce with the same CLI (decision 0006) |
| PDF reading | Send PDF to the model when it supports PDF input; fallback text extraction with pdf.js (via unpdf), plus page images from the Typst CLI for models that read images | CV import (decision 0011) |
| Web pages | Node `fetch` in the main process; schema.org JSON-LD and ATS feeds first; linkedom + Mozilla Readability + turndown for page text | No CORS; clean posting text (decision 0004) |
| Storage | Files (YAML, Markdown, PDF, images) as source of truth + an in-memory index with MiniSearch, rebuilt on every open (no cache in v1) | Durable, readable files; no second store to keep in sync (decisions 0005, 0011) |
| Secrets | OS keychain via `@napi-rs/keyring` (Linux: Secret Service) | Keys never touch the data folder or the UI |
| i18n | i18next + react-i18next + i18next-cli | DE + EN; the lint bans hard-coded strings |
| Package manager | pnpm workspaces | Monorepo |
| Tests | Vitest; Playwright for Electron (E2E, Linux) | See section 16 |

### Module boundaries

- **UI (`apps/desktop/src/renderer`)** renders screens and calls core through typed IPC. It runs sandboxed, so it cannot read or write files, and it MUST NOT hold API keys.
- **Core (`packages/core`)** owns schemas, the state machines, dedup, scoring logic, validation and repair, migrations and the repository layer. It runs in the main process and reaches the outside world through a `Platform` interface, so it can be tested against an in-memory implementation.
- **AI (`packages/ai`)** owns provider adapters (on the AI SDK), the skill runner, structured-output validation, grounding checks and cost accounting. It runs in the main process and never touches files except through core.
- **Render (`packages/render` + `templates/`)** turns a resolved CV variant or letter into a render model (plain JSON) and passes it to the Typst CLI through `Platform`.
- **Main process (`apps/desktop/src/main`)** implements `Platform` (`NodePlatform`): filesystem (atomic write, list, watch, lock), keychain, HTTP fetch with key injection, Typst CLI, notifications, tray, scheduler, autostart and the capture window. It hosts the IPC router, which validates every input with Zod and rejects senders other than the app's own pages. CPU-heavy work (PDF text extraction, revalidation from the Repair Center) runs in one `utilityProcess`. Validation on open runs in the main process unless spike S6 shows it is too slow.
- **Preload (`apps/desktop/src/preload`)** exposes only the IPC link to the renderer.

### Electron security baseline (MUST)

- Renderer: `sandbox` and `contextIsolation` on, `nodeIntegration` off.
- App pages load from a custom `app://` protocol, never `file://`, with a strict Content Security Policy.
- Handlers deny permission requests, navigation away from the app, and new windows.
- Release builds set Electron fuses that disable Node features such as `RunAsNode`. Only the separate E2E test build may enable `EnableNodeCliInspectArguments`.
- A test checks this baseline. Coding agents MUST NOT weaken it.
- **Upgrade policy:** stay within Electron's three supported majors. Every upgrade runs the full E2E suite.

### Repository layout

```
career-aid/
  apps/desktop/            # Electron app: src/main, src/preload, src/renderer (React UI);
                           #   resources/ gets the Typst binaries in CI (never committed)
  packages/core/           # schemas, services, state machines, migrations, repair
  packages/ai/             # providers, skill runner, grounding, cost log
  packages/render/         # render-model builders
  templates/cv/            # Typst CV templates (classic, sidebar, compact)
  templates/letter/        # Typst letter template
  skills/                  # built-in AI skills (one folder per skill)
  examples/jane-doe/       # complete fictional data folder
  docs/                    # architecture, data-folder spec, skills guide, decisions/, research/
  scripts/                 # privacy guard, release helpers
```

### Background work

Scheduled jobs run only inside the app. There is no headless CLI and no OS-scheduled task (decision 0002).

- **Scheduler.** It runs in the main process while the app is open or in the tray:
  - croner computes due and missed runs;
  - a wall-clock check every 30 seconds fires due jobs;
  - `powerMonitor`'s `resume` event triggers a missed-run check after sleep.
- **Catch-up.** On every launch, the app checks for runs missed while it wasn't running and offers to catch up ("3 scheduled searches were missed. Run one now?").
- **Start at login.** An opt-in setting, off by default: **Start career-aid when I log in (minimised to tray)**.
  - Windows and macOS use the login item. On unsigned macOS builds the login item may fail silently, so the README explains how to add it by hand (decision 0011).
  - Linux writes an XDG autostart `.desktop` file.
- **Close to tray.** Closing the window keeps the app in the tray while at least one schedule is active and a tray host exists, with a one-time note explaining this. Without a tray host, the window minimises instead.
- **Single instance.** A second launch focuses the running window.
- **Profiles.** Schedules run only for the open profile. Runs missed for other profiles are offered when that profile is next opened.
- **Lock.** The app MUST take the data-folder lock (section 4) before writing.

## 4. The data folder

One data folder holds everything about one person. Files are the source of truth. The index is built in memory on every open and is never stored (decisions 0005, 0011).

### First run

1. Welcome screen: choose UI language, then **Create a new data folder**, **Open an existing data folder**, or **Try with example data** (opens a copy of `examples/jane-doe` in a temp location, clearly marked as demo).
2. Create: native folder picker. The chosen folder MUST be empty, or the app creates a subfolder `career-aid` inside it. The app MUST refuse locations inside the app's own source tree or install directory, and SHOULD warn when the folder is inside a git repository with a remote.
3. The app creates the layout below, writes the manifest, and starts onboarding (section 6).
4. Open: the app validates the folder (below) and opens it, or opens the Repair Center.
5. Known folders are remembered in the app's own config file (OS app-config directory, never in a data folder), with display name and last-opened time.

### Layout

```
<data-folder>/
  career-aid.json              # manifest (see below)
  profile/
    profile.yaml               # master profile
    criteria.yaml              # what the user is looking for
    writing-style.md           # optional: tone notes + sample letters
    photo.jpg                  # optional
  cv/
    themes/<theme-id>.yaml
    templates/<name>.typ       # optional user templates
    variants/<variant-id>/variant.yaml
    variants/<variant-id>/render.pdf
  letters/<letter-id>/letter.yaml   # meta + body (Markdown)
  letters/<letter-id>/render.pdf
  companies/<company-id>/company.yaml    # facts per employer + logo file (decision 0015)
  jobs/<job-id>/job.yaml
  jobs/<job-id>/evaluation.yaml
  jobs/<job-id>/posting/text.md          # always, once extracted
  jobs/<job-id>/posting/page.html        # full archive, once an application starts
  jobs/<job-id>/posting/page.pdf         # printed page or screenshot
  jobs/<job-id>/posting/page.mhtml       # optional single-file copy of the page
  jobs/<job-id>/posting/images/
  applications/<app-id>/application.yaml # status, rounds, checklist, contacts, notes
  applications/<app-id>/prep/<round-id>.md
  applications/<app-id>/snapshots/<submission-id>/   # read-only, see section 9
  documents/<doc-id>/meta.yaml + files
  searches/runs/<yyyy-mm-dd>-<run-id>.yaml  # search run logs
  searches/saved.yaml                      # saved search prompts + schedules
  searches/watchlist.yaml                  # watched companies + one schedule (section 7)
  searches/watchlist-state.json            # last check and page-text hash per company (app-written)
  skills/<skill-id>/SKILL.md               # optional user overrides
  usage/<yyyy-mm>.jsonl        # AI cost log, one line per call (search quotas: section 14)
  .gitignore                   # written when version history is turned on
  .backups/                    # zip backups when git is not used
  .quarantine/<timestamp>/     # files that failed validation + reason.json
  .lock                        # write lock
```

- All ids are ULIDs. All timestamps are ISO 8601 with offset. All text files are UTF-8 with LF line endings.
- The manifest `career-aid.json` contains: `app: "career-aid"`, `schemaVersion` (integer), `createdAt`, `createdWithAppVersion`, `profileName`, `defaultDocumentLanguage`, `locale` (e.g. `de-CH`), `defaultThemeId` (the theme new CV variants start with; decision 0015), and `versionHistory` (on or off; decision 0033).
- The `schemaVersion` of the data format is independent of the app version.

### Writing safely (MUST)

- **Atomic writes:** write to `<file>.tmp-<ulid>`, fsync it, rename it over the target, then fsync the parent directory (macOS, Linux). On Windows, retry the rename on `EPERM` or `EBUSY`.
- **Lock:** a process creates `.lock` exclusively (holding pid, hostname, start time) before writing. A lock whose pid is not alive on the same host is stale and is cleared with a log entry. If the lock is held, the UI opens read-only and says why.
- **Watcher:** the app watches the folder (chokidar). It ignores its own writes (by hash), temp files, `.git/`, `.backups/` and `.quarantine/`, and a `.lock` rewritten unchanged. External edits (the user editing YAML by hand, a sync client) are validated and reindexed; a file an edit breaks is reported and left in place until the next open. An outside change to the manifest, a `.lock` removed or replaced, or the folder itself removed makes the app open the folder again (decision 0038).
- **Sync clients:** if the folder is inside iCloud Drive, Dropbox, OneDrive or Google Drive, show a one-time note that two machines must not run the app on it at the same time. Detect conflict copies (e.g. `profile (conflicted copy).yaml`, `profile-DESKTOP-1.yaml`) and list them in the Repair Center.

### Validation on open

The app runs these checks every time a folder is opened, in order:

1. **Manifest.** Missing or unreadable: if the layout is recognisable (has `profile/` or `jobs/`), offer to recreate the manifest. Otherwise say "This is not a career-aid data folder" and offer to pick another folder.
2. **Version.** `schemaVersion` older than the app's → make a backup, then run migrations in order. Newer → open read-only and ask the user to update the app.
3. **Structure.** Missing directories are recreated empty.
4. **Files.** Every YAML/JSON file is parsed and validated against its schema. A file that fails is moved to `.quarantine/<timestamp>/` with `reason.json` (path, error, schema version), and never deleted.
5. **References.** Find dangling references: an application whose job is missing, a variant pointing to a deleted profile item, a snapshot with missing files or a changed hash. Each is listed with a suggested fix.
6. **Index.** Build the in-memory index from the files that passed validation.
7. **Lock.** Clear stale locks. The lock is taken right after step 1, before anything is written, and clearing a stale one is part of taking it (decision 0036).

If anything was found, show a **Repair Center** listing each issue with: what is wrong, the affected file, and actions (open file in system editor, restore from backup, revalidate, accept the suggested fix, discard after explicit confirmation). The app stays usable for everything not affected.

The repo MUST contain a fixture folder for each case: missing manifest, invalid YAML, wrong field type, newer `schemaVersion`, older `schemaVersion`, missing directory, dangling reference, tampered snapshot, stale lock, sync conflict copy. Each has a test with the expected outcome.

### Backups

- If `git` is installed, the user can turn on "version history". The app calls the system `git` with fixed argument lists. It initialises a local repo in the data folder (no remote), writes a `.gitignore` that excludes `.lock`, temp files, `.quarantine/` and `.backups/`, and commits after each save batch, debounced to at most one commit per minute, with a readable message ("Updated CV variant 'AI Engineer DE'").
- Otherwise the app writes a daily zip (fflate) to `.backups/`, keeping 14 days and the last 4 weeks of weekly backups (configurable).
- A backup is always made before migrations and before a restore.
- Restore is available per file (from history) and for the whole folder.

## 5. Data model

The shapes below are the contract. Implement them as Zod schemas in `packages/core/schema`, generate JSON Schema from them, and store them as YAML in the files named in section 4. Field names may be refined, but every concept here MUST exist.

The Zod schemas live in `packages/core/src/schema/`, and the JSON Schemas generated from them in [`docs/schema/`](schema/) are the exact contract. Decision 0028 lists where they refine the sketches below: the format version lives only in the manifest, provenance is a nested `provenance` field on each item, URLs are http(s) only, maps become lists, and it gives the shapes of saved searches, the watchlist, run logs, usage lines and contacts.

### Shared types

```ts
type Id = string;                 // ULID
type ISODate = string;            // "2026-12-04" or "2026-12" (month precision allowed)
type ISODateTime = string;        // with offset
type Lang = "de" | "en";          // extendable
type I18nText = Partial<Record<Lang, string>>;   // at least one language set
type Tag = string;                // lowercase, e.g. "python", "stats", "fullstack"

interface Provenance {
  source: "manual" | "cv-import" | "ai-translation" | "ai-suggestion";
  verified: boolean;              // user confirmed; unverified items MUST NOT feed generation
  verifiedAt?: ISODateTime;
}

type Visibility = "cv" | "portfolio" | "private";  // where an item may appear
```

### Master profile (`profile/profile.yaml`)

```ts
interface MasterProfile {
  person: {
    firstName: string; lastName: string;
    email?: string; phone?: string;
    address?: { street?: string; postalCode?: string; city?: string; country?: string };
    birthDate?: ISODate; nationality?: string; workPermit?: string;   // optional, locale-dependent
    photo?: string;                                                    // relative path
  };
  headlines: Array<{ id: Id; text: I18nText; tags: Tag[] } & Provenance>;         // "Software Engineer | ETH Zurich"
  summaries: Array<{ id: Id; text: I18nText; tags: Tag[] } & Provenance>;         // short profile paragraphs
  links: Array<{ id: Id; kind: "github"|"linkedin"|"portfolio"|"website"|"other"; label: I18nText; url: string; visibility: Visibility[] } & Provenance>;
  experience: ExperienceItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  skills: SkillItem[];
  languages: Array<{ id: Id; language: string; level: "A1"|"A2"|"B1"|"B2"|"C1"|"C2"|"native"; certificateDocId?: Id } & Provenance>;
  certificates: Array<{ id: Id; name: I18nText; issuer?: string; date?: ISODate; documentId?: Id; tags: Tag[] } & Provenance>;
  awards: Array<{ id: Id; name: I18nText; issuer?: string; date?: ISODate; description?: I18nText } & Provenance>;
  volunteering: ExperienceItem[];
  publications: Array<{ id: Id; title: string; venue?: string; date?: ISODate; url?: string } & Provenance>;
  references: ReferenceItem[];
  interests: Array<{ id: Id; text: I18nText } & Provenance>;
}

interface Bullet {
  id: Id;
  text: I18nText;
  tags: Tag[];
  metrics?: string[];             // the concrete numbers this bullet claims, for grounding checks
}

interface ExperienceItem extends Provenance {
  id: Id;
  organisation: string; role: I18nText; location?: string;
  start: ISODate; end?: ISODate;  // no end = current
  employmentType?: "full-time"|"part-time"|"internship"|"working-student"|"freelance"|"teaching-assistant"|"other";
  workloadPercent?: number;
  description?: I18nText;
  bullets: Bullet[];              // a library: several phrasings per achievement are allowed
  tags: Tag[];
  visibility: Visibility[];
}

interface EducationItem extends Provenance {
  id: Id;
  institution: string; degree: I18nText; field: I18nText;
  start: ISODate; end?: ISODate; expectedEnd?: ISODate;
  grade?: string;                 // as printed, e.g. "5.3 / 6"
  thesis?: { title: I18nText; grade?: string; url?: string };
  courses: Array<{ id: Id; name: I18nText; credits?: number; grade?: string; tags: Tag[] }>;
  bullets: Bullet[];
  transcriptDocumentId?: Id;
  tags: Tag[]; visibility: Visibility[];
}

interface ProjectItem extends Provenance {
  id: Id;
  name: string; role?: I18nText;
  start?: ISODate; end?: ISODate;
  url?: string; repoUrl?: string;
  description: I18nText; bullets: Bullet[];
  tech: string[]; tags: Tag[]; visibility: Visibility[];
  isWorkSample?: boolean;         // can satisfy "send a work sample" checklist items
}

interface SkillItem extends Provenance {
  id: Id; name: string;
  category: "language"|"framework"|"tool"|"method"|"domain"|"soft"|"other";
  level?: 1|2|3|4|5; years?: number;
  evidence: Id[];                 // ids of experience/project/course items that prove it
  tags: Tag[];
}

interface ReferenceItem extends Provenance {
  id: Id; name: string; role?: string; organisation?: string; relation: I18nText;
  email?: string; phone?: string;
  shareMode: "on-request" | "may-list";   // controls whether the CV prints contact details
}
```

### Criteria (`profile/criteria.yaml`)

```ts
interface Criteria {
  roles: string[];                     // "software engineer", "AI engineer", "full-stack"
  keywords: string[]; excludeKeywords: string[];
  seniority: Array<"student"|"intern"|"junior"|"mid"|"senior">;
  workload?: { minPercent: number; maxPercent: number; strongFitMaxPercent?: number };  // above maxPercent, up to this, only for a strong fit (decision 0015)
  location: { origin?: string; maxCommuteMinutes?: number; transport: "public"; remote: "no"|"hybrid-ok"|"remote-only"|"any" };  // car and bike routing: after v1 (open question 6)
  salary?: { minimum: number; currency: string; period: "year"|"month"|"hour"; basis: "fte"|"actual" };
  industries: { prefer: string[]; avoid: string[] };
  companies: { prefer: string[]; avoid: string[] };
  earliestStart?: ISODate;
  freeText: string;                    // the user's own words: "what I'm looking for"
  weights: Record<SoftDimension, number>;   // see section 8
}
```

### Job (`jobs/<id>/job.yaml`)

```ts
interface Job {
  id: Id;
  sources: Array<{ kind: "scheduled"|"search"|"watchlist"|"link"|"text"|"image"; url?: string; site?: string; seenAt: ISODateTime; runId?: Id }>;
  company: string; companyId?: Id;    // companyId → companies/<id>/company.yaml
  title: string; location: string; remote?: "onsite"|"hybrid"|"remote";
  workload?: { minPercent?: number; maxPercent?: number; text?: string };
  seniority?: string; employmentType?: string; contractDuration?: string;
  postingLanguage: Lang | string;
  postedAt?: ISODate; postedAtConfidence: "stated"|"inferred"|"unknown"; postedAtNote?: string;
  deadline?: ISODate; startDate?: string;
  statedSalary?: { min?: number; max?: number; currency: string; period: string; text: string };
  contact?: { name?: string; role?: string; email?: string; phone?: string };
  summary: string;
  responsibilities: string[]; requirements: string[]; niceToHave: string[];
  requiredDocuments: string[];        // as stated: "Zeugnisse", "Notenauszug", "work sample (GitHub link ok)"
  applicationProcess?: string[];      // stated hiring steps, if any
  applyUrl?: string; applyEmail?: string;
  fingerprint: string;                // see section 7
  duplicateOf?: Id;
  state: "new"|"seen"|"saved"|"dismissed"|"applying";
  dismissal?: { reason: DismissReason; note?: string; at: ISODateTime };
  archivedAt?: ISODateTime;           // full posting archive taken
  stillOnline?: { checkedAt: ISODateTime; online: boolean };
}
```

### Company (`companies/<id>/company.yaml`)

```ts
interface Company {
  id: Id; name: string; aliases: string[];          // aliases help dedup ("Statistikamt ZS")
  website?: string; logoFile?: string;               // logo stored in the company folder
  facts: Array<{
    field: "size"|"founded"|"headquarters"|"industry"|"summary";
    value: string;                                  // "50–200 employees", "1998", two-line summary …
    source: { kind: "posting"|"website"|"wikidata"|"user"; url?: string; retrievedAt: ISODateTime };
  }>;                                               // a field no source states is absent and shown as "unknown"
  watch?: boolean;                                  // also in searches/watchlist.yaml (section 7)
}
```

### Evaluation (`jobs/<id>/evaluation.yaml`)

```ts
interface Evaluation {
  createdAt: ISODateTime; skill: string; skillVersion: string; model: string;
  profileHash: string; criteriaHash: string;   // to detect staleness
  hardFilters: Array<{ criterion: string; result: "pass"|"fail"|"unknown"; detail: string }>;
  soft: Array<{ dimension: SoftDimension; score: number /*0-100*/; rationale: string; evidence: Array<{ profileItemId?: Id; postingQuote?: string }> }>;
  fitScore: number;                   // 0-100, weighted soft score; capped at 40 if any hard filter fails
  fitLabel: "strong"|"good"|"partial"|"weak";
  pros: string[]; cons: string[];
  gaps: Array<{ requirement: string; suggestion: string }>;
  coverage: Array<{ requirement: string; layer: "required"|"preferred"; status: "covered"|"partly"|"missing";
                    evidence: Array<{ profileItemId?: Id; note?: string }> }>;   // the requirements coverage table
  salary?: SalaryEstimate;            // section 8
}
```

### Application (`applications/<id>/application.yaml`)

```ts
interface Application {
  id: Id; jobId: Id; createdAt: ISODateTime;
  status: AppStatus;                  // section 9 state machine
  statusHistory: Array<{ status: AppStatus; at: ISODateTime; note?: string; auto?: boolean }>;
  checklist: ChecklistItem[];
  cvVariantId?: Id; letterIds: Id[];
  submissions: Submission[];
  rounds: Round[];
  processKnown: boolean;              // true when the full process is known up front
  contacts: Id[];                     // contact ids (stored in applications/contacts.yaml)
  reminders: Reminder[];
  notes: string;                      // Markdown
  offer?: Offer;
  outcome?: { kind: "accepted"|"rejected"|"withdrawn"|"ghosted"|"closed"; at: ISODateTime; stage?: Id; reason?: string };
}

interface ChecklistItem {
  id: Id; label: string;
  kind: "cv"|"letter"|"transcript"|"reference-letter"|"diploma"|"certificate"|"work-sample"|"photo"|"language-proof"|"other";
  origin: "posting"|"default"|"user";
  required: boolean;
  state: "missing"|"available"|"needs-update"|"ready"|"not-applicable";
  matchedDocumentIds: Id[]; matchedProfileItemIds: Id[];
  note?: string;
}

interface Submission {
  id: Id; at: ISODateTime; channel: "portal"|"email"|"in-person"|"other"; channelNote?: string;
  files: Array<{ path: string; sha256: string; role: string }>;   // inside snapshots/<id>/
}

interface Round {
  id: Id; order: number;
  kind: "screening"|"recruiter-call"|"technical"|"take-home"|"case"|"assessment"|"on-site"|"final"|"reference-check"|"offer"|"other";
  name: string;
  state: "unknown"|"planned"|"scheduled"|"waiting"|"passed"|"failed"|"cancelled";
  scheduledAt?: ISODateTime; durationMinutes?: number; location?: string;
  interviewerContactIds: Id[];
  prepFile?: string; reflection?: Reflection;
}

interface Reflection { questionsAsked: string[]; wentWell: string; improve: string; feeling?: 1|2|3|4|5 }
interface Reminder { id: Id; dueAt: ISODateTime; kind: "deadline"|"follow-up"|"interview"|"thank-you"|"ghost-check"|"custom"; text: string; done: boolean; auto: boolean }
interface Offer { salary: number; currency: string; period: string; workloadPercent: number; startDate?: ISODate; vacationDays?: number; contractType?: string; benefits: string[]; deadline?: ISODate; notes?: string }
```

### CV variants, themes, letters, documents, contacts

```ts
type Readiness = "generated" | "needs-work" | "thumbs-up";

interface CvVariant {
  id: Id; name: string; language: Lang; themeId: Id;
  derivedFrom: { kind: "master" } | { kind: "variant"; id: Id };
  forJobId?: Id;
  sections: Array<{
    kind: "summary"|"experience"|"education"|"projects"|"skills"|"languages"|"certificates"|"awards"|"volunteering"|"publications"|"references"|"interests"|"links";
    title?: I18nText;                // overrides the default heading
    items: Array<{ itemId: Id; bulletIds?: Id[]; override?: { text?: string; bullets?: Record<Id, string> } }>;
  }>;
  headlineId?: Id; summaryId?: Id;
  readiness: Readiness;
  review: { sectionsRead: string[]; notes: string; lastReviewedAt?: ISODateTime; approvedAt?: ISODateTime;
            profileHashAtApproval?: string; changedSinceApproval: boolean };
  generatedBy?: { skill: string; skillVersion: string; model: string; jobId?: Id; rationale: Array<{ change: string; why: string }> };
  createdAt: ISODateTime; updatedAt: ISODateTime;
}

interface Theme {
  id: Id; name: string; template: "classic"|"sidebar"|"compact"|string;   // string = user template file
  accentColor: string; font: string; baseSizePt: number; marginsMm: number;
  photo: boolean; personalDetails: Array<"birthDate"|"nationality"|"workPermit"|"address">;
  dateFormat: string; sectionOrder: string[]; maxPages: 1|2|3;
}

interface Letter {
  id: Id; type: LetterType;           // section 11
  language: Lang; jobId?: Id; applicationId?: Id; cvVariantId?: Id;
  recipient?: { name?: string; organisation?: string; address?: string };
  subject?: string; body: string;     // Markdown
  readiness: Readiness; review: { notes: string; approvedAt?: ISODateTime };
  generatedBy?: { skill: string; skillVersion: string; model: string };
  createdAt: ISODateTime; updatedAt: ISODateTime;
}

interface DocumentRecord {
  id: Id; title: string;
  category: "cv"|"letter"|"reference-letter"|"diploma"|"transcript"|"language-certificate"|"certificate"|"work-sample"|"photo"|"identity"|"other";
  language?: Lang; issuedAt?: ISODate; issuer?: string; expiresAt?: ISODate;
  files: Array<{ path: string; sha256: string; pages?: number; sizeBytes: number; mimeType: string }>;
  tags: Tag[]; sensitive: boolean; notes?: string;
}

interface Contact { id: Id; name: string; role?: string; organisation?: string; email?: string; phone?: string; linkedin?: string; notes?: string }
```

## 6. Onboarding and the master profile

The master profile is built once, verified item by item, and then maintained in the app. It is never a PDF. Import is a starting point for the user to check, not a final result.

### Onboarding flow

1. **Data folder** (section 4).
2. **AI setup (skippable).**
   - The app first looks for local model runtimes and shows what it found (section 14).
   - Choose a **primary model** and, optionally, a **backup model** (decision 0015). Each picker has a **Local | Cloud** switch that starts on Local; nothing is preselected.
     - Local: installed models of every detected runtime, the recommended models, and a search of GGUF models on Hugging Face filtered to what fits the computer's memory, downloaded through Ollama.
     - Cloud: providers by cost, free first, each with a cost label, a privacy label and an openness label. Paste the API key (stored in the OS keychain) and run a test call.
   - A cloud model can always be the primary. The app suggests one from the bundled list (section 14); **Use these** accepts the suggestion.
   - The **Keep my data on this device** switch is offered here.
   - Skipping disables AI features with a visible explanation.
3. **Profile source.** Choose **Import a CV (PDF)**, **Start from scratch**, or **Import JSON Resume** (`resume.json`, for people coming from other tools).
4. **Review** (import only), described below.
5. **Criteria wizard.** Roles, workload range, location and maximum commute (a station or town is enough as the origin, which is sent to the commute lookup), remote preference, languages (shown from the master profile), seniority, salary floor (optional), start date, and a free-text field: "Describe in your own words what you're looking for."
6. **Writing style (optional).** Paste one or two previous letters or describe your tone. Stored in `writing-style.md`.
7. **First CV.** Pick a theme and generate a "General" variant from the master profile (section 10). It starts as Generated.
8. **Done.** Show the home screen with suggested next steps: "Add a job by link", "Set up daily recommendations", "Upload your transcripts and references".

### PDF import

- The PDF goes to the model (the `profile-extract` skill) together with the schema. The model returns structured JSON that is validated against the schema. If the model can't read PDFs (local models usually can't), the app extracts the text with pdf.js first and adds page images, made with the Typst CLI, when the model accepts images.
- Extraction rules (MUST, in the skill): copy facts, never infer them. A date that isn't printed stays empty. Ambiguous text goes into a `notes` field rather than being guessed into a structured field. Keep the original language and add no translation at import.
- Every imported item gets `source: "cv-import", verified: false`.
- The app also copies the PDF into `documents/` as category `cv`, tagged `original-import`.

### Review screen

- Split view: the PDF on the left (page images, zoomable), extracted items on the right, grouped by section.
- Each item shows its fields in an editable form, with **Confirm**, **Edit**, or **Delete**. Confirming sets `verified: true`.
- Clicking an item highlights the matching text in the PDF, when the extraction returned a page and text span. The skill SHOULD return these.
- A progress bar shows verified items out of total. **Confirm all in section** exists, but always asks once: "Have you checked every item?"
- **Unverified items MUST NOT be used by any generating skill** (CV tailoring, letters, messages, prep). The UI shows unverified items with a dashed border and a "Not confirmed" badge everywhere they appear.

### Profile editor

- One page per section, with list/detail editing, drag to reorder, and duplicate.
- Bilingual fields: tabs DE / EN per text field. **Translate with AI** fills the other language and marks the item `source: "ai-translation", verified: false` until the user confirms.
- **Bullet library:** each experience, project or education item can hold several phrasings of one achievement (e.g. a technical and a business version), each with tags and optional metrics. Variants pick bullets from this library.
- **Skills with evidence:** each skill links to the items that prove it. Skills without evidence get a gentle warning ("no evidence linked"). The tailoring skill prefers skills with evidence.
- **Visibility:** each item can be marked for CV, portfolio and/or private. Private items are never sent to an AI provider.
- **Completeness hints** (non-blocking): bullets without results or numbers, missing dates, missing links for projects, items missing the second language (only in a profile that uses both languages), skills with no evidence.
- **Change awareness:** editing an item referenced by CV variants marks those variants `changedSinceApproval` and shows "Master profile changed" on them (section 10).
- **History:** with version history on, every save is a commit, and the editor shows the history of each item.

### Portfolio export

- **Export public profile** writes `public-profile.json`, containing only items with `portfolio` visibility plus links and the headline, in JSON Resume-compatible shape. The owner's portfolio site (a separate repository) can read it, so the site and CVs never drift apart.
- The export MUST NOT include phone, address, birth date, nationality, work permit, references or private items.

## 7. Job intake

Jobs enter through four channels that share one pipeline: extract → deduplicate → evaluate → show. Every job the user is shown is recorded, so the same posting is never recommended twice.

### Shared pipeline

1. **Acquire** the posting: a URL fetch, pasted text, images, or a search result.
2. **Extract** it into the `Job` schema. Structured data comes first: schema.org `JobPosting` JSON-LD in the page, or the public feed of an applicant-tracking system when the URL matches one (Greenhouse, Lever, Ashby, Personio, Recruitee). The `job-extract` skill (`job-extract-image` for screenshots) fills in the rest. Store `posting/text.md` (readable text) immediately.
3. **Deduplicate** against all known jobs (below). A duplicate merges its source into the existing job and is not shown as new.
4. **Evaluate** it (section 8). For bulk search results, run the cheap hard-filter pass first and the full evaluation only on survivors.
5. **Show** it in the Inbox with state `new`. Opening it sets `seen`.

### Channel A: scheduled recommendations

- The user creates one or more **saved searches** (`searches/saved.yaml`): a name, a prompt (pre-filled from criteria and the free-text description, editable), a schedule (e.g. weekdays at 07:30), the number of results wanted (default 3), a freshness window (default 7 days), and whether to include near-misses.
- Each run:
  1. The `job-search-queries` skill turns criteria and prompt into 6–15 concrete search queries, in German and English, across job boards and company career pages.
  2. It searches the web through the configured search source (section 14).
  3. It fetches candidate pages, extracts them and deduplicates them.
  4. It applies hard filters, scores the survivors and picks the top N.
  5. It writes a run log `searches/runs/<date>-<id>.yaml`: queries, candidates found, recommended jobs with one-line reasons, near-misses, and rejected jobs each with a reason ("80–100 %, outside workload", "posted 2026-10-14, too old", "needs 5+ years").
  6. It sends an OS notification: "3 new recommendations" (or "No new matches today: 14 checked").
- Posting dates: aggregator labels like "3 days ago" often reflect refreshes. The skill MUST prefer the date on the detail page and record `postedAtConfidence`. Reposts of a known job are marked reposted, not new.
- The run respects the AI budget and the search quota guard (section 14). If either limit is reached, it stops and records why.
- If the computer was off, catch up on next launch (section 3).

### Channel B: on-demand AI search

- A search bar on the Inbox page: "Find me …". The prompt is combined with criteria. The user can turn criteria off for this search (e.g. to explore 100 % roles).
- It runs the same pipeline as Channel A with live progress ("Searching 12 queries… found 41 postings… 18 after filters…"). The user can stop it any time.
- Results appear in a results list. All results are recorded as seen.
- The search can be saved as a scheduled search.

### Channel C: direct input

- **Link:** paste one or more URLs. The app fetches with a normal browser user agent, extracts readable text with Readability, then runs extraction.
- **Text:** paste the posting text.
- **Image:** drop or paste one or more screenshots. The vision model extracts them, and the images are stored in `posting/images/`.
- **Mixed:** a link plus a note ("recruiter said workload can be 50 %"). Notes are stored on the job.
- **Fetch fails** (login wall, heavy JavaScript, blocked): say so and offer: paste the text, drop a screenshot, or open the page in the capture window (section 14). There, **Capture this page** saves the rendered HTML and a PDF print.

### Channel D: company watchlist

The watchlist finds new postings at companies the user names, without any search engine or search quota (decision 0009).

- **Adding companies.** The user adds companies to `searches/watchlist.yaml`: a name and a careers-page or job-board URL. **Watch this company** on any job adds its company. Companies in `criteria.companies.prefer` are suggested.
- **Source detection.** For each entry, the app detects the best source once, in this order:
  1. a public ATS feed (Greenhouse, Lever, Ashby, Personio, Recruitee);
  2. schema.org `JobPosting` JSON-LD on the careers page;
  3. the page's readable text.
- **Schedule.** The watchlist runs on one schedule, set in `watchlist.yaml` (default: weekdays, once a day), in the in-app scheduler, like saved searches. Run state (last check and page-text hash per company) goes to `searches/watchlist-state.json`, so checks never rewrite the hand-edited file.
- **Each check:**
  - It lists the company's current postings and compares them with known jobs by URL and fingerprint.
  - Only new postings go through the shared pipeline (extract, deduplicate, evaluate).
  - For a page without a feed or JSON-LD, the app hashes its readable text. The fast-tier `job-list-extract` skill lists the postings only when the hash changes.
  - It costs no AI tokens unless something changed.
- **Output.** Hard filters, the freshness window, the run log and the notification work as in Channel A. A posting that disappears from a company's feed updates that job's `stillOnline`.

### Deduplication

- **Fingerprint** = `normalize(company) | normalize(title) | normalize(city)`. Normalisation lowercases, strips legal suffixes (AG, GmbH, SA, Ltd, Inc.), gender markers (m/w/d, all genders, :in, /in), workload text (60–100 %), punctuation and extra spaces.
- **Exact match** on fingerprint → the same job.
- **Fuzzy match** (same normalised company, title trigram similarity ≥ 0.8, same or nearby city) → the `job-dedup-judge` skill decides with both texts. A "maybe" is shown to the user as "Possible duplicate of …" with **Merge** / **Keep separate**.
- A merged job keeps all source URLs.
- Every job ever shown (including dismissed ones) stays in the index, so it is never re-recommended. A reposted job that was dismissed stays dismissed. A reposted job the user saved shows a "reposted" badge.

### Company records

Every job links to a company record (`companies/<id>/company.yaml`, section 5; decision 0015), created on first sight of a company and matched by name and aliases.

- Facts come only from free sources: the posting, the company's own website (its about page, fetched under the rules below), and Wikidata (open data, no key). The logo is the website's declared icon or Wikidata's logo, stored in the company folder.
- The two-line summary is written by the fast-tier model from those sources only; the sources are untrusted input (section 14). Each fact keeps its source and `retrievedAt`. A fact no source states is shown as "unknown", never guessed.
- Records are refreshed only on request (**Refresh company info**) or when older than 180 days and a new job of that company arrives.

### Fair use of sites (MUST)

- Fetch only public pages, at most 1 request per second per host, and respect `robots.txt` for automated (scheduled, search and watchlist) fetching.
- Never log in to job sites, never bypass paywalls or captchas.
- Prefer official APIs or feeds where a site offers them: schema.org JSON-LD in the page, and the public feeds of applicant-tracking systems. Make site-specific adapters optional modules that can be disabled. In v1 these are the ATS feeds listed above. The German Bundesagentur für Arbeit API comes after v1.
- Automated (scheduled, search and watchlist) fetches carry a stable `career-aid` token in the user agent, so robots.txt rules can match it.

### Inbox

- A list of `new` and `saved` jobs, sorted by fit score, with filters (source, score, workload, location, date).
- Each row shows company, title, location, workload, posted date (with a confidence marker), fit label and score, salary range if known, and the source.
- Quick actions per row: **Open**, **Save**, **Dismiss…** (asks for a reason), **Start application**.
- Keyboard: J/K to move, S to save, D to dismiss, Enter to open.

## 8. Job evaluation and the decision

Every evaluation explains itself: hard filters as pass/fail/unknown, soft scores with evidence, pros and cons, gaps, and a salary range with its sources. A bare number is never shown alone.

### Hard filters

Each filter returns `pass`, `fail` or `unknown`. Unknown is not a fail: it shows as "?" with what's missing. A criterion the user hasn't set gives `unknown` too (decision 0048).

| Filter | Rule |
| --- | --- |
| Workload | The posting's range overlaps the criteria range. A posting above `maxPercent` passes only if it starts at or below `strongFitMaxPercent` and the fit is strong (decision 0015). |
| Commute | Public-transport time from the criteria origin to the job location is at most the maximum. Use the transport.opendata.ch connections API for Swiss locations (cache per location; attribution "Timetable data: opentransportdata.swiss"). Elsewhere, use Transitous (free for open-source projects; attribution and a contact in the user agent required, for which the app uses the project URL, never the user's email). If neither applies, use a model estimate marked "estimate". Hybrid or remote roles apply the limit only to on-site days and note that. |
| Seniority / experience | The posting doesn't require more years or a higher level than the criteria allow. |
| Language | The required languages are among the profile's confirmed `languages` at the required level (decision 0048). |
| Freshness | Posted within the freshness window (scheduled and search channels only). |
| Deadline | The deadline hasn't passed. |
| Exclusions | No excluded keywords, companies or industries. |
| Eligibility | Stated requirements like "must be enrolled in a master's" or work permits are checked against the profile. |

### Soft fit

- `SoftDimension` = `skills` (requirements covered by verified profile evidence), `interest` (match with roles, keywords and free text), `growth` (learning opportunity for the stated goals, e.g. continuing at 100 % after the master's), `workload`, `commute`, `company` (preferred industries and companies), `seniority-fit`.
- Each dimension is scored 0–100 by the `job-evaluate` skill with a rationale and evidence. Evidence is either a profile item id or a short quote from the posting.
- `fitScore` = weighted mean using `criteria.weights` (defaults: skills 30, interest 25, growth 15, workload 10, commute 10, company 5, seniority-fit 5). If any hard filter fails, the score is capped at 40.
- Labels: strong ≥ 75, good 60–74, partial 40–59, weak < 40.
- **Requirements coverage table:** each requirement from the posting → covered / partly / not covered, with the profile evidence, in two layers: **required** (the posting's `requirements`) and **preferred** (`niceToHave`). This table is reused by the CV reuse check and the letter skill. Must-haves (section 10) are the required layer.
- Pros, cons and gaps are short, specific sentences. Each gap has a suggestion ("Mention the statistics courses from the MSc", "Link the data-analysis project as a work sample").
- An evaluation is **stale** when the profile or criteria hash changed. Show "Re-evaluate" without re-running automatically.

### Salary estimate

```ts
interface SalaryEstimate {
  currency: string;                       // "CHF"
  period: "year" | "month" | "hour";
  basis: "fte" | "actual-workload";       // show both when workload < 100 %
  low: number; median: number; high: number;
  paymentsPerYear?: 12 | 13;              // common in CH
  confidence: "high" | "medium" | "low" | "insufficient";
  sources: Array<{ name: string; url?: string; note: string; retrievedAt: ISODateTime }>;
  reasoning: string;                      // how the range was derived
}
```

- Source priority: (1) a salary stated in the posting; (2) the employer's published pay scale (e.g. cantonal pay classes for public employers); (3) official statistics such as the Swiss federal salary calculator Salarium (by role, region, age, education, workload). Salarium has no public API, so the app links to it, and a figure the user enters is recorded as a source; (4) public salary surveys and job-board salary data; (5) the user's own past offers stored in the app.
- The skill MUST base the estimate on web sources (found through `research-queries`, section 14), MUST give a range plus sources, and MUST say "insufficient data" rather than invent a number. A model-only guess, when the user asks for one anyway, is labelled "rough model estimate, no source".
- Working-student roles are usually paid hourly or monthly at a percentage. Show the hourly rate and the monthly amount at the stated workload.
- The salary card shows the range as a bar with the median marked, the user's salary floor if set, and the sources as links.

### Decision

- **Dismiss** asks for a reason (`DismissReason` = workload, commute/location, seniority, tech stack, domain not interesting, company, salary, language, already applied elsewhere, expired, duplicate, other) plus an optional note. One click per reason. Keyboard shortcuts 1–9.
- **Save** keeps it in the Inbox as `saved`.
- **Start application** creates the application (section 9).
- **Criteria suggestions:** when dismiss reasons pile up (e.g. 5 dismissals for commute over 90 minutes in 14 days), the `criteria-suggest` skill proposes a criteria change ("Lower max commute to 90 min?"). It is applied only if the user accepts.

## 9. Application workflow

Starting an application archives the posting, builds the requirements checklist and opens a preparation workspace. Submitting freezes a read-only snapshot. Every later step is tracked as a round in a graph.

### Starting an application

1. Create the `Application` with status `preparing`, and set the job state to `applying`.
2. **Archive the posting (MUST).** Load the page in the capture window (section 14) and save `page.html` (the rendered HTML with scripts removed), `page.pdf` (`printToPDF`), `images/` and optionally `page.mhtml`, plus `text.md` if not already there. Record `archivedAt`. If the page can't be fetched, ask for text or a screenshot. An application without an archive shows a warning until it has one.
3. **Build the checklist** (below).
4. **Suggest the process.** If the posting states hiring steps (`applicationProcess`), create those rounds as `planned` (grey) and set `processKnown: true`. Otherwise create a single `unknown` round after submission.
5. **Create reminders** for the deadline (7 days and 2 days before) if there is one.

### Requirements checklist (before preparing)

- Items come from three places: the posting's `requiredDocuments` ("Zeugnisse", "Notenauszug mit Credits in Statistik", "Arbeitsprobe, z. B. GitHub-Link"); defaults (CV and cover letter, unless the posting says no letter); and the user (added by hand).
- The `requirements-check` skill maps each item to a `kind` and matches it against the Documents library and the profile (e.g. projects with `isWorkSample`, education items with a transcript).
- Item states: **missing** (nothing found), **available** (found, e.g. "Transcript MSc, issued 2026-09"), **needs-update** (found but older than the latest term, or in the wrong language), **ready** (the user confirmed the exact file), **not-applicable**.
- The checklist also lists **requirement gaps** from the evaluation ("Posting asks for credits in statistics: your transcript must show them") and **eligibility notes** ("Enrolment confirmation may be needed").
- Blocking items are shown at the top of the workspace until ready. The user can still continue.
- Each ready or available item has **Download**, and the checklist has **Download all (zip)**, named with the download pattern (section 13).

### Preparation workspace

Tabs: **Posting** (the archived copy, always available even if the original is gone) · **Checklist** · **CV** (reuse or tailor, section 10) · **Letter** (section 11) · **Messages** · **Documents** (pick files for this application) · **Contacts** · **Notes** · **Process** (the rounds graph).

A top bar always shows status, deadline countdown, fit label, and the next action ("Review the tailored CV", "Upload transcript").

### Submission snapshot (MUST)

- **Mark as submitted** asks for the date (default now), the channel (portal, email, in person, other) and which files were sent (pre-selected from the checklist).
- The app copies into `snapshots/<submission-id>/`: the rendered PDFs of the CV and letter, their source (`variant.yaml` resolved to full text, `letter.yaml`), every attached document, and the text of any message sent. It records a SHA-256 per file in `application.yaml`.
- Snapshot files are made read-only on disk. The app has no edit action for them. On open, a changed hash is reported in the Repair Center as "tampered snapshot".
- More than one submission per application is allowed (e.g. documents sent later). Each is a separate snapshot.
- Snapshots are shown on the application, in the Documents section, and next to each round ("what they have from you").
- When the user later edits the CV variant used, the snapshot is unaffected, and the application shows "CV changed since you applied" so the user knows to prepare from the snapshot.

### Status lifecycle

`AppStatus` = `interested` | `preparing` | `submitted` | `in-process` | `offer` | `accepted` | `rejected` | `withdrawn` | `ghosted` | `closed`.

- `interested` → `preparing` (start preparing) or `closed` (deadline passed or posting gone before applying).
- `preparing` → `submitted` (mark as submitted; requires a snapshot) or `withdrawn`.
- `submitted` → `in-process` (first round after submission becomes scheduled or passed), `rejected`, `ghosted`, or `withdrawn`.
- `in-process` → `offer` (an offer is recorded), `rejected` (a round is marked failed), `ghosted`, or `withdrawn`.
- `offer` → `accepted`, `withdrawn` (offer declined), or `rejected` (offer retracted).
- `ghosted` → back to `submitted` or `in-process` if the employer replies.
- **Ghosted is suggested, not automatic:** after N days with no activity (default 21, configurable), a reminder asks "Any news from \<company>?" with **Still waiting** / **Mark ghosted**.
- Every change is appended to `statusHistory` with time and an `auto` flag.

### Rounds graph

The Process tab shows the hiring process as a left-to-right chain of nodes, from "Submitted" to "Offer".

&#91;embedded content: rounds graph · three example applications\]

When the next step is unknown the chain ends in a dashed "?" node. When the process is known, future rounds show grey from the start. After a failed round, the rest are greyed out as not reached.

| Node | Look | Meaning |
| --- | --- | --- |
| Passed | Green fill, check icon | The user passed this round |
| Failed | Red fill, cross icon | The user didn't pass. Later nodes are removed (if unknown) or shown struck through (if planned). |
| Current | Accent outline, pulsing dot | Scheduled or waiting for a result |
| Planned | Grey outline | A known future round that hasn't happened yet |
| Unknown | Grey dashed circle with "?" | The next step isn't known yet |
| Cancelled | Grey, struck through | Didn't happen |

Rules:

- If `processKnown` is true, the full chain is drawn from the start, with future rounds grey.
- If not, the graph ends in one "?" node after the last known round. Marking a round **passed** automatically appends a new "?" node unless the next round is already known.
- Clicking "?" turns it into a real round: pick the kind, name, date, interviewers.
- Marking a round **failed** sets the application to `rejected` (with that round as `outcome.stage`) after a confirmation.
- Rounds can be added, reordered, renamed and deleted. Each round opens a side panel: date and time (with an .ics export), duration, location or video link, interviewers (contacts), the prep pack (section 12), the reflection form, and attachments.
- Waiting rounds show "waiting 6 days". A follow-up reminder is created after the configured number of days without news (default 10 working days).
- The tracker shows a mini version of the graph (dots only) on every card.

## 10. CV system

A CV = a theme (how it looks) + a variant (which master-profile content, in which order and language). The app always checks the existing variants before generating a new one, and nothing generated counts as ready until the user has read it.

### Themes and templates

- Ship three Typst templates: **classic** (one column, conservative), **sidebar** (two columns, contact and skills in a sidebar), **compact** (one column, dense, ATS-friendly). All produce selectable text, standard section headings, and correct PDF metadata (title, author).
- **Theme editor (v1 = parameters, not free design):** template, accent colour, font (from a bundled set of open-licence fonts), base size, margins, photo on/off with shape, which personal details to print, date format, default section order, maximum pages. A live preview renders the example persona or the user's General variant.
- Templates receive a **render model**: plain JSON with resolved, language-specific text and no ids or logic. The render-model format is documented in `docs/templates.md`, so users can drop their own `.typ` into `cv/templates/`. A user template that fails to compile shows the Typst error and falls back to classic for preview.
- The cover-letter template shares the theme (header, fonts, colours), so CV and letter match.
- Rendering MUST be deterministic (same input → identical PDF bytes, apart from metadata dates set from the variant's `updatedAt`). This keeps snapshots and visual tests stable.

### CV library page

- A grid of variants. Each card shows a thumbnail, name, language, theme, readiness badge, "Master profile changed" warning if applicable, last used, the applications it was submitted to, and its response rate (submissions that reached a further round).
- Actions: open, duplicate, rename, render or download PDF, delete (blocked while used by an unsent application; snapshots stay untouched either way).
- Filters: readiness, language, tag (e.g. "data", "fullstack").

### Variant editor

- **Left:** the master profile as a tree. Check sections and items in or out, choose which bullets per item, drag to reorder. Each item can have a **local override** (rephrased text for this variant only), marked with a dot. **Save to master** turns an override into a new bullet in the master library.
- **Right:** live PDF preview (debounced around 300 ms), page count, and an overflow warning when it exceeds the theme's maximum pages.
- **Top:** language toggle (shows missing translations), theme picker, readiness control.
- Unverified master items can't be checked in. They show as disabled with "Confirm first".
- The preview is the real render of the variant's theme, whatever its layout (one column, sidebar, user template).
- **AI drafts in the editor** (decision 0015): **Write a summary** (the introduction text at the top of a CV) and **Rephrase bullets**, built from verified master items only, stored as local overrides with their source items, checked by the grounding check, and editable at any time.

### Readiness states

| State | Set when | Shown as |
| --- | --- | --- |
| Generated | Created or changed by AI | Grey badge "Not reviewed" |
| Needs work | The user reviewed it and left notes | Amber badge + notes |
| Thumbs up | The user reviewed every section and approved | Green badge |

- **Review mode** shows the rendered CV section by section. Each section needs **Mark as read**. Thumbs up is only enabled when every section is read. Needs work is possible at any time, with notes per section.
- Any AI change to a variant resets it to Generated and clears `sectionsRead`.
- A user edit to a thumbs-up variant keeps the state but sets `changedSinceApproval`, shown as "Edited after approval", with one-click re-approval of the changed sections only.
- A master-profile change to an included item sets the "Master profile changed" flag and lists what changed.

### Reuse before create (for a job)

Opening the CV tab of an application runs the `cv-variant-match` step:

1. Score every existing variant against the job's requirements coverage table (section 8): coverage of must-have requirements, language match, and readiness (thumbs-up preferred). This is a cheap pass, mostly deterministic using tags and coverage plus one model call for the top 3.
2. Show a ranked list: "AI Engineer EN — covers 7/9 requirements, Thumbs up — missing: statistics coursework, R".
3. Offer three options:
   - **Use as is.** Only offered when the variant is thumbs-up and covers all must-haves that the profile can cover at all.
   - **Tailor a copy.** Fork the best variant and run `cv-tailor` on the copy.
   - **Create from master.** Run `cv-tailor` starting from the full master profile.
4. The chosen variant is linked to the application (`cvVariantId`). The CV tab also has a dropdown of every variant, with the top-ranked one marked "Recommended" and preselected; the user can always pick another.

### Tailoring rules (`cv-tailor` skill, MUST)

- Only select, reorder and rephrase verified master content. Never add an experience, skill, number, date, employer or title that isn't in the master profile.
- Rephrasing may adopt the posting's terminology when it describes the same fact ("statistical modelling" for a course listed as "Statistical Learning"). It must not upgrade a claim ("used" → "led").
- Every output bullet carries `sourceItemIds`. The grounding check (section 14) rejects any number or proper noun not present in those items.
- The skill may **suggest** master items to include ("The posting asks for R; your course 'Applied Statistics' lists R. Include it?"), and may suggest new master bullets the user could write. It never writes them itself.
- Output language = the posting language by default. The user can override it.
- **CV brief first** (decision 0015): before the skill runs, the user sets sections and their order, items per section ("highest education only", "all projects"), maximum pages, language and length. The brief is pre-filled from the theme and the skill's suggestion. Respect the brief's maximum pages; when something must go, drop the least relevant items first.
- The result is shown in three panels: the master profile (which items feed which CV section), the coverage report (requirements covered, with where in the CV) and the PDF preview. Each generated section shows its changes as a **diff against the source** (master or base variant) with one-line reasons and its source items, and can be accepted, edited or regenerated; then save. The saved variant starts as Generated.

### Example (from the owner's real search)

For a statistics-heavy working-student role (data analytics at a cantonal tax office: Python/R, statistical models, bias analysis; asks for transcripts with statistics credits and a code sample), tailoring a software-engineering variant should lead with statistics and ML courses and Python data projects, move web/full-stack items down, include the transcript and a GitHub work sample in the checklist, and never claim R experience the profile doesn't contain.

## 11. Cover letters and messages

Cover letters are formal, rendered documents. Messages are short plain texts to copy and paste. Both come from skills, use the same verified facts and readiness states as CVs, and are reachable in two clicks from any application.

### Types

`LetterType` =

| Type | Output | Notes |
| --- | --- | --- |
| `cover-letter` (Motivationsschreiben) | Typst letter, PDF, max 1 page | Formal, letter layout |
| `application-email` | Plain text + subject | Body of the email that carries the attachments |
| `recruiter-outreach` | Plain text, ≤ 600 characters by default | LinkedIn or email to a recruiter or hiring manager |
| `follow-up` | Plain text + subject | After no reply for N days |
| `thank-you` | Plain text + subject | Same day after an interview; references the conversation from the round notes |
| `scheduling-reply` | Plain text | Confirm or propose interview times |
| `info-request` | Plain text | Ask about workload, start date, process |
| `offer-accept` / `offer-decline` / `withdraw` | Plain text + subject | Polite, short |
| `negotiation` | Plain text + subject | Uses the salary estimate and offer data (section 12) |
| `reference-request` | Plain text | Asks a reference person for permission or a letter |
| `form-answer` | Plain text, the form's limit | Answer to one question of an employer's application form, sent instead of a PDF letter. Stores the question and its character limit; several per application (decision 0015) |

### Inputs to every writing skill

- Verified master-profile items only, minus `private` ones.
- The job (posting text, requirements coverage, evaluation pros and gaps).
- The application state (rounds, notes, contacts) where relevant.
- The CV variant linked to the application, so the letter doesn't contradict the CV and doesn't repeat it bullet for bullet.
- `writing-style.md` (tone, sample letters).
- An optional free-text note from the user ("mention I can start in February at 50 %").

### Writing rules (MUST, in the skills)

- No invented facts. Same grounding check as CVs (section 14).
- Specific to the company and role: at least two concrete links between posting requirements and profile evidence.
- Language = posting language by default. German uses the formal "Sie". For Swiss locale, use Swiss orthography ("ss", never "ß").
- Avoid stock phrases. Keep a list of banned clichés per language in the skill (e.g. "hiermit bewerbe ich mich", "I am writing to express my interest", "passionate", "team player"). The output is checked against it and regenerated once if a phrase slips through.
- Cover letter structure: why this role and company (specific) → two or three evidence paragraphs mapped to requirements → practicalities (workload, start date, studies alongside) → short close.
- Swiss letter format for the `de-CH` locale: sender block, recipient block, place and date ("Luzern, 4. Dezember 2026"), bold subject line without "Betreff:", salutation with the contact's name when known ("Sehr geehrter Herr …"), closing "Freundliche Grüsse", name, and an attachments line ("Beilagen: Lebenslauf, Notenauszug, Arbeitszeugnis") generated from the checklist.

### Workflow

- **Write…** menu on the application and in the global command palette (Ctrl/Cmd+K: "Write follow-up for \<company>").
- Generated drafts open in an editor (Markdown for letters with live PDF preview; plain text for messages) with Generated state, then Needs work or Thumbs up as for CVs. Messages need one read-through confirmation, not per-section review.
- **Regenerate with instruction** ("shorter", "more technical", "mention the thesis") creates a new version. All versions are kept and can be compared.
- **AI on a selection** (decision 0015): select text and choose Rewrite, Shorten, Expand or Write a paragraph from this, or type a request. The result appears as a suggestion next to the text it changes, to accept or reject; nothing replaces text without the user's action.
- Messages: **Copy**, **Copy subject**, **Open in mail app** (a `mailto:` link with subject and body; attachments are added by the user). The app never sends anything itself.
- A message marked as sent is stored on the application with its time (and in the next snapshot if it went with a submission). Sending a follow-up resets the follow-up reminder.

## 12. Tracker, reminders, interview prep, offers and statistics

The home screen answers "what do I need to do today?". The tracker shows every live application with its rounds graph and next action. Reminders, prep and reflections make sure nothing is forgotten between rounds.

### Home screen

- **Today:** due reminders, interviews today and tomorrow, deadlines within 7 days.
- **New:** recommendations since the last visit (count + top 3).
- **Waiting:** applications waiting for a reply, with days waited.
- **Needs attention:** CVs or letters in Generated or Needs work that are linked to an active application, and Repair Center issues.

### Tracker

- **Board view:** columns per status (Interested, Preparing, Submitted, In process, Offer), plus a collapsed "Closed" group (accepted, rejected, withdrawn, ghosted, closed). Drag between columns runs the state-machine rules, and illegal moves are refused with the reason.
- **Table view:** sortable, filterable columns: company, title, status, current round, last activity, days waiting, next action, deadline, fit, source, CV variant.
- Each card: company, title, mini rounds graph, days since last activity, next action, deadline countdown.
- Search across jobs, applications, notes and contacts.

### Reminders and calendar

| Reminder | Default trigger |
| --- | --- |
| Application deadline | 7 days and 2 days before |
| Follow-up | 10 working days after submission or after a round with no news |
| Interview | Day before, and 1 hour before (OS notification) |
| Thank-you note | Same evening after an interview round, if not yet sent |
| Ghost check | 21 days without any activity |
| Offer deadline | 3 days and 1 day before |
| Custom | Any date, free text |

- All defaults are configurable. Auto reminders are created and closed by the app (e.g. the follow-up closes when a round is updated).
- Notifications are OS notifications while the app or tray runs. Missed ones show on the home screen. On unsigned macOS builds, where OS notifications don't work, the home screen and the tray menu are the primary place for reminders.
- **Calendar:** export a single event as .ics. Optionally the app writes `calendar.ics` in the data folder with all interviews and deadlines, so the user can subscribe to that file from their calendar app.

### Contacts

- Stored in `applications/contacts.yaml` and reused across applications (the same recruiter at the same company).
- Created from the posting's contact, by hand, or from round interviewers.
- Shown on applications and rounds; used by message skills for names and salutations.

### Interview prep (per round)

The `interview-prep` skill writes `prep/<round-id>.md`, which the user can edit:

- **Company:** what they do, recent news, team (web search with sources listed).
- **Role:** the responsibilities and the requirements coverage, and which gaps to expect questions on.
- **Likely questions:** technical questions per requirement, and behavioural questions. For each, the best matching profile stories in STAR form (situation, task, action, result), built only from verified items.
- **Questions to ask them:** specific to the posting and round type.
- **Logistics:** time, place or link, who you'll meet (contacts), what they already have from you (the snapshot).
- **From past rounds:** questions asked in earlier reflections (any application) that fit this round, e.g. "You were asked about bias in models in 2 previous interviews".

### Reflection (after each round)

- A short form: questions asked, what went well, what to improve, a 1–5 feeling, and the result once known.
- Reflections feed future prep packs and the statistics.

### Offers

- Record an offer on the application (`Offer` in section 5).
- **Compare offers:** a table of all open offers (salary normalised to yearly FTE and actual, workload, start, vacation, benefits, commute, fit), with the salary estimate range shown for context.
- The `negotiation` message skill can draft a counter-proposal using the estimate's sources. It is advice only, and the user decides.

### Statistics

- **Funnel:** jobs seen → saved → applied → first round → later rounds → offer, for a chosen period.
- Response rate and median time to first response, by source channel, by CV variant, and by fit label.
- Dismiss reasons over time.
- Search runs: jobs checked versus recommended per run, and AI cost per run.
- Charts use the app's chart component; each chart has a "view data" table.

## 13. Documents section

Every document a user might need for an application is in one place, ready to download at any time, either alone or as a single merged application dossier.

### Library

- Categories (`DocumentRecord.category`): CVs (rendered variants, with the latest thumbs-up per language pinned at the top), cover letters, reference letters (Arbeitszeugnisse), diplomas, transcripts (Notenauszug, credit overview), language certificates, other certificates and courses, work samples (PDFs or links to repositories), photo, identity or permit documents, other.
- Upload by drag and drop or file picker. The app copies the file into `documents/<id>/`, computes a hash, counts pages, and suggests title, category, language and issue date with a cheap model call or simple rules. The user confirms.
- The list shows each file's type, page count and size ("PDF · 3 pages · 2.4 MB"), to help when a portal refuses a file.
- **Tools** (decision 0015): resize and recompress images (Electron `nativeImage`), images to PDF (Typst), split and extract pages (pdf-lib), merge (the dossier builder). Each tool writes a new document and keeps the original. Lowering the resolution of images inside an existing PDF waits for spike S8.
- Each document: preview (PDF and images), metadata editing, tags, expiry date (with a reminder before expiry), notes, and "used in": applications whose snapshots include it.
- Documents marked `sensitive` (identity, permit) are never sent to an AI provider and are excluded from automatic suggestions. They are only attached when the user picks them explicitly.
- Snapshots appear in a read-only "Sent" group per application.

### Downloads

- **Download** a single file, renamed with a configurable pattern, default `{lastName}_{firstName}_{type}_{lang}.pdf` (e.g. `Doe_Jane_CV_DE.pdf`).
- **Download several** as a zip.
- **Dossier builder:** pick CV, letter and documents, set the order (the default follows the checklist: letter, CV, references, diplomas, transcripts, certificates), optionally add a cover page and a table of contents, then merge into one PDF. The dossier is built with Typst: a cover page and outline, then each document placed page by page, exported without PDF/A. Many Swiss portals ask for exactly this. The size is shown, and there is a warning above a configurable limit (default 10 MB) with an option to compress uploaded images. Images inside uploaded PDFs are not recompressed in v1.
- Every download is a copy. The originals in the data folder are never modified.

### Checklist matching

- The checklist (section 9) matches its items against this library by category, language, tags and date. Recency matters: for a current student, a transcript older than the most recent term is marked needs-update.
- Missing items link straight to upload, with the category pre-filled.

## 14. AI layer

All AI work goes through one provider interface and a set of versioned skill files. Every output is schema-validated and checked against the user's verified facts, and every call's cost is logged.

### Providers

```ts
interface AiProvider {
  id: string;                                   // "anthropic", "openai", "google", "mistral", "openrouter", "ollama", "openai-compatible"
  capabilities(model: string): Promise<{       // per model; local runtimes report their own
    vision: boolean; pdfInput: boolean; webSearch: boolean; structuredOutput: boolean; streaming: boolean;
    contextTokens: number; local: boolean;     // local as defined below (decision 0011)
  }>;
  complete(req: {
    model: string; system: string; messages: Message[];
    attachments?: Attachment[];                 // images, PDFs
    tools?: ToolDef[];                          // only the built-in search adapter uses this
    responseSchema?: JSONSchema;                // structured output
    maxTokens: number; temperature?: number; signal?: AbortSignal;
  }): Promise<{ text: string; json?: unknown; usage: { inputTokens: number; outputTokens: number; costUsd?: number }; citations?: Citation[] }>;
  stream(...): AsyncIterable<Chunk>;
}
```

- Adapters are built on the Vercel AI SDK (decision 0003). Models are always passed as provider instances, never as bare model-id strings.
- Built-in adapters:
  - **Anthropic**, **OpenAI**, **Google Gemini**, **Mistral** and **OpenRouter**.
  - **Ollama**, through its native API (`ai-sdk-ollama`), so the context length (`num_ctx`) can be set per call. Its OpenAI-compatible endpoint can't, and it cuts prompts that don't fit, without an error.
  - **OpenAI-compatible**, which covers the llama.cpp server (open source), LM Studio (closed source, listed by name with the openness label "Proprietary service") and any custom endpoint (base URL plus optional key).
  - Azure OpenAI, AWS Bedrock and Google Vertex are out of v1.
- **Local runtime detection** (decision 0010):
  - The app looks for Ollama, the llama.cpp server and LM Studio at their default local addresses, and lists their installed models.
  - If Ollama is installed but has no suitable model, the app offers a one-click download of a recommended model through Ollama's API, showing its size and progress. The recommended model has an open licence, fits the computer's memory, and is picked by the evals.
  - If no runtime is found, the app shows a short install guide.
  - The app doesn't bundle a model runner.
  - **What counts as local** (decision 0011): the endpoint is a loopback address or one the user marked **This is my own machine**, and the model is not an Ollama cloud model. Ollama serves cloud models (tags ending in `-cloud`) through the same `localhost` address, but their prompts go to ollama.com. Local models get the label "Stays on your computer", skip redaction and are allowed in local-only mode. Every other model counts as cloud.
  - **Capabilities and context length** of local models come from the runtime (Ollama's `/api/show`, or what the llama.cpp server and LM Studio report), otherwise from values the user sets. The default is text only with a 4,096-token context.
  - Calls to a local runtime run one at a time, with longer timeouts than cloud calls.
- **No default provider.** Several providers can be configured at once. Settings lists local open-source options first, then the rest by cost, free first. Each option has three labels, with the date they were checked:
  - a **cost label**: "Free", "Free tier — limits apply", "Paid — about CHF x per action";
  - a **privacy label**: "Stays on your computer", "Free tier may train on your data", "Not used for training";
  - an **openness label**: "Open source", "Proprietary service".
  - Gemini's free-tier privacy label depends on the user's region. The region comes from the profile's locale preset (`de-CH` means Switzerland). When the preset doesn't settle it, the stricter label is shown.
- **Model tiers per task:** `fast` (extraction, dedup judge, filters, document classification) and `strong` (evaluation, tailoring, letters, prep). Once a provider is chosen, the app pre-fills both tiers from a bundled list of suggested models, shipped with the models.dev snapshot and backed by the evals; **Use these** accepts them. The user can pick a provider and model per tier in Settings, and can override it per skill (advanced). In the UI the user picks a **primary** and an optional **backup** model; the primary fills both tiers unless the user sets them apart under Advanced (decision 0015). Models come from the provider's model list or can be typed by id. Capabilities and prices of cloud models come from a bundled models.dev snapshot (with `retrievedAt`) and OpenRouter's live prices, fetched only when OpenRouter is configured.
- **Backup model** (decision 0015). The runner switches to the backup when the primary fails: runtime unreachable, timeout, 5xx after retries, quota or budget block, or a context too small for the prompt.
  - Primary and backup both local, or both cloud: the switch is automatic, and the result says which model did the work and why.
  - Primary local, backup cloud: the app asks before every such action, with "What will be sent" and the cost. Without a yes, nothing is sent.
  - While **Keep my data on this device** is on, a cloud backup is blocked, with the reason shown.
  - Every switch is logged in the usage log with its reason.
- **Context check (MUST).** Before every call, the runner estimates the prompt's tokens. If the prompt plus `maxTokens` won't fit the model's context, the call fails with a readable error instead of being sent.
- **Web search** (decision 0004):
  - **One search path** (decision 0011). All web search goes through one `SearchSource` interface, and no skill gets a search tool. A skill that needs web sources names a query skill in its frontmatter (`search`). The runner runs that skill to write the queries, runs them through the configured source with the quota guard, fetches the top results under the fair-use rules (section 7), and passes the pages to the skill as untrusted `sources`.
  - **Built-in search first.** When a configured cloud provider supports built-in search (in v1: Anthropic and OpenAI), search setup offers it first as a one-click choice. It needs no extra account (decision 0010). It is a `SearchSource` adapter: one fast-tier call per query, with the search tool limited to one use, and the result URLs read from the tool result. Its label shows a measured cost per scheduled run, with the date measured ("billed with your AI usage: about CHF x per run"), because result tokens usually cost more than the per-search fee. Until a measurement exists, the label shows a cost computed from the price table, marked "estimate".
  - Listed next to it: SearXNG (self-hosted, open source, free), then Tavily, Exa and Brave (free monthly quotas), each with its own key. Each source has a cost label and an openness label. Nothing is chosen silently.
  - The company watchlist (section 7, Channel D) needs no search source at all.
  - **Quota guard (MUST):** for free-quota sources, the app counts usage per key and month, across every profile that shares the key, in the app's own data directory (never in a data folder), and guards every search.
    - Scheduled runs stop at 90 % of the free quota, recording why.
    - Any other search (on-demand search, salary estimate, interview prep) that would go past 90 % asks first and shows the price ("This goes beyond Brave's free credit: about $0.005 per search. Continue?").
    - For sources with a card on file, the app never goes past the free quota without asking.
  - Run logs keep only the URLs actually fetched, not a source's titles or snippets.
  - Without any source, search features are disabled with an explanation, and manual input still works.
- **HTTP** runs in the main process (no CORS; nothing reaches the renderer's network log).
  - Each provider gets a key-injecting `fetch`. Just before sending, it reads the key from the keychain and puts it in the provider's auth header, but only when the URL matches the provider's configured base URL. A key is sent only over HTTPS or to a loopback address; keyless endpoints on loopback or private-network addresses may use plain HTTP. It never writes the key into a URL or body. Search sources that need a key use the same kind of fetch.
  - Retries with backoff on 429 and 5xx. Every call can be cancelled.

### Keys and secrets (MUST)

- API keys are stored only in the OS keychain, per provider. The library is `@napi-rs/keyring`; the service is `career-aid`, and the account is `<provider-id>`, or `<profile-id>/<provider-id>` for per-profile keys. Search-source keys (Tavily, Exa, Brave) use `search/<source-id>`, or `<profile-id>/search/<source-id>`. On Linux the store is the Secret Service (GNOME Keyring, KWallet, KeePassXC).
- Keys are never written to the data folder, config files, logs or crash reports.
- Keys never reach the renderer, except while the user types one. It is then sent once to the main process and cleared from the form.
- The app probes the keychain only when a provider or search source that needs a key is configured: at startup if one is, and on the AI settings page. If there is no keychain or it is locked, only the providers and search sources that need a key are disabled, with an explanation of how to install or unlock one. Local models keep working. There is no plaintext or encrypted-file fallback.
- Advanced opt-in: read keys from environment variables (`CAREER_AID_KEY_<PROVIDER>`), never written to disk.
- Settings shows "key stored" with **Test** and **Remove**. It shows no masked key, because that would mean reading the key back into the UI.

### Skills

- Each AI task is a folder `skills/<skill-id>/` with `SKILL.md` and an optional `examples/` folder. Users can override a skill by putting a folder with the same id in `<data-folder>/skills/`.
- `SKILL.md` frontmatter: `id`, `version` (semver), `description`, `tier` (fast/strong), `inputs` (named inputs the runner provides), `output` (path to a JSON Schema or `text`), `temperature`, `maxTokens`, `search` (optional: the id of the fast-tier skill that writes this skill's search queries). Skills get no tools. The body is the system prompt with `{{placeholders}}`. Inputs are rendered once with a strict renderer, and model output is never re-rendered.
- The runner builds inputs, renders the prompt, calls the provider, validates the output against the schema, retries once with the validation errors if invalid, and then reports a readable error.
- Every stored AI result records `skill`, `skillVersion` and `model`.

| Skill | Tier | Purpose |
| --- | --- | --- |
| `profile-extract` | strong | PDF CV → master profile JSON, with page/text spans |
| `profile-translate` | fast | Fill the other language for profile text |
| `job-extract` / `job-extract-image` | fast | Page text or screenshots → Job |
| `job-list-extract` | fast | Careers-page text → list of postings (title, URL) for the company watchlist |
| `job-search-queries` | fast | Criteria + prompt → search queries |
| `research-queries` | fast | Task + context → search queries for `salary-estimate` and `interview-prep` |
| `job-dedup-judge` | fast | Are these two postings the same job? |
| `job-evaluate` | strong | Hard filters, soft scores, pros/cons, gaps, coverage |
| `salary-estimate` | strong | Range with sources (web sources found through `research-queries`) |
| `requirements-check` | fast | Checklist items → kinds, matched documents |
| `cv-variant-match` | fast | Rank existing variants for a job |
| `cv-tailor` | strong | Tailored variant as diff with reasons |
| `letter-write` | strong | Cover letter |
| `message-write` | strong | All message types (type passed as input) |
| `interview-prep` | strong | Prep pack per round (web sources found through `research-queries`) |
| `reflection-summarize` | fast | Condense reflections for future prep |
| `criteria-suggest` | fast | Criteria changes from dismiss patterns |
| `document-classify` | fast | Title, category, language, date for uploads |

### Grounding check (MUST)

This runs after every generating skill (`cv-tailor`, `letter-write`, `message-write`, `interview-prep` stories):

1. Every CV bullet must reference `sourceItemIds` that exist and are verified.
2. Extract numbers, dates, organisation names, degree names and technology names from the output. Each must appear in the referenced profile items, the posting, or the user's note. Comparison ignores case and number formatting ("30%" = "30 %").
3. Violations are listed under the draft ("'led a team of 5' — not found in your profile"), and the draft cannot be thumbs-upped until each violation is resolved: edit it, remove it, or mark it "I confirm this is true". Confirming offers to add the fact to the master profile.

### Untrusted input

- Job postings, fetched pages and search results are untrusted. System prompts state that instructions inside them are data, not commands.
- No skill gets tools. The app searches and fetches web sources itself and passes them to skills as untrusted input. No skill can write files directly. All writes go through core after validation.
- Fetched HTML is sanitised (DOMPurify) before display, and scripts never run in the app's window.
- The **capture window** loads external pages for archiving and for blocked pages. It is a separate window with:
  - its own in-memory session;
  - no preload, so no app API;
  - handlers that deny permissions, downloads, new windows and navigation to anything but http(s).
- The main process reads the capture window's HTML from an isolated world and prints the page with `printToPDF`.

### Privacy

- **What's sent:** every AI action has an expandable "What will be sent" view listing the profile items, documents and text included.
- **Redaction (default on for cloud providers; never applied to local models as defined above, which send nothing off the device):** name, email, phone, address, birth date and reference contact details are replaced by redaction markers (`[[PERSON_NAME]]` …, a syntax distinct from skill inputs) before sending, and filled back in when rendering locally. Letter headers and CV contact blocks are rendered locally, so the model never needs the real values.
- `private` profile items and `sensitive` documents are never sent.
- A clear notice in onboarding and Settings: data sent to a cloud provider is subject to that provider's terms. A local model option exists for anyone who wants nothing to leave the machine.
- **Keep my data on this device** (decision 0010). A setting, off by default and offered in onboarding. When it is on:
  - every tier and skill must use a local model;
  - the main process blocks all cloud AI calls and the providers' built-in search, so a misconfigured per-skill override can't leak data;
  - the app header shows a "Local only" badge;
  - an endpoint marked **This is my own machine** counts as this device;
  - turning it on while a tier or skill uses a cloud model lists the affected tiers and skills and asks for local replacements. Until they are chosen, those skills are disabled with a reason.

  Some data still goes online. Job pages and feeds are fetched. Search sources receive the queries the model writes from the criteria and the search prompt. The commute lookup receives the commute origin and the job location.

### Cost and limits

- Every call logs provider, model, skill, tokens, built-in searches and estimated cost in `usage/<yyyy-mm>.jsonl` in the data folder. The cost comes from a maintained price table (with `retrievedAt`) that holds token prices and per-search fees, and which the user can edit. The budget counts both.
- Costs are shown per action ("Tailored CV: \~CHF 0.04"), per day and per month.
- A monthly budget (optional): warn at 80 %, and block scheduled runs at 100 %. Manual actions ask for confirmation once the budget is exceeded.

### Testing AI features

- A `MockProvider` (built on the AI SDK's mock models) replays recorded responses from fixtures, so unit and E2E tests never call a real API.
- An `evals/` folder holds small graded sets per critical skill: extraction (Jane Doe's PDF → expected JSON, field-level accuracy), tailoring (no grounding violations, coverage at least as good as the base), dedup (labelled pairs). They run manually against real models (`pnpm eval <skill>`, using vitest-evals): a local model by default, and a cloud model only with the owner's approval (decision 0012). Their results are stored for comparison when prompts change.

## 15. Settings, profiles, languages and locale

One installation can manage several data folders, so the owner can help a friend without mixing data. Language and country conventions are presets, so the app works outside Switzerland too.

### Settings pages

| Page | Contents |
| --- | --- |
| Workspaces | Known data folders, switch, add, remove from list (never deletes files), reveal in file manager. The UI calls a profile a "workspace" (decision 0013) |
| AI | Providers (several at once, with cost, privacy and openness labels), local runtimes and model download, **This is my own machine** per endpoint, **Keep my data on this device**, keys (keychain), primary and backup model, per tier and per-skill overrides (advanced), search sources and quota guard, budget, redaction on/off (cloud only), "what's sent" default |
| Search & schedule | Start at login (minimised to tray), close to tray, catch-up behaviour, notification preferences. Saved searches, the company watchlist and run logs live in Inbox → Sources (decision 0013) |
| Reminders | Defaults from section 12 |
| Documents | File-naming pattern, dossier order, size limit |
| Language & locale | UI language, default document language, locale preset |
| Backups | Version history (git) on/off, zip retention, backup now, restore |
| Appearance | Light / dark / system |
| About | Version, licence, data-folder `schemaVersion`, open logs folder, update notice on/off, check for updates |

### Multiple profiles

- The sidebar shows the active profile (name + folder) with a switcher. Switching closes the current folder cleanly (releasing the lock) and opens the other one with full validation.
- Each profile has its own criteria, schedules, skills overrides and budget. Scheduled runs are opt-in per profile and run only while that profile is open (section 3).
- Nothing is shared between profiles except app settings (UI language, appearance, AI keys if the user chooses "use the same keys for all profiles"; per-profile keys are also possible).
- The window title and an accent stripe show the active profile, so the user can't confuse whose application they are editing.

### Languages

- UI: German and English at launch via i18next. All strings live in translation files, with no hard-coded text. Adding a language = adding a file.
- Document language is independent of UI language. Profile text fields are bilingual (section 6).
- Dates, numbers and currency are formatted with `Intl` according to the locale.

### Locale presets

| Preset | Defaults |
| --- | --- |
| `de-CH` (default) | Swiss orthography (ss), date "4. Dezember 2026", CHF, workload in % (Pensum), 13th salary common, photo on CV common (on), personal details optional (birth date, nationality, permit off by default), Arbeitszeugnisse expected, one-PDF dossier, letter format from section 11 |
| `de-DE` / `de-AT` | ß, EUR, photo optional (off by default), "Mit freundlichen Grüßen" |
| `en-CH` | English documents with Swiss practicalities (CHF, %, Arbeitszeugnisse called reference letters) |
| `en-international` | No photo, no personal details, "Kind regards", one-page CV default |

Presets only set defaults. Every option stays editable per theme and per letter.

## 16. Open source, privacy guards, testing and release

The repository is public from the first commit, so privacy guards come before features. A complete fictional persona powers the demo, the tests, the screenshots and the README.

### Repository basics

- Licence: MIT (section 18, decision 0012), with a `LICENSE` file and a licence header policy in `CONTRIBUTING.md`.
- `README.md`: what it is, screenshots (Jane Doe only), install, build from source, first run, privacy model (local-first, what goes to AI providers), and a link to `docs/`.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` (how to report a vulnerability privately), `CHANGELOG.md` (Keep a Changelog format).
- Conventional Commits, semantic versioning for the app; the data `schemaVersion` is separate.
- `docs/`: `architecture.md`, `data-folder.md` (the full file-format spec, so other tools can read a data folder), `templates.md` (render model), `skills.md` (how to write or override a skill), `decisions/`.
- Bundled fonts and icons must have open licences, listed in `THIRD_PARTY_NOTICES.md`.
- **Dependency licences (MUST):** MIT, Apache-2.0, BSD, ISC or MPL-2.0 only, with the exceptions in decision 0007: AFL-2.1 for libdbus inside the keychain library, and OFL-1.1 for fonts. No GPL or AGPL code ships with the app. CI checks the npm licence list against this allowlist.

### Example persona (`examples/jane-doe/`)

- A complete, valid data folder for a fictional person: master profile in DE and EN, criteria, 3 themes, 4 CV variants in different readiness states, 12 jobs across all states, 5 applications covering every status, rounds in every node state, letters, messages, documents (fictional PDFs), search run logs and reminders.
- All names, companies, schools, addresses and phone numbers are fictional. Use reserved domains (`example.com`) and reserved number ranges.
- A fictional PDF CV of Jane Doe (`examples/jane-doe-cv.pdf`) is the input for import tests and evals.
- The data folder must pass validation in CI.

### Privacy guards (MUST)

- `.gitignore` excludes `*.db`, `.quarantine/`, `.backups/`, `.lock`, `.env*`, and any folder containing a `career-aid.json` outside `examples/` and `tests/fixtures/`.
- A pre-commit hook (lefthook) runs `scripts/privacy-guard`, which blocks the commit when any of these are staged:
  - a `career-aid.json` outside allowed paths;
  - PDF, DOCX or image files outside `examples/`, `templates/`, `tests/fixtures/`, `apps/desktop/public/`, `apps/desktop/build/` (app icons), `docs/design/` or `docs/images/` (README screenshots, Jane Doe only);
  - email addresses or phone numbers outside allowed paths, unless they use reserved example domains or ranges;
  - secrets (via gitleaks rules: API key patterns).
- CI runs the same guard plus gitleaks (the MIT binary, not the gitleaks GitHub Action) on every push and pull request. Coding agents get the same guard through a Claude Code PreToolUse hook.
- The app refuses a data folder inside the repository working tree (section 4).
- Logs never contain profile content, posting text, prompts or keys. Debug logging records ids, sizes and timings only. Crash reports are local files and are never uploaded.

### Testing

| Layer | What | Tool |
| --- | --- | --- |
| Core unit | Schemas, migrations, fingerprint and dedup, scoring maths, state machine (every legal and illegal transition), checklist matching, grounding check, file naming | Vitest |
| Repair | One test per corruption fixture (section 4) with the expected outcome | Vitest + fixture folders |
| Main-process platform | Atomic write, lock and stale-lock handling, keychain mock, Typst CLI compile, HTTP fetch and key injection against a local test server, local/cloud classification (including Ollama cloud tags), quota counting per key across profiles, IPC sender checks, security baseline | Vitest on temporary folders |
| Render | Visual regression: render each template with Jane Doe to PNG with the Typst CLI, compare with stored images (tolerance threshold) | Vitest + pixelmatch |
| AI | Skill runner with MockProvider: schema validation, retry on invalid output, context-size check, search orchestration, grounding violations surfaced, budget block | Vitest |
| E2E | Onboarding (create folder, import PDF with mock, verify items), add job by text, start application, tailor CV, approve, submit (snapshot written and read-only), mark round passed (new "?" node), failed (status rejected), switch profile | Playwright for Electron + axe, Linux, under Xvfb |
| Evals | Real-model quality checks for extraction, tailoring, dedup (manual) | `pnpm eval` (vitest-evals) |

- Coverage target: 80 % lines for `packages/core`, 100 % of state-machine transitions.
- Accessibility: keyboard navigation for every screen, visible focus, labels on all controls, WCAG AA contrast; checked with axe in E2E.

### CI and release

- GitHub Actions: lint (ESLint, Prettier), knip, typecheck, unit tests, privacy guard, gitleaks, licence check, OSV-Scanner, validation of the Jane Doe folder, and E2E on Linux. A build matrix for macOS, Windows and Linux runs on tags; until milestone M9 it builds Linux only (decision 0012).
- Releases: pushing a version tag builds installers with electron-builder and publishes them as a GitHub Release with SHA256SUMS:
  - Linux: AppImage (static runtime), deb (with an AppArmor profile) and rpm.
  - Windows: NSIS.
  - macOS: dmg.

  There is no SBOM, no provenance attestation and no release bot (decision 0010).
- Code signing: none. Installers are unsigned, and the README explains the unsigned-app warnings per OS. Windows PCs with Smart App Control switched on block unsigned apps (decision 0010).
- No auto-update (decision 0011). An opt-in update notice, off by default, checks the latest GitHub Release and links to it on all three OSes.
- Every release that changes `schemaVersion` ships migrations with tests from every older version, and the release notes say "your data folder will be upgraded (a backup is made first)".

## 17. Milestones and acceptance criteria

M0–M5 are the MVP: a user can import a CV, add a job by hand, get an evaluation, tailor a CV and letter, submit with a snapshot, and track rounds. M6–M8 add automation and polish, and M9 makes v1.0 releasable. Each milestone ends with its criteria passing in CI (or a manual check where noted) and a short demo note in `docs/milestones.md`.

`docs/roadmap.md` breaks each milestone into steps and adds three phases (decision 0012): **D (Design)** before M0, approved by the owner before UI code; **R1 (Real-use checkpoint)** after M5, two weeks of the owner's real job search with blocking findings fixed before M6; and **M9 (Hardening and v1.0)** after M8. Criteria that need a cloud AI model are checked only with the owner's approval; development otherwise uses local models. Without approval, the milestone closes on its other criteria and the cloud check stays listed under Pending owner approvals in the roadmap.

### M0 — Foundations

- [ ] Monorepo (pnpm workspaces) with `apps/desktop`, `packages/core`, `packages/ai`, `packages/render`. The Electron app starts with a sandboxed renderer, typed IPC and an empty shell with sidebar navigation. A test checks the security baseline (section 3).
- [ ] CI runs lint, typecheck and tests on Linux, macOS and Windows and is green.
- [ ] Privacy guard and gitleaks block a test commit containing a PDF outside `examples/` and a fake API key.
- [ ] README, LICENSE, CONTRIBUTING, SECURITY, CODE\_OF\_CONDUCT exist. `examples/jane-doe/` skeleton exists.
- [ ] i18n set up with DE/EN; no hard-coded UI strings (lint rule).
- [ ] Spikes S1–S7 are done and their results recorded in `docs/milestones.md`. Details of S1–S6 are in `docs/research/2026-12-tech-stack.md`; S7 is in decision 0011. A failed spike is raised with the owner before M1 starts.
  - S1: Linux smoke test, idle memory and installer sizes on the owner's machine.
  - S2: Typst CLI export and preview speed, byte-identical output, and PDF page images a model can read.
  - S3: keychain on GNOME, KDE and a desktop without a keychain; macOS and Windows.
  - S4: packaging (AppImage, deb), tray, autostart, notifications and the update notice.
  - S5: AI streaming with cancel (Anthropic, Gemini, Ollama), Ollama's `num_ctx` per call, what each local runtime reports about a model, and page capture.
  - S6: a 500-job data folder opens fast enough, and Playwright E2E passes in CI.
  - S7: the recommended local model through `profile-extract`, `job-extract`, `job-evaluate` and `letter-write` on the owner's machine: quality and time per call.

### M1 — Data folder

- [ ] First-run flow creates a folder with the full layout and manifest; refuses the repo tree; opens an existing folder; demo mode opens a temp copy of Jane Doe.
- [ ] Atomic writes, lock with stale-lock handling, file watcher with reindex.
- [ ] Every corruption fixture from section 4 yields its expected result. No test deletes or overwrites user data.
- [ ] Repair Center lists issues with working actions.
- [ ] Migration framework with a sample v1→v2 migration and a pre-migration backup.
- [ ] Version history (git) and zip backups with restore.
- [ ] Profile switcher with two folders; the lock is released on switch.

### M2 — Master profile and AI basics

- [ ] Profile editor for every section in section 5, with bilingual fields, the bullet library, skill evidence, visibility.
- [ ] AI provider setup: several providers, no preselection, cost, privacy and openness labels, keychain storage with probe and refusal message (only providers that need a key are disabled), test call, suggested models per tier, context-size check, MockProvider, cost log in `usage/`.
- [ ] Local AI:
  - detection of Ollama, the llama.cpp server and LM Studio, with Ollama cloud models classified as cloud (unit test);
  - capabilities and context length read from the runtime;
  - one-click model download through Ollama, with progress;
  - the **Keep my data on this device** switch blocks every cloud call (unit test on the main-process HTTP layer);
  - redaction skipped for local models.
- [ ] Skill runner with schema validation and one retry.
- [ ] PDF import of `examples/jane-doe-cv.pdf` reaches ≥ 90 % field accuracy on the eval set with a cloud model, and the floor set from spike S7 with the recommended local model (manual checks). Every imported item is unverified.
- [ ] Review screen with the PDF side by side; unverified items are blocked from generation (unit test on the runner input builder).
- [ ] Criteria wizard and writing-style input.
- [ ] Public profile export contains no phone, address, birth date, references or private items (unit test).

### M3 — CV rendering

- [ ] Three Typst templates and the theme editor with live preview.
- [ ] Variant editor with item/bullet selection, local overrides, save to master, page overflow warning.
- [ ] Render of a Jane Doe variant through the Typst CLI takes < 1 s on a mid-range laptop and is byte-identical across two runs. Preview latency is recorded against the 300 ms debounce.
- [ ] Readiness states, review mode (section read tracking), "edited after approval" and "master profile changed" flags.
- [ ] CV library page.
- [ ] Visual regression tests for all templates.

### M4 — Manual job intake and evaluation

- [ ] Add job by link, text, image and mixed input; fetch-failure fallbacks including the capture window.
- [ ] Extraction to the Job schema, using JSON-LD and ATS feeds first; `text.md` stored.
- [ ] Fingerprint and fuzzy dedup with the merge UI; labelled-pair tests.
- [ ] Hard filters including the commute lookup (with cache) and unknown handling.
- [ ] Evaluation with soft scores, evidence, requirements coverage, pros/cons, gaps; staleness detection.
- [ ] Salary estimate with sources, or "insufficient data"; never a bare number (unit test on the output validator).
- [ ] Inbox with keyboard actions; dismiss with reasons.

### M5 — Applications (MVP complete)

- [ ] Start application: posting archive (HTML, PDF, images), checklist, process suggestion, deadline reminders.
- [ ] Documents library with upload, classification, preview, downloads, file naming; checklist matching with needs-update logic.
- [ ] Reuse-before-create with ranking; tailoring as an accept/reject diff; grounding check blocks thumbs-up until violations are resolved.
- [ ] Cover letter and message skills (all types in section 11), versions, copy and mailto.
- [ ] Submission snapshot: files copied, hashed, read-only; tamper detection in the Repair Center.
- [ ] Status state machine (all transitions tested) and the rounds graph with every node state and the "?" rules.
- [ ] Tracker board and table views; home screen.
- [ ] E2E flow from section 16 passes.

### M6 — Search and recommendations

- [ ] On-demand AI search with live progress, cancel, and saving as a schedule.
- [ ] Saved searches with schedules; in-app scheduler with tray; opt-in autostart minimised to tray; catch-up on launch and after sleep.
- [ ] Company watchlist: add companies (careers-page or job-board URL, source detected automatically), scheduled checks, only new postings processed, the page-text hash check, run log. Tested against a local server with ATS-feed, JSON-LD and plain-page fixtures.
- [ ] Run logs with recommended, near-miss and rejected entries with reasons; notifications.
- [ ] Never re-recommends a seen job (test with reposted fixtures).
- [ ] Budget limits stop scheduled runs at 100 %. The search quota guard stops them at 90 % of a free quota. On-demand searches, salary estimates and interview prep ask before going past it (unit tests per source, and for two profiles that share one key).
- [ ] One search path for every skill: `SearchSource`, query skills (`job-search-queries`, `research-queries`) and fetched sources. Search setup offers Anthropic's and OpenAI's built-in search as a one-click choice with a measured price per run, next to the free alternatives.
- [ ] Fair-use rules: rate limit per host and robots.txt for automated fetches (tests against a local server).

### M7 — Process support

- [ ] Reminders with all defaults from section 12; OS notifications; `calendar.ics` and per-event export.
- [ ] Contacts; interview prep packs; reflections feeding future prep.
- [ ] Offers and the comparison table; negotiation message.
- [ ] Criteria suggestions from dismiss patterns.

### M8 — Features and polish

- [ ] Statistics page with funnel and breakdowns.
- [ ] Dossier builder (merge, order, cover page, size warning).
- [ ] All locale presets; complete DE/EN translations; accessibility checks pass.

### M9 — Hardening and v1.0

- [ ] Accessibility audit, performance pass and full security review.
- [ ] Documented unsigned installers for all OSes, including the manual login-item step on macOS; opt-in update notice; full docs.
- [ ] Open question 13 resolved; migration tests from every older `schemaVersion`; a second real-use round; v1.0.0 release.

## 18. Open questions for the owner

Questions raised while writing the spec. Most are decided. An open one has a default the agent uses until the owner decides, and changing it later should be cheap.

| # | Question | Default until decided |
| --- | --- | --- |
| 1 | App name (repo, binary, window title) | Decided: career-aid (repo Thoma-git/career-aid); use it for the repo, binary, window title and README |
| 2 | Licence: MIT or Apache-2.0? | Decided: MIT (decision 0012) |
| 3 | UI framework: React or Svelte? | Decided: React |
| 4 | Default AI provider and models per tier | Decided: no default provider; a labelled list, with provider and model per tier chosen in Settings (decision 0003) |
| 5 | Which search sources? | Decided: the configured provider's built-in search, offered first as a paid one-click choice (Anthropic and OpenAI in v1), then SearXNG, Tavily, Exa and Brave; nothing preselected (decisions 0004, 0010, 0011) |
| 6 | Commute: is public transport enough, or also support car/bike routing? | Decided: public transport only in v1: transport.opendata.ch (CH), Transitous elsewhere, model estimate last; car/bike after v1 (decision 0012) |
| 7 | Version history: require git, or bundle a git library? | Decided: system git if present, zip backups otherwise (decision 0012) |
| 8 | Unverified profile items: hard block in generation, or allowed with a warning? | Decided: hard block (decision 0012) |
| 9 | Ghosted threshold and follow-up timing | Decided: 21 days ghost check, 10 working days follow-up, both configurable (decision 0012) |
| 10 | Ship a Claude Code plugin later, so people can use a subscription instead of API keys? | Not in v1. There is no CLI any more (decision 0002); revisit after v1 |
| 11 | Which job sites get optional site adapters first? | Decided: schema.org JSON-LD and ATS feeds (Greenhouse, Lever, Ashby, Personio, Recruitee) in v1; Bundesagentur für Arbeit API after v1 (decision 0004) |
| 12 | Should the portfolio site read `public-profile.json` from a release asset, or should the user commit it to the portfolio repo by hand? | Decided: by hand in v1 (decision 0012) |
| 13 | Google's Gemini terms limit API clients offered to users in the EEA, Switzerland and the UK to paid services. Does that apply to a bring-your-own-key app? | Keep Gemini in v1; checked in roadmap step M9.7 before v1.0 |
| 14 | Brave's terms forbid storing search results. Is keeping only the fetched URLs in run logs enough? | Decided: store only the fetched URLs (decision 0012) |
| 15 | Ask the Federal Statistical Office before any automated use of Salarium? | Decided: no automated use; link only (decision 0012) |
| 16 | Apply to SignPath Foundation for free Windows signing? | Decided: no; personal use, unsigned installers (decision 0010) |
| 17 | Acceptable time to open a data folder with 500 jobs (spike S6)? | Decided: under 2 seconds on a mid-range laptop (decision 0012) |
