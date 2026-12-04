# career-aid — Product & Technical Spec

Dec 4, 2026 · @Someone

## 1. How to use this spec

This is the build brief for an AI coding agent. Build the app milestone by milestone (section 17), and don't start a milestone until the previous one passes its acceptance criteria.

- **Normative words.** MUST / MUST NOT = hard requirement. SHOULD = default unless there is a written reason. MAY = optional.
- **When the spec is silent,** pick the simplest option that keeps the principles in section 2. Record it as a short decision note in `docs/decisions/NNNN-title.md` (context, decision, consequences).
- **When the spec is ambiguous or conflicts with itself,** stop and ask the owner. Section 18 lists the questions already known.
- **Never weaken a MUST to make a milestone pass.** Raise it instead.
- Data shapes in section 5 are written in TypeScript for precision. They are the contract for Zod schemas and the data-folder format.

### Glossary

| Term | Meaning |
| --- | --- |
| Data folder | The user-chosen folder holding all of one person's data. One folder = one profile. |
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

- **Local-first.** All user data lives in a folder the user chooses. No backend server, no account, no telemetry. The only network calls are to the AI provider, search API and job pages the user's actions require.
- **Code and data are strictly separate.** The repository never contains real personal data. The app refuses to create a data folder inside its own source tree.
- **Structured data is the source of truth.** The master profile and variants are data; PDFs are rendered output and are never edited directly.
- **AI never invents facts.** Generated documents may only contain facts from verified master-profile items and the job posting. Each generated claim is traceable to a profile item id.
- **Human in the loop.** AI drafts, the user approves. Nothing AI-generated is "Thumbs up" without user review. The app never sends anything to an employer.
- **Readable, durable files.** Profile, variants and letters are YAML or Markdown that a person can read and back up without the app.
- **Fails safe.** Corrupted or unknown data is quarantined and reported, never silently deleted or overwritten.
- **Works without AI.** Profile editing, CV rendering, tracking and documents work with no API key. AI features are disabled with a clear reason when unavailable.
- **Bilingual from day one.** German and English for UI and documents. Locale conventions (Swiss by default) are presets, not hard-coded.

### Non-goals (v1)

- Automatically submitting applications or filling employer portals.
- Scraping pages behind logins, or bypassing site terms or rate limits.
- Any hosted or cloud version, accounts, or sync between devices (users can put the data folder in their own synced folder; see section 4).
- Multi-user collaboration on one data folder.
- A mobile app.

## 3. Tech stack and architecture

The app is a Tauri 2 desktop app. The UI and all domain logic are TypeScript; a thin Rust layer does what a webview can't: files, keychain, PDF rendering, HTTP and background scheduling.

&#91;embedded content: architecture · 4 modules, 5 outside systems\]

Core orchestrates AI and Render. All three reach the outside world only through the shell, behind a `Platform` interface that tests replace with an in-memory version.

### Stack (SHOULD, change only with a decision note)

| Layer | Choice | Why |
| --- | --- | --- |
| Desktop shell | Tauri 2 (Rust) | Small binaries, native folder picker, tray, notifications, keychain; macOS, Windows, Linux |
| UI | TypeScript, React, Vite, TanStack Router + Query, Tailwind CSS, shadcn/ui | Mainstream, well supported by coding agents |
| Graph views | React Flow | Rounds graph and status views |
| Domain logic | `packages/core` in TypeScript, pure functions + services, Zod schemas | Testable without the shell |
| Validation | Zod; JSON Schema generated from Zod and published in `docs/schema/` | One contract for app and files |
| Document rendering | Typst, embedded through the `typst` Rust crate (no external binary) | Fast, deterministic, high-quality PDFs |
| PDF reading | Send PDF to the model when it supports PDF input; fallback text extraction with pdf.js | CV import |
| Web pages | Rust HTTP client (reqwest) for fetching; Mozilla Readability in TS to extract readable text | Avoids CORS; clean posting text |
| Storage | Files (YAML, Markdown, PDF, images) as source of truth + SQLite index (`tauri-plugin-sql`) | Durable, readable files; fast queries |
| Secrets | OS keychain via a Tauri keyring plugin | Keys never touch the data folder |
| i18n | i18next | DE + EN |
| Package manager | pnpm workspaces | Monorepo |
| Tests | Vitest, Rust `cargo test`, Playwright/WebdriverIO E2E via tauri-driver | See section 16 |

### Module boundaries

- **UI (`apps/desktop/src`)** renders screens and calls core services. It MUST NOT read or write files directly.
- **Core (`packages/core`)** owns schemas, the state machines, dedup, scoring logic, validation and repair, migrations and the repository layer. It talks to the shell through a `Platform` interface, so it can be tested against an in-memory implementation.
- **AI (`packages/ai`)** owns provider adapters, the skill runner, structured-output validation, grounding checks and cost accounting. It never touches files except through core.
- **Render (`packages/render` + `templates/`)** turns a resolved CV variant or letter into a render model (plain JSON) and passes it to Typst through the shell.
- **Shell (`apps/desktop/src-tauri`)** provides commands: filesystem (atomic write, list, watch, lock), keychain, HTTP fetch, Typst compile, notifications, tray, scheduler, and a headless CLI entry point for OS-scheduled runs.

### Repository layout

```
career-aid/
  apps/desktop/            # Tauri app: src/ (React UI), src-tauri/ (Rust)
  packages/core/           # schemas, services, state machines, migrations, repair
  packages/ai/             # providers, skill runner, grounding, cost log
  packages/render/         # render-model builders
  templates/cv/            # Typst CV templates (classic, sidebar, compact)
  templates/letter/        # Typst letter template
  skills/                  # built-in AI skills (one folder per skill)
  examples/jane-doe/       # complete fictional data folder
  docs/                    # architecture, data-folder spec, skills guide, decisions/
  scripts/                 # privacy guard, release helpers
```

### Background work

- While the app runs, it keeps a tray icon and runs scheduled jobs in-process.
- The user can enable "run when the app is closed". The app then registers an OS task (launchd on macOS, Task Scheduler on Windows, systemd user timer or cron on Linux) that starts the headless CLI (`career-aid --headless run-schedule --profile <folder>`).
- On every launch, the app checks for missed runs and offers to catch up ("3 scheduled searches were missed. Run one now?").
- Headless runs and the UI MUST take the data-folder lock (section 4) before writing.

## 4. The data folder

One data folder holds everything about one person. Files are the source of truth, and the SQLite database is a rebuildable index. Deleting `app.db` MUST lose nothing.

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
  jobs/<job-id>/job.yaml
  jobs/<job-id>/evaluation.yaml
  jobs/<job-id>/posting/text.md          # always, once extracted
  jobs/<job-id>/posting/page.html        # full archive, once an application starts
  jobs/<job-id>/posting/page.pdf         # printed page or screenshot
  jobs/<job-id>/posting/images/
  applications/<app-id>/application.yaml # status, rounds, checklist, contacts, notes
  applications/<app-id>/prep/<round-id>.md
  applications/<app-id>/snapshots/<submission-id>/   # read-only, see section 9
  documents/<doc-id>/meta.yaml + files
  searches/runs/<yyyy-mm-dd>-<run-id>.yaml  # search run logs
  searches/saved.yaml                      # saved search prompts + schedules
  skills/<skill-id>/SKILL.md               # optional user overrides
  app.db                       # SQLite index (rebuildable)
  .backups/                    # zip backups when git is not used
  .quarantine/<timestamp>/     # files that failed validation + reason.json
  .lock                        # write lock
```

- All ids are ULIDs. All timestamps are ISO 8601 with offset. All text files are UTF-8 with LF line endings.
- The manifest `career-aid.json` contains: `app: "career-aid"`, `schemaVersion` (integer), `createdAt`, `createdWithAppVersion`, `profileName`, `defaultDocumentLanguage`, `locale` (e.g. `de-CH`).
- The `schemaVersion` of the data format is independent of the app version.

### Writing safely (MUST)

- **Atomic writes:** write to `<file>.tmp`, fsync, then rename over the target.
- **Lock:** a process takes `.lock` (holding pid, hostname, start time) before writing. A lock whose pid is not alive on the same host is stale and is cleared with a log entry. If the lock is held, the UI opens read-only and says why.
- **Watcher:** the app watches the folder. External edits (the user editing YAML by hand, a sync client) are validated and reindexed.
- **Sync clients:** if the folder is inside iCloud Drive, Dropbox, OneDrive or Google Drive, show a one-time note that two machines must not run the app on it at the same time. Detect conflict copies (e.g. `profile (conflicted copy).yaml`, `profile-DESKTOP-1.yaml`) and list them in the Repair Center.

### Validation on open

The app runs these checks every time a folder is opened, in order:

1. **Manifest.** Missing or unreadable: if the layout is recognisable (has `profile/` or `jobs/`), offer to recreate the manifest. Otherwise say "This is not a career-aid data folder" and offer to pick another folder.
2. **Version.** `schemaVersion` older than the app's → make a backup, then run migrations in order. Newer → open read-only and ask the user to update the app.
3. **Structure.** Missing directories are recreated empty.
4. **Files.** Every YAML/JSON file is parsed and validated against its schema. A file that fails is moved to `.quarantine/<timestamp>/` with `reason.json` (path, error, schema version), and never deleted.
5. **References.** Find dangling references: an application whose job is missing, a variant pointing to a deleted profile item, a snapshot with missing files or a changed hash. Each is listed with a suggested fix.
6. **Index.** If `app.db` is missing, fails `PRAGMA integrity_check`, or its stored file-hash summary doesn't match, rebuild it from the files.
7. **Lock.** Clear stale locks.

If anything was found, show a **Repair Center** listing each issue with: what is wrong, the affected file, and actions (open file in system editor, restore from backup, revalidate, accept the suggested fix, discard after explicit confirmation). The app stays usable for everything not affected.

The repo MUST contain a fixture folder for each case: missing manifest, invalid YAML, wrong field type, newer `schemaVersion`, older `schemaVersion`, missing directory, dangling reference, tampered snapshot, corrupt `app.db`, stale lock, sync conflict copy. Each has a test with the expected outcome.

### Backups

- If `git` is installed, the user can turn on "version history". The app initialises a local repo in the data folder (no remote) and commits after each save batch, debounced to at most one commit per minute, with a readable message ("Updated CV variant 'AI Engineer DE'").
- Otherwise the app writes a daily zip to `.backups/`, keeping 14 days and the last 4 weeks of weekly backups (configurable).
- A backup is always made before migrations and before a restore.
- Restore is available per file (from history) and for the whole folder.

## 5. Data model

The shapes below are the contract. Implement them as Zod schemas in `packages/core/schema`, generate JSON Schema from them, and store them as YAML in the files named in section 4. Field names may be refined, but every concept here MUST exist.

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
  schemaVersion: number;
  person: {
    firstName: string; lastName: string;
    email?: string; phone?: string;
    address?: { street?: string; postalCode?: string; city?: string; country?: string };
    birthDate?: ISODate; nationality?: string; workPermit?: string;   // optional, locale-dependent
    photo?: string;                                                    // relative path
  };
  headlines: Array<{ id: Id; text: I18nText; tags: Tag[] }>;         // "Software Engineer | ETH Zurich"
  summaries: Array<{ id: Id; text: I18nText; tags: Tag[] }>;         // short profile paragraphs
  links: Array<{ id: Id; kind: "github"|"linkedin"|"portfolio"|"website"|"other"; label: I18nText; url: string; visibility: Visibility[] }>;
  experience: ExperienceItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  skills: SkillItem[];
  languages: Array<{ id: Id; language: string; level: "A1"|"A2"|"B1"|"B2"|"C1"|"C2"|"native"; certificateDocId?: Id }>;
  certificates: Array<{ id: Id; name: I18nText; issuer?: string; date?: ISODate; documentId?: Id; tags: Tag[] } & Provenance>;
  awards: Array<{ id: Id; name: I18nText; issuer?: string; date?: ISODate; description?: I18nText } & Provenance>;
  volunteering: ExperienceItem[];
  publications: Array<{ id: Id; title: string; venue?: string; date?: ISODate; url?: string } & Provenance>;
  references: ReferenceItem[];
  interests: Array<{ id: Id; text: I18nText }>;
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
  workload: { minPercent: number; maxPercent: number; acceptFullTimeIfStrongFit: boolean };
  location: { origin: string; maxCommuteMinutes: number; transport: "public"|"car"|"bike"; remote: "no"|"hybrid-ok"|"remote-only"|"any" };
  languagesSpoken: Lang[];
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
  sources: Array<{ kind: "scheduled"|"search"|"link"|"text"|"image"; url?: string; site?: string; seenAt: ISODateTime; runId?: Id }>;
  company: string; title: string; location: string; remote?: "onsite"|"hybrid"|"remote";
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
  files: Array<{ path: string; sha256: string; pages?: number }>;
  tags: Tag[]; sensitive: boolean; notes?: string;
}

interface Contact { id: Id; name: string; role?: string; organisation?: string; email?: string; phone?: string; linkedin?: string; notes?: string }
```

## 6. Onboarding and the master profile

The master profile is built once, verified item by item, and then maintained in the app. It is never a PDF. Import is a starting point for the user to check, not a final result.

### Onboarding flow

1. **Data folder** (section 4).
2. **AI setup (skippable).** Choose a provider, paste an API key (stored in the keychain), and run a test call. Skipping disables AI features with a visible explanation.
3. **Profile source.** Choose **Import a CV (PDF)**, **Start from scratch**, or **Import JSON Resume** (`resume.json`, for people coming from other tools).
4. **Review** (import only), described below.
5. **Criteria wizard.** Roles, workload range, location and maximum commute, remote preference, languages, seniority, salary floor (optional), start date, and a free-text field: "Describe in your own words what you're looking for."
6. **Writing style (optional).** Paste one or two previous letters or describe your tone. Stored in `writing-style.md`.
7. **First CV.** Pick a theme and generate a "General" variant from the master profile (section 10). It starts as Generated.
8. **Done.** Show the home screen with suggested next steps: "Add a job by link", "Set up daily recommendations", "Upload your transcripts and references".

### PDF import

- The PDF goes to the model (the `profile-extract` skill) together with the schema. The model returns structured JSON that is validated against the schema. If the model can't read PDFs, the app extracts text with pdf.js first.
- Extraction rules (MUST, in the skill): copy facts, never infer them. A date that isn't printed stays empty. Ambiguous text goes into a `notes` field rather than being guessed into a structured field. Keep the original language and add no translation at import.
- Every imported item gets `source: "cv-import", verified: false`.
- The app also copies the PDF into `documents/` as category `cv`, tagged `original-import`.

### Review screen

- Split view: the PDF on the left (page images, zoomable), extracted items on the right, grouped by section.
- Each item shows its fields in an editable form, with **Confirm**, **Edit**, or **Delete**. Confirming sets `verified: true`.
- Clicking an item highlights the matching text in the PDF, when the extraction returned a page and text span. The skill SHOULD return these.
- A progress bar shows verified items out of total. **Confirm all in section** exists, but always asks once: "Have you checked every item?"
- **Unverified items MUST NOT be used by any generating skill** (CV tailoring, letters, messages, prep). The UI shows unverified items with a dashed border and an "Unverified" badge everywhere they appear.

### Profile editor

- One page per section, with list/detail editing, drag to reorder, and duplicate.
- Bilingual fields: tabs DE / EN per text field. **Translate with AI** fills the other language and marks the item `source: "ai-translation", verified: false` until the user confirms.
- **Bullet library:** each experience, project or education item can hold several phrasings of one achievement (e.g. a technical and a business version), each with tags and optional metrics. Variants pick bullets from this library.
- **Skills with evidence:** each skill links to the items that prove it. Skills without evidence get a gentle warning ("no evidence linked"). The tailoring skill prefers skills with evidence.
- **Visibility:** each item can be marked for CV, portfolio and/or private. Private items are never sent to an AI provider.
- **Completeness hints** (non-blocking): bullets without results or numbers, missing dates, missing links for projects, items missing the second language, skills with no evidence.
- **Change awareness:** editing an item referenced by CV variants marks those variants `changedSinceApproval` and shows "Master profile changed" on them (section 10).
- **History:** with version history on, every save is a commit, and the editor shows the history of each item.

### Portfolio export

- **Export public profile** writes `public-profile.json`, containing only items with `portfolio` visibility plus links and the headline, in JSON Resume-compatible shape. The owner's portfolio site (a separate repository) can read it, so the site and CVs never drift apart.
- The export MUST NOT include phone, address, birth date, nationality, work permit, references or private items.

## 7. Job intake

Jobs enter through three channels that share one pipeline: extract → deduplicate → evaluate → show. Every job the user is shown is recorded, so the same posting is never recommended twice.

### Shared pipeline

1. **Acquire** the posting: a URL fetch, pasted text, images, or a search result.
2. **Extract** it into the `Job` schema with the `job-extract` skill (`job-extract-image` for screenshots). Store `posting/text.md` (readable text) immediately.
3. **Deduplicate** against all known jobs (below). A duplicate merges its source into the existing job and is not shown as new.
4. **Evaluate** it (section 8). For bulk search results, run the cheap hard-filter pass first and the full evaluation only on survivors.
5. **Show** it in the Inbox with state `new`. Opening it sets `seen`.

### Channel A: scheduled recommendations

- The user creates one or more **saved searches** (`searches/saved.yaml`): a name, a prompt (pre-filled from criteria and the free-text description, editable), a schedule (e.g. weekdays at 07:30), the number of results wanted (default 3), a freshness window (default 7 days), and whether to include near-misses.
- Each run:
  1. The `job-search-queries` skill turns criteria and prompt into 6–15 concrete search queries, in German and English, across job boards and company career pages.
  2. It searches the web through the provider's web-search tool or the configured search API (section 14).
  3. It fetches candidate pages, extracts them and deduplicates them.
  4. It applies hard filters, scores the survivors and picks the top N.
  5. It writes a run log `searches/runs/<date>-<id>.yaml`: queries, candidates found, recommended jobs with one-line reasons, near-misses, and rejected jobs each with a reason ("80–100 %, outside workload", "posted 2026-10-14, too old", "needs 5+ years").
  6. It sends an OS notification: "3 new recommendations" (or "No new matches today: 14 checked").
- Posting dates: aggregator labels like "3 days ago" often reflect refreshes. The skill MUST prefer the date on the detail page and record `postedAtConfidence`. Reposts of a known job are marked reposted, not new.
- The run respects the AI budget (section 14). If the budget is reached, it stops and records why.
- If the computer was off, catch up on next launch (section 3).

### Channel B: on-demand AI search

- A search bar on the Jobs page: "Find me …". The prompt is combined with criteria. The user can turn criteria off for this search (e.g. to explore 100 % roles).
- It runs the same pipeline as Channel A with live progress ("Searching 12 queries… found 41 postings… 18 after filters…"). The user can stop it any time.
- Results appear in a results list. All results are recorded as seen.
- The search can be saved as a scheduled search.

### Channel C: direct input

- **Link:** paste one or more URLs. The app fetches with a normal browser user agent, extracts readable text with Readability, then runs extraction.
- **Text:** paste the posting text.
- **Image:** drop or paste one or more screenshots. The vision model extracts them, and the images are stored in `posting/images/`.
- **Mixed:** a link plus a note ("recruiter said workload can be 50 %"). Notes are stored on the job.
- **Fetch fails** (login wall, heavy JavaScript, blocked): say so and offer: paste the text, drop a screenshot, or open the page in a built-in webview window. In that window, **Capture this page** takes the rendered DOM and a PDF print.

### Deduplication

- **Fingerprint** = `normalize(company) | normalize(title) | normalize(city)`. Normalisation lowercases, strips legal suffixes (AG, GmbH, SA, Ltd, Inc.), gender markers (m/w/d, all genders, :in, /in), workload text (60–100 %), punctuation and extra spaces.
- **Exact match** on fingerprint → the same job.
- **Fuzzy match** (same normalised company, title trigram similarity ≥ 0.8, same or nearby city) → the `job-dedup-judge` skill decides with both texts. A "maybe" is shown to the user as "Possible duplicate of …" with **Merge** / **Keep separate**.
- A merged job keeps all source URLs.
- Every job ever shown (including dismissed ones) stays in the index, so it is never re-recommended. A reposted job that was dismissed stays dismissed. A reposted job the user saved shows a "reposted" badge.

### Fair use of sites (MUST)

- Fetch only public pages, at most 1 request per second per host, and respect `robots.txt` for automated (scheduled and search) fetching.
- Never log in to job sites, never bypass paywalls or captchas.
- Prefer official APIs or feeds where a site offers them. Make site-specific adapters optional modules that can be disabled.

### Inbox

- A list of `new` and `saved` jobs, sorted by fit score, with filters (source, score, workload, location, date).
- Each row shows company, title, location, workload, posted date (with a confidence marker), fit label and score, salary range if known, and the source.
- Quick actions per row: **Open**, **Save**, **Dismiss…** (asks for a reason), **Start application**.
- Keyboard: J/K to move, S to save, D to dismiss, Enter to open.

## 8. Job evaluation and the decision

Every evaluation explains itself: hard filters as pass/fail/unknown, soft scores with evidence, pros and cons, gaps, and a salary range with its sources. A bare number is never shown alone.

### Hard filters

Each filter returns `pass`, `fail` or `unknown`. Unknown is not a fail: it shows as "?" with what's missing.

| Filter | Rule |
| --- | --- |
| Workload | The posting's range overlaps the criteria range. Full-time passes only if `acceptFullTimeIfStrongFit` is set and the fit is strong. |
| Commute | Public-transport time from the criteria origin to the job location is at most the maximum. Use the transport.opendata.ch connections API for Swiss locations (cache per location); elsewhere a configurable routing API or a model estimate marked "estimate". Hybrid or remote roles apply the limit only to on-site days and note that. |
| Seniority / experience | The posting doesn't require more years or a higher level than the criteria allow. |
| Language | The required languages are in `languagesSpoken` at the required level. |
| Freshness | Posted within the freshness window (scheduled and search channels only). |
| Deadline | The deadline hasn't passed. |
| Exclusions | No excluded keywords, companies or industries. |
| Eligibility | Stated requirements like "must be enrolled in a master's" or work permits are checked against the profile. |

### Soft fit

- `SoftDimension` = `skills` (requirements covered by verified profile evidence), `interest` (match with roles, keywords and free text), `growth` (learning opportunity for the stated goals, e.g. continuing at 100 % after the master's), `workload`, `commute`, `company` (preferred industries and companies), `seniority-fit`.
- Each dimension is scored 0–100 by the `job-evaluate` skill with a rationale and evidence. Evidence is either a profile item id or a short quote from the posting.
- `fitScore` = weighted mean using `criteria.weights` (defaults: skills 30, interest 25, growth 15, workload 10, commute 10, company 5, seniority-fit 5). If any hard filter fails, the score is capped at 40.
- Labels: strong ≥ 75, good 60–74, partial 40–59, weak < 40.
- **Requirements coverage table:** each requirement from the posting → covered / partly / not covered, with the profile evidence. This table is reused by the CV reuse check and the letter skill.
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

- Source priority: (1) a salary stated in the posting; (2) the employer's published pay scale (e.g. cantonal pay classes for public employers); (3) official statistics such as the Swiss federal salary calculator Salarium (by role, region, age, education, workload); (4) public salary surveys and job-board salary data; (5) the user's own past offers stored in the app.
- The skill MUST use web search to fetch sources, MUST give a range plus sources, and MUST say "insufficient data" rather than invent a number. A model-only guess, when the user asks for one anyway, is labelled "rough model estimate, no source".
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
2. **Archive the posting (MUST).** Save `page.html` (with assets inlined where possible), `page.pdf` (a print of the page) and `images/`, plus `text.md` if not already there. Record `archivedAt`. If the page can't be fetched, ask for text or a screenshot. An application without an archive shows a warning until it has one.
3. **Build the checklist** (below).
4. **Suggest the process.** If the posting states hiring steps (`applicationProcess`), create those rounds as `planned` (grey) and set `processKnown: true`. Otherwise create a single `unknown` round after submission.
5. **Create reminders** for the deadline (7 days and 2 days before) if there is one.

### Requirements checklist (before preparing)

- Items come from three places: the posting's `requiredDocuments` ("Zeugnisse", "Notenauszug mit Credits in Statistik", "Arbeitsprobe, z. B. GitHub-Link"); defaults (CV and cover letter, unless the posting says no letter); and the user (added by hand).
- The `requirements-check` skill maps each item to a `kind` and matches it against the Documents library and the profile (e.g. projects with `isWorkSample`, education items with a transcript).
- Item states: **missing** (nothing found), **available** (found, e.g. "Transcript MSc, issued 2026-09"), **needs-update** (found but older than the latest term, or in the wrong language), **ready** (the user confirmed the exact file), **not-applicable**.
- The checklist also lists **requirement gaps** from the evaluation ("Posting asks for credits in statistics: your transcript must show them") and **eligibility notes** ("Enrolment confirmation may be needed").
- Blocking items are shown at the top of the workspace until ready. The user can still continue.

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
- Unverified master items can't be checked in. They show as disabled with "Verify first".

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
4. The chosen variant is linked to the application (`cvVariantId`).

### Tailoring rules (`cv-tailor` skill, MUST)

- Only select, reorder and rephrase verified master content. Never add an experience, skill, number, date, employer or title that isn't in the master profile.
- Rephrasing may adopt the posting's terminology when it describes the same fact ("statistical modelling" for a course listed as "Statistical Learning"). It must not upgrade a claim ("used" → "led").
- Every output bullet carries `sourceItemIds`. The grounding check (section 14) rejects any number or proper noun not present in those items.
- The skill may **suggest** master items to include ("The posting asks for R; your course 'Applied Statistics' lists R. Include it?"), and may suggest new master bullets the user could write. It never writes them itself.
- Output language = the posting language by default. The user can override it.
- Respect the theme's maximum pages. When something must go, drop the least relevant items first.
- The result is shown as a **diff against the source** (master or base variant): each change with a one-line reason, accept or reject per change, then save. The saved variant starts as Generated.
- A **coverage report** is shown next to it: requirements covered, with where in the CV.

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
- Notifications are OS notifications while the app or tray runs. Missed ones show on the home screen.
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
- Each document: preview (PDF and images), metadata editing, tags, expiry date (with a reminder before expiry), notes, and "used in": applications whose snapshots include it.
- Documents marked `sensitive` (identity, permit) are never sent to an AI provider and are excluded from automatic suggestions. They are only attached when the user picks them explicitly.
- Snapshots appear in a read-only "Sent" group per application.

### Downloads

- **Download** a single file, renamed with a configurable pattern, default `{lastName}_{firstName}_{type}_{lang}.pdf` (e.g. `Doe_Jane_CV_DE.pdf`).
- **Download several** as a zip.
- **Dossier builder:** pick CV, letter and documents, set the order (the default follows the checklist: letter, CV, references, diplomas, transcripts, certificates), optionally add a cover page and a table of contents, then merge into one PDF. Many Swiss portals ask for exactly this. The size is shown, and there is a warning above a configurable limit (default 10 MB) with an option to compress images.
- Every download is a copy. The originals in the data folder are never modified.

### Checklist matching

- The checklist (section 9) matches its items against this library by category, language, tags and date. Recency matters: for a current student, a transcript older than the most recent term is marked needs-update.
- Missing items link straight to upload, with the category pre-filled.

## 14. AI layer

All AI work goes through one provider interface and a set of versioned skill files. Every output is schema-validated and checked against the user's verified facts, and every call's cost is logged.

### Providers

```ts
interface AiProvider {
  id: string;                                   // "anthropic", "openai", "openai-compatible"
  capabilities: { vision: boolean; pdfInput: boolean; webSearch: boolean; structuredOutput: boolean; streaming: boolean };
  complete(req: {
    model: string; system: string; messages: Message[];
    attachments?: Attachment[];                 // images, PDFs
    tools?: ToolDef[];                          // e.g. web search
    responseSchema?: JSONSchema;                // structured output
    maxTokens: number; temperature?: number; signal?: AbortSignal;
  }): Promise<{ text: string; json?: unknown; usage: { inputTokens: number; outputTokens: number; costUsd?: number }; citations?: Citation[] }>;
  stream(...): AsyncIterable<Chunk>;
}
```

- Built-in adapters: **Anthropic** (default), **OpenAI**, and **OpenAI-compatible** (covers local runtimes such as Ollama or LM Studio, so users can keep everything on their machine).
- **Model tiers per task:** `fast` (extraction, dedup judge, filters, document classification) and `strong` (evaluation, tailoring, letters, prep). The user picks a model per tier in Settings.
- **Web search:** use the provider's native search tool when available. Otherwise use an external search API (e.g. Brave Search) with its own key. Without either, search features are disabled with an explanation, and manual input still works.
- HTTP calls go through the shell (no CORS, no key in the webview's network log). Retries with backoff on 429 and 5xx. Every call can be cancelled.

### Keys and secrets (MUST)

- API keys are stored only in the OS keychain, per provider. They are never written to the data folder, config files, logs or crash reports.
- Settings shows the key masked, with **Test** and **Remove**.

### Skills

- Each AI task is a folder `skills/<skill-id>/` with `SKILL.md` and an optional `examples/` folder. Users can override a skill by putting a folder with the same id in `<data-folder>/skills/`.
- `SKILL.md` frontmatter: `id`, `version` (semver), `description`, `tier` (fast/strong), `inputs` (named inputs the runner provides), `output` (path to a JSON Schema or `text`), `temperature`, `maxTokens`, `tools` (e.g. `web_search`). The body is the system prompt with `{{placeholders}}`.
- The runner builds inputs, renders the prompt, calls the provider, validates the output against the schema, retries once with the validation errors if invalid, and then reports a readable error.
- Every stored AI result records `skill`, `skillVersion` and `model`.

| Skill | Tier | Purpose |
| --- | --- | --- |
| `profile-extract` | strong | PDF CV → master profile JSON, with page/text spans |
| `profile-translate` | fast | Fill the other language for profile text |
| `job-extract` / `job-extract-image` | fast | Page text or screenshots → Job |
| `job-search-queries` | fast | Criteria + prompt → search queries |
| `job-dedup-judge` | fast | Are these two postings the same job? |
| `job-evaluate` | strong | Hard filters, soft scores, pros/cons, gaps, coverage |
| `salary-estimate` | strong | Range with sources (web search) |
| `requirements-check` | fast | Checklist items → kinds, matched documents |
| `cv-variant-match` | fast | Rank existing variants for a job |
| `cv-tailor` | strong | Tailored variant as diff with reasons |
| `letter-write` | strong | Cover letter |
| `message-write` | strong | All message types (type passed as input) |
| `interview-prep` | strong | Prep pack per round (web search) |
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
- Skills that read untrusted content get no tools except the ones they need (web search for search and salary skills). No skill can write files directly. All writes go through core after validation.
- Fetched HTML is sanitised before display, and scripts never run in the main webview. The capture window for blocked pages is a separate, sandboxed webview with no app API access.

### Privacy

- **What's sent:** every AI action has an expandable "What will be sent" view listing the profile items, documents and text included.
- **Redaction (default on):** name, email, phone, address, birth date and reference contact details are replaced by placeholders (`{{PERSON_NAME}}` …) before sending, and filled back in when rendering locally. Letter headers and CV contact blocks are rendered locally, so the model never needs the real values.
- `private` profile items and `sensitive` documents are never sent.
- A clear notice in onboarding and Settings: data sent to a cloud provider is subject to that provider's terms. A local model option exists for anyone who wants nothing to leave the machine.

### Cost and limits

- Every call logs provider, model, skill, tokens and estimated cost (from a maintained price table, user-editable) in `app.db`.
- Costs are shown per action ("Tailored CV: \~CHF 0.04"), per day and per month.
- A monthly budget (optional): warn at 80 %, and block scheduled runs at 100 %. Manual actions ask for confirmation once the budget is exceeded.

### Testing AI features

- A `MockProvider` replays recorded responses from fixtures, so unit and E2E tests never call a real API.
- An `evals/` folder holds small graded sets per critical skill: extraction (Jane Doe's PDF → expected JSON, field-level accuracy), tailoring (no grounding violations, coverage at least as good as the base), dedup (labelled pairs). They run manually with real keys (`pnpm eval <skill>`), and their results are stored for comparison when prompts change.

## 15. Settings, profiles, languages and locale

One installation can manage several data folders, so the owner can help a friend without mixing data. Language and country conventions are presets, so the app works outside Switzerland too.

### Settings pages

| Page | Contents |
| --- | --- |
| Profiles | Known data folders, switch, add, remove from list (never deletes files), reveal in file manager |
| AI | Providers, keys (keychain), model per tier, web-search source, budget, redaction on/off, "what's sent" default |
| Search & schedule | Saved searches, schedules, run when app is closed (OS task), catch-up behaviour, notification preferences |
| Reminders | Defaults from section 12 |
| Documents | File-naming pattern, dossier order, size limit |
| Language & locale | UI language, default document language, locale preset |
| Backups | Version history (git) on/off, zip retention, backup now, restore |
| Appearance | Light / dark / system |
| About | Version, licence, data-folder `schemaVersion`, open logs folder, check for updates |

### Multiple profiles

- The sidebar shows the active profile (name + folder) with a switcher. Switching closes the current folder cleanly (releasing the lock) and opens the other one with full validation.
- Each profile has its own criteria, schedules, skills overrides and budget. Scheduled runs are opt-in per profile.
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

- Licence: MIT or Apache-2.0 (owner decides, section 18), with a `LICENSE` file and a licence header policy in `CONTRIBUTING.md`.
- `README.md`: what it is, screenshots (Jane Doe only), install, build from source, first run, privacy model (local-first, what goes to AI providers), and a link to `docs/`.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` (how to report a vulnerability privately), `CHANGELOG.md` (Keep a Changelog format).
- Conventional Commits, semantic versioning for the app; the data `schemaVersion` is separate.
- `docs/`: `architecture.md`, `data-folder.md` (the full file-format spec, so other tools can read a data folder), `templates.md` (render model), `skills.md` (how to write or override a skill), `decisions/`.
- Bundled fonts and icons must have open licences, listed in `THIRD_PARTY_NOTICES.md`.

### Example persona (`examples/jane-doe/`)

- A complete, valid data folder for a fictional person: master profile in DE and EN, criteria, 3 themes, 4 CV variants in different readiness states, 12 jobs across all states, 5 applications covering every status, rounds in every node state, letters, messages, documents (fictional PDFs), search run logs and reminders.
- All names, companies, schools, addresses and phone numbers are fictional. Use reserved domains (`example.com`) and reserved number ranges.
- A fictional PDF CV of Jane Doe (`examples/jane-doe-cv.pdf`) is the input for import tests and evals.
- The data folder must pass validation in CI.

### Privacy guards (MUST)

- `.gitignore` excludes `*.db`, `.quarantine/`, `.backups/`, `.lock`, `.env*`, and any folder containing a `career-aid.json` outside `examples/` and `tests/fixtures/`.
- A pre-commit hook (lefthook) runs `scripts/privacy-guard`, which blocks the commit when any of these are staged:
  - a `career-aid.json` outside allowed paths;
  - PDF, DOCX or image files outside `examples/`, `templates/`, `tests/fixtures/` or `apps/desktop/public/`;
  - email addresses or phone numbers outside allowed paths, unless they use reserved example domains or ranges;
  - secrets (via gitleaks rules: API key patterns).
- CI runs the same guard plus gitleaks on every push and pull request.
- The app refuses a data folder inside the repository working tree (section 4).
- Logs never contain profile content, posting text, prompts or keys. Debug logging records ids, sizes and timings only. Crash reports are local files and are never uploaded.

### Testing

| Layer | What | Tool |
| --- | --- | --- |
| Core unit | Schemas, migrations, fingerprint and dedup, scoring maths, state machine (every legal and illegal transition), checklist matching, grounding check, file naming | Vitest |
| Repair | One test per corruption fixture (section 4) with the expected outcome | Vitest + fixture folders |
| Shell | Atomic write, lock and stale-lock handling, keychain mock, Typst compile, HTTP fetch with a local test server | cargo test |
| Render | Visual regression: render each template with Jane Doe, rasterise, compare with stored images (tolerance threshold) | Vitest + pdf rasteriser |
| AI | Skill runner with MockProvider: schema validation, retry on invalid output, grounding violations surfaced, budget block | Vitest |
| E2E | Onboarding (create folder, import PDF with mock, verify items), add job by text, start application, tailor CV, approve, submit (snapshot written and read-only), mark round passed (new "?" node), failed (status rejected), switch profile | WebdriverIO + tauri-driver |
| Evals | Real-model quality checks for extraction, tailoring, dedup (manual) | `pnpm eval` |

- Coverage target: 80 % lines for `packages/core`, 100 % of state-machine transitions.
- Accessibility: keyboard navigation for every screen, visible focus, labels on all controls, WCAG AA contrast; checked with axe in E2E.

### CI and release

- GitHub Actions: lint (ESLint, Prettier, clippy, rustfmt), typecheck, unit tests, privacy guard, gitleaks, validation of the Jane Doe folder, and E2E on Linux. A build matrix for macOS, Windows and Linux runs on tags.
- Releases via `tauri-action`: installers attached to a GitHub Release with checksums. Code signing is optional at first; the README explains the unsigned-app warnings per OS.
- Auto-update via the Tauri updater, off by default and opt-in in Settings. The update feed is GitHub Releases.
- Every release that changes `schemaVersion` ships migrations with tests from every older version, and the release notes say "your data folder will be upgraded (a backup is made first)".

## 17. Milestones and acceptance criteria

M0–M5 are the MVP: a user can import a CV, add a job by hand, get an evaluation, tailor a CV and letter, submit with a snapshot, and track rounds. M6–M8 add automation and polish. Each milestone ends with its criteria passing in CI (or a manual check where noted) and a short demo note in `docs/milestones.md`.

### M0 — Foundations

- [ ] Monorepo (pnpm workspaces) with `apps/desktop`, `packages/core`, `packages/ai`, `packages/render`; the Tauri app starts and shows an empty shell with sidebar navigation.
- [ ] CI runs lint, typecheck and tests on Linux, macOS and Windows and is green.
- [ ] Privacy guard and gitleaks block a test commit containing a PDF outside `examples/` and a fake API key.
- [ ] README, LICENSE, CONTRIBUTING, SECURITY, CODE\_OF\_CONDUCT exist. `examples/jane-doe/` skeleton exists.
- [ ] i18n set up with DE/EN; no hard-coded UI strings (lint rule).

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
- [ ] AI provider setup with keychain storage, test call, MockProvider, cost log.
- [ ] Skill runner with schema validation and one retry.
- [ ] PDF import of `examples/jane-doe-cv.pdf` with a real model reaches ≥ 90 % field accuracy on the eval set (manual check), and every imported item is unverified.
- [ ] Review screen with the PDF side by side; unverified items are blocked from generation (unit test on the runner input builder).
- [ ] Criteria wizard and writing-style input.
- [ ] Public profile export contains no phone, address, birth date, references or private items (unit test).

### M3 — CV rendering

- [ ] Three Typst templates and the theme editor with live preview.
- [ ] Variant editor with item/bullet selection, local overrides, save to master, page overflow warning.
- [ ] Render of a Jane Doe variant takes < 1 s on a mid-range laptop and is byte-identical across two runs.
- [ ] Readiness states, review mode (section read tracking), "edited after approval" and "master profile changed" flags.
- [ ] CV library page.
- [ ] Visual regression tests for all templates.

### M4 — Manual job intake and evaluation

- [ ] Add job by link, text, image and mixed input; fetch-failure fallbacks including the capture window.
- [ ] Extraction to the Job schema; `text.md` stored.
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
- [ ] Saved searches with schedules; in-app scheduler with tray; OS task registration on all three OSes; headless CLI; catch-up on launch.
- [ ] Run logs with recommended, near-miss and rejected entries with reasons; notifications.
- [ ] Never re-recommends a seen job (test with reposted fixtures).
- [ ] Budget limits stop scheduled runs at 100 %.
- [ ] Fair-use rules: rate limit per host and robots.txt for automated fetches (tests against a local server).

### M7 — Process support

- [ ] Reminders with all defaults from section 12; OS notifications; `calendar.ics` and per-event export.
- [ ] Contacts; interview prep packs; reflections feeding future prep.
- [ ] Offers and the comparison table; negotiation message.
- [ ] Criteria suggestions from dismiss patterns.

### M8 — Polish and v1.0

- [ ] Statistics page with funnel and breakdowns.
- [ ] Dossier builder (merge, order, cover page, size warning).
- [ ] All locale presets; complete DE/EN translations; accessibility checks pass.
- [ ] Signed or documented unsigned installers for all OSes; opt-in auto-update; full docs; v1.0.0 release.

## 18. Open questions for the owner

These are not settled yet. Each has a default the agent uses until the owner decides; changing one later should be cheap.

| # | Question | Default until decided |
| --- | --- | --- |
| 1 | App name (repo, binary, window title) | Decided: career-aid (repo Thoma-git/career-aid); use it for the repo, binary, window title and README |
| 2 | Licence: MIT or Apache-2.0? | MIT |
| 3 | UI framework: React or Svelte? | React |
| 4 | Default AI provider and models per tier | Anthropic; models picked in Settings |
| 5 | Search source when the provider has no web search: which API? | Brave Search API, optional |
| 6 | Commute: is transport.opendata.ch enough, or also support car/bike routing? | Public transport only (CH), model estimate elsewhere |
| 7 | Version history: require git, or bundle a git library? | Use system git if present, zip backups otherwise |
| 8 | Unverified profile items: hard block in generation, or allowed with a warning? | Hard block |
| 9 | Ghosted threshold and follow-up timing | 21 days ghost check, 10 working days follow-up |
| 10 | Ship a Claude Code plugin later (skills calling the app's headless CLI), so people can use a subscription instead of API keys? | Not in v1; keep the CLI scriptable so it stays possible |
| 11 | Which job sites get optional site adapters first? | None in v1; generic fetch + search only |
| 12 | Should the portfolio site read `public-profile.json` from a release asset, or should the user commit it to the portfolio repo by hand? | By hand in v1 |
