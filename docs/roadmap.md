# career-aid — Roadmap

Started 2026-12-08 · Owner: Thoma-git · Decisions: [0012](decisions/0012-roadmap-and-delivery-process.md) · Spec: [spec.md](spec.md)

This is the single place that tracks progress from an empty repository to a polished v1.0. The spec says **what** to build; this file says **in which order, in which steps, and how each step is checked**. Evidence (spike results, demo notes) goes to [`milestones.md`](milestones.md); decisions go to [`decisions/`](decisions/).

> **▶ Current step:** M2.5 — JSON Resume import

---

## 1. How to use this file

### Legend

| Mark | Meaning |
| --- | --- |
| `- [ ]` / `- [x]` | Open / done. A done step gets ` — YYYY-MM-DD, PR #n` appended. |
| **S / M / L** | Size: S < 2 h of agent work, M ≈ half a day, L ≈ 1–2 days. Anything bigger is split before it starts. |
| 🔑 | **Ask first.** Needs a cloud or paid AI API. Development uses local models (Ollama) only; before any cloud call the agent states what it will call and roughly what it costs, and waits for the owner's yes. Without a yes, the step closes on its local criteria and the cloud check stays open under [Pending owner approvals](#pending-owner-approvals). |
| 👤 | Needs the owner's hands (a manual check, a VM, an account). Comes with numbered click-by-click instructions. |
| 🔒 | Touches IPC, network, keys or files, or runs a binary. Every milestone does, so every gate runs `/security-review`. |
| §n | Spec section that defines the step. Read it before starting. |

### How a step runs

Every step runs in a **fresh Claude Code session**, one step at a time, driven by the project skill `career-aid-step`:

1. Read `AGENTS.md`, this file (the ▶ Current step), and the spec sections the step names.
2. Create branch `step/<id>-<slug>` (e.g. `step/m1.3-atomic-writes`).
3. Plan briefly. If the spec is silent, choose the simplest option and write a decision note; if it is ambiguous, stop and ask.
4. Build the step as a vertical slice, core first: Zod schema and pure logic (test-first) → service on `InMemoryPlatform` → `NodePlatform` part → tRPC procedure → UI → E2E where the milestone needs it.
5. Check it against the Definition of Done below.
6. Open a PR. As its last commit, tick the step here (date and PR number) and move ▶ Current step.
7. Show the owner the diff and **ask before merging to main** (squash merge, Conventional Commit title).

### Definition of Done (every step)

Each check applies once its tool exists: pnpm and Vitest arrive in M0.2, the privacy guard in M0.3 and CI in M0.6. P and D steps produce documents, so only the docs and approval checks apply to them. Spikes use the lighter list under [Spikes](#spikes).

- [ ] Tests written first for core, ai, render and platform code (red → green → refactor); property tests (fast-check) where the step lists them; UI component tests only for components with real logic.
- [ ] `pnpm typecheck`, `pnpm lint` (including the i18n hard-coded-string rule), `pnpm knip` and `pnpm test` are clean locally and in CI.
- [ ] The privacy guard passes; no real personal data, no keys.
- [ ] Built-in `/code-review` (medium) run and real findings fixed; then `/simplify`, and the checks above run again.
- [ ] If the step changes a data schema so that existing files would fail validation: `schemaVersion` bumped and a migration with a test added (required from v0.6.0, once real data exists).
- [ ] UI steps: the app was launched (`run` skill) and a screenshot taken in light and dark mode; keyboard focus checked.
- [ ] Docs, JSON Schemas, `AGENTS.md` and decision notes updated where the step changed them.
- [ ] A step that changes what a user notices adds a line under `[Unreleased]` in `CHANGELOG.md`, in the user's terms and true of the code in that PR; tooling goes under "For developers".
- [ ] Step ticked here in the PR; owner approved the merge.

### Milestone gate (every milestone)

A milestone closes only when all of these hold. Gate steps are listed at the end of each milestone.

1. Every acceptance criterion of that milestone in spec §17 is green in CI (or passes its manual check). A criterion that needs a cloud model and has no owner yes stays open under [Pending owner approvals](#pending-owner-approvals).
2. The milestone's E2E flows pass (Playwright for Electron + axe, Linux, Xvfb).
3. `/security-review` run, findings fixed. M0, M2, M4, M5 and M9 also run the `pr-review-toolkit` agents.
4. `examples/jane-doe/` covers the data this milestone added and still validates in CI (from M1 on).
5. **Release candidate:** the `release` skill asks the owner, then tags `v0.N.0-rc.1`; CI publishes a GitHub pre-release with the AppImage and deb.
6. **👤 Owner demo:** the agent writes a short numbered click-through checklist (≤ 10 steps, each "do X → you should see Y") and the owner runs it on that release candidate. A failed demo means fixes and a new `-rc.N`.
7. A demo note in `milestones.md`: what was built, what was measured, known gaps.
8. **Release:** the `release` skill asks again, then tags `v0.N.0` on the demoed commit (M0 → v0.1.0 … M8 → v0.9.0, M9 → v1.0.0).
9. Retro with Matt Pocock's `retro` skill; process changes go to the [Process log](#process-log).

### Test policy

| Layer | Approach | Gate |
| --- | --- | --- |
| `packages/core` | Strict TDD; fast-check for fingerprint, dedup, scoring, migrations, grounding, YAML round-trips | ≥ 80 % lines; 100 % of state-machine transitions |
| `packages/ai` | Strict TDD with `MockProvider` (never a real API in tests) | Runner paths: validation, retry, context check, budget, redaction, local-only block |
| `packages/render` | Render-model builders TDD; templates by visual regression (Typst PNG + pixelmatch) | Byte-identical PDFs across two runs |
| `NodePlatform` (main) | TDD on temporary folders and a local HTTP test server | Atomic write, lock, keychain mock, HTTP key injection, IPC sender checks, security baseline |
| UI | Testing Library only for logic-heavy components (RoundsChain, forms, diff viewer, review mode, Inbox keyboard) | — |
| E2E | Playwright `_electron` + axe on the test-fused build | Flows per milestone; spec §16 flow at M5 |
| Evals | `pnpm eval <skill>` (vitest-evals), run by hand; local model by default, cloud only 🔑 | Results stored in `evals/results/` for comparison |

### Tooling (agreed 2026-12-08)

| Tool | Scope | Used for |
| --- | --- | --- |
| `mattpocock-skills` (plugin) | project | `tdd`, `diagnosing-bugs`, `grill-with-docs`, `to-tickets` (writes steps into this file), `improve-codebase-architecture`, `codebase-design`, `retro` |
| `security-guidance` (plugin) | project, always on | Warns on risky edits (Electron baseline, key handling, untrusted postings) |
| `pr-review-toolkit` (plugin) | project, gates only | Tests, silent failures, type design, comments |
| `context7` (plugin) | project | Current docs for Electron, electron-vite, Base UI, TanStack, AI SDK, Vitest, Playwright |
| `typescript-lsp` (plugin) | project | Type-aware navigation |
| `frontend-design` (plugin) | project | Phase D and every UI step |
| `playwright` (plugin, MCP) | project | Driving the Vite renderer during UI work; screenshot checks together with the built-in `run` skill |
| Built-in `/code-review`, `/simplify`, `/security-review` | — | Per step / per gate. `/code-review ultra` once in M9: billed, and only the owner can start it 👤. Steps never use the plugin's `mattpocock-skills:code-review`. |
| `career-aid-step` (own skill) | `.claude/skills/` | Runs the step workflow and Definition of Done |
| `release` (own skill) | `.claude/skills/` | Version bump, CHANGELOG, release-candidate and final tags (asks before pushing any tag), checks of the release assets |

No other community skills (Matt Pocock's are the agreed exception). `typescript-lsp` needs `typescript-language-server` on `PATH` (installed globally with npm in P.1). The owner's own user-level skills `grill-me`, `grilling` and `skill-creator` in `~/.claude/skills/` stay; they are the only accepted duplicates of plugin skills. Plugins and project skills are committed in `.claude/settings.json` and `.claude/skills/`; personal settings stay in `.claude/settings.local.json` (gitignored from P.1 on).

---

## 2. Overview

| Phase | Goal | Tag | Target | Status |
| --- | --- | --- | --- | --- |
| [P](#p--preparation) | Tooling, project skills, this roadmap | — | Dec 2026 | ✓ done |
| [D](#d--design) | Design sheet, IA, wireframes, templates — approved before UI code | — | Dec 2026 | ✓ done |
| [M0](#m0--foundations) | Guards, monorepo, secure Electron shell, CI, UI shell, i18n, Linux releases, spikes S1–S7 | v0.1.0 | Jan 2027 | ✓ done |
| [M1](#m1--data-folder) | Data folder: safe writes, lock, backups, migrations, validation, Repair Center, locale presets, profiles | v0.2.0 | Feb 2027 | ◐ owner demo pending (M1.gate) |
| [M2](#m2--master-profile-and-ai-basics) | Master profile editor, providers, keychain, local AI, skill runner, CV import + review | v0.3.0 | Feb 2027 | ◐ in progress |
| [M3](#m3--cv-rendering) | Typst templates, themes, variant editor, readiness, CV library | v0.4.0 | Mar 2027 | ☐ |
| [M4](#m4--manual-job-intake-and-evaluation) | Add jobs, extraction, dedup, hard filters, evaluation, salary, Inbox | v0.5.0 | Mar 2027 | ☐ |
| [M5](#m5--applications-mvp-complete) | Applications, documents, tailoring, letters, snapshots, rounds, tracker — **MVP** | v0.6.0 | Apr 2027 | ☐ |
| [R1](#r1--real-use-checkpoint) | Two weeks of real use for the owner's own job search; fix findings | v0.6.x | Apr 2027 | ☐ |
| [M6](#m6--search-and-recommendations) | Scheduler, search sources, scheduled recommendations, watchlist, quotas | v0.7.0 | May 2027 | ☐ |
| [M7](#m7--process-support) | Reminders, calendar, contacts, interview prep, reflections, offers | v0.8.0 | May 2027 | ☐ |
| [M8](#m8--features-and-polish) | Statistics, dossier builder, remaining locale presets, translations, complete Jane Doe | v0.9.0 | May 2027 | ☐ |
| [M9](#m9--hardening-and-v10) | Audits, performance, security, all-OS builds, docs, cloud smoke pass, second real-use round, v1.0.0 | v1.0.0 | Jun 2027 | ☐ |

Targets are end-of-phase months, estimated on 2026-12-08 from the step sizes (S ≈ 0.2, M ≈ 0.5, L ≈ 1.5 agent-days) at about one agent-day per working day, with a break over Christmas and the real-use weeks counted in full. Each retro re-sets them, and a missed month is raised there.

Order rationale: guards before features (the repository is public); design before UI code; inside every milestone, core logic before UI (vertical slices). M0–M5 is the MVP the owner can use for a real search; M6–M8 add automation and polish; M9 makes it releasable.

---

## P — Preparation

- [x] **P.0** · M · Plan the delivery: grill rounds 1–2, visual direction board, this roadmap, decision 0012 — 2026-12-08, PR #1
- [x] **P.1** · S · Install the agreed tooling at project scope (`.claude/settings.json`): `mattpocock-skills`, `security-guidance`, `pr-review-toolkit`, `context7`, `typescript-lsp`, `frontend-design`, `playwright`. Install `typescript-language-server` globally (needed by `typescript-lsp`). Add `.claude/settings.local.json` to `.gitignore`. The owner's user-level skills in `~/.claude/skills/` stay. Check: a new session lists no duplicate skills except the owner's kept `grill-me`, `grilling` and `skill-creator`. — 2026-12-08, PR #2
- [x] **P.2** · S · Run `setup-matt-pocock-skills`: issue tracker = local Markdown (this file); domain docs = `docs/` (spec, decisions, glossary in spec §1). — 2026-12-08, PR #3
- [x] **P.3** · M · Write the `career-aid-step` project skill with `skill-creator`: the step workflow and Definition of Done above, the 🔑 rule, branch naming, the merge question. Test it on P.4 (dry run). — 2026-12-08, PR #4
- [x] **P.4** · S · Install local tools on the dev machine with an owner-run checklist 👤: pnpm 12 (via corepack), Typst CLI (the version pinned in the research report, decision 0006), gitleaks, smem (memory measurement in S1), GNOME Boxes (VMs for S3/S4), and one small Ollama model for smoke tests. Already installed (checked 2026-12-08): Node 24, typescript-language-server (P.1), Docker (for a local SearXNG in M4/M6), Ollama and gh. — 2026-12-08, PR #5

**Exit:** a fresh session starts with the right skills and can run `career-aid-step`.

---

## D — Design

All output lives in `docs/design/` (HTML and Markdown readable by coding agents, plus Typst sources, PDFs and images). Direction **B · Calm workspace** was chosen on 2026-12-08 from the [direction board](https://claude.ai/artifact/3yZycBSvRAxHDNqMWxwqox) (a private link only the owner can open; D.1 saves a copy): neutral greys, white rounded surfaces, pill badges, one muted indigo accent (`#4F5BD5`), Inter. Use `frontend-design` throughout.

- [x] **D.1** · S · `principles.md`: design brief and 5–7 principles (calm over busy; every number explained; status never by colour alone; keyboard-first; bilingual layouts that survive German word lengths; local-first trust cues such as the "Local only" badge). Also `direction.md`: the chosen direction with a screenshot of the board, the palette, type and radii, so the design doesn't depend on the private link. — 2026-12-08, PR #6
- [x] **D.2** · S · `persona.md`: Jane Doe, kept slim — MSc Computer Science student at a fictional Swiss university, lives in Lucerne, DE/EN, looking for 40–60 % working-student roles in software and data. Fictional employers, schools, `example.com` addresses and reserved phone ranges only. — 2026-12-08, PR #7
- [x] **D.3** · M · `information-architecture.md`: sidebar map (Home, Inbox, Tracker, Profile (master profile, criteria, writing style), CVs, Letters, Documents, Statistics, Settings + profile switcher), routes, the ~25-screen inventory (each: purpose, spec section, main actions, empty state), global elements (command palette, Repair Center entry, Local-only badge, profile accent stripe). The switcher changes data folders ("profiles" in spec §15), so pick labels that keep it apart from the master profile. The job list is the Inbox (spec §7), which also holds the "Find me …" search bar. — 2026-12-08, PR #8
- [x] **D.4** · L · `design-sheet.html`: tokens for light **and dark** (surfaces, text, borders, accent, focus ring), per-profile accent stripe palette, type scale, spacing, radii, elevation, motion; semantic colours for fit labels, readiness, application status, the six RoundsChain node states, dismiss/warning/error; a contrast table proving WCAG AA for every text/background pair. Exported as `tokens.json` for M0.8. — 2026-12-08, PR #9
- [x] **D.5** · M · `components.md`: inventory mapped to shadcn/ui on Base UI (`render` prop, never `asChild`), plus the custom ones — `RoundsChain` (full + mini), `FitBadge`, `ReadinessBadge`, `SalaryBar`, `DiffReview`, `PdfPreview`, `CoverageTable`, `WhatWillBeSent`, `CostLabel`/`PrivacyLabel`/`OpennessLabel`, `EmptyState`. — 2026-12-08, PR #10
- [x] **D.6** · L · Low-fi greyscale HTML wireframes (`wireframes/`) for: Welcome/first run · Onboarding AI setup · CV import review (split view) · Profile editor · Criteria wizard · Inbox · Job detail + evaluation · Application workspace · Tailoring diff review · Letter editor · Variant editor · CV library · Tracker board + table · Repair Center · Settings → AI · Documents + dossier builder. — 2026-12-09, PR #11
- [x] **D.7** · L · High-fi mock-ups in light and dark: Home, Variant editor, Tracker. These set the visual language; every other screen follows the components. — 2026-12-09, PR #12
- [x] **D.8** · M · CV and letter template sketches (`template-sketches.md`, plus Typst sources and their PDFs/PNGs): classic, sidebar, compact, letter (Swiss format, spec §11), with Jane Doe content. S2, M2.13 and M3.3 compile these sources. — 2026-12-09, PR #13
- [x] **D.9** · S · App icon: a simple monogram SVG plus the PNG/ICO/ICNS sizes electron-builder needs, in `docs/design/icon/` (M0.11 copies them to `apps/desktop/build/`). — 2026-12-09, PR #14
- [x] **D.10** · S · `voice-and-copy.md`: UI tone in DE and EN, Swiss orthography (ss, never ß, in de-CH), terms list (Pensum, Arbeitszeugnis, Notenauszug …), error-message pattern ("what happened, what you can do"). — 2026-12-09, PR #15
- [x] **D.gate** · S · 👤 Owner reviews the design sheet, wireframes and hi-fi screens (a canvas link plus a short checklist). Changes are folded in before M0.8. — 2026-12-09, PR #16

**Exit:** the owner has approved the design sheet and wireframes.

---

## M0 — Foundations

Spec §3, §16, §17 M0. 🔒

### Guards and scaffold

- [x] **M0.1** · M · Repository basics: `AGENTS.md` (< 200 lines: Electron 45 baseline, TS 6, ESLint flat config, pnpm settings, Base UI `render` prop, TanStack Table v9, provider instances never bare model strings, the agent traps of decision 0008, the 🔑 rule, the real-data rule from R1), `CLAUDE.md` importing it, `.gitignore` per §16, `README.md` skeleton, `CONTRIBUTING.md` (licence headers, Conventional Commits), `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md`, `docs/milestones.md`. — 2026-12-09, PR #18
- [x] **M0.2** · M · Monorepo: pnpm 12 workspaces and catalogs, Node 24, TypeScript 6 project references, ESLint 10 flat + typescript-eslint + Prettier + react-hooks + jsx-a11y, knip, Vitest `projects` (not the deprecated workspace file) with v8 coverage, fast-check; empty `packages/core`, `packages/ai`, `packages/render` with one passing test each; root scripts `dev`, `build`, `typecheck`, `lint`, `knip`, `test`, `e2e`, `eval`. — 2026-12-09, PR #19
- [x] **M0.3** · M · Privacy guard (TDD): `scripts/privacy-guard.ts` blocks a staged `career-aid.json` outside allowed paths, PDF/DOCX/images outside the folders spec §16 allows (including `docs/design/`, `docs/images/` and `apps/desktop/build/`), emails/phones outside reserved ranges, and secrets; lefthook pre-commit + commit-msg (commitlint); Claude Code PreToolUse hook running the same guard. Acceptance: a test commit with a PDF outside `examples/` and a fake API key is blocked (spec §17 M0). — 2026-12-09, PR #20
- [x] **M0.4** · L · Electron shell (electron-vite): `app://` protocol, strict CSP, `sandbox` + `contextIsolation`, no `nodeIntegration`, deny permissions/navigation/new windows, single-instance lock, release fuses (`RunAsNode` off etc.), a separate E2E build with `EnableNodeCliInspectArguments`. A Vitest test asserts the whole baseline (§3 Electron security baseline). — 2026-12-09, PR #21
- [x] **M0.5** · M · Typed IPC: electron-trpc router in main, preload exposing only the link, every input Zod-validated, sender check rejecting anything but the app's own pages; a query, a mutation and a subscription (streamed ticks with cancel) as examples with tests. — 2026-12-09, PR #22
- [x] **M0.6** · M · CI (GitHub Actions): lint, typecheck, knip, unit tests on Linux, macOS and Windows; privacy guard; gitleaks binary; licence allowlist check (`pnpm licenses list` vs decision 0007); OSV-Scanner; design check (`node docs/design/build-design-sheet.mjs --check`, plus a regenerate-and-diff so `design-sheet.html` and `tokens.css` stay in sync with `tokens.json`); Dependabot with an `electron` group and a cooldown (pnpm minimum release age). Must be green. — 2026-12-09, PR #23
- [x] **M0.7** · M · E2E harness: Playwright `_electron` on the test-fused build, `xvfb-run` + `dbus-run-session` with an in-memory secret store, axe checks; one smoke test (window opens, sidebar visible, no axe violations) running in CI. — 2026-12-09, PR #27

### UI foundation

- [x] **M0.8a** · M · Design system in code: Tailwind theme generated from `tokens.json` (D.4) into `styles/tokens.css`, checked by `pnpm design-check`; shadcn/ui on Base UI (Button, Badge, Tooltip, Dialog, Input, Separator, Skeleton, `cmdk` Command, theme switch); bundled Inter, Lucide; light/dark/system; a dev-only kitchen-sink page showing every component and token (stripped from production builds, checked by E2E). Split from M0.8 (decision 0022). — 2026-12-09, PR #28
- [x] **M0.8b** · M · App shell: sidebar, profile accent stripe, "Local only" badge slot, basic `cmdk` palette; TanStack Router routes for every nav item with designed empty states, the kitchen sink as the `/dev/kitchen-sink` route; TanStack Query with `networkMode: 'always'`; the E2E smoke test also checks that the sidebar is visible (moved from M0.7). — 2026-12-09, PR #30
- [x] **M0.9** · M · i18n: i18next + react-i18next + i18next-cli, DE and EN, typed keys, extraction, lint rules banning hard-coded UI strings and "ß" in the German UI file (D.10), language switcher in the shell. — 2026-12-09, PR #31
- [x] **M0.10** · S · `examples/jane-doe/` skeleton: manifest and empty layout matching spec §4 (filled in M1–M8); validated in CI once M1 lands. — 2026-12-09, PR #33

### Releases

- [x] **M0.11** · M · Linux release pipeline: Typst binary downloaded and checksummed into `resources/` in CI (never committed); app icons from D.9 copied to `apps/desktop/build/`; electron-builder AppImage (static runtime) and deb with AppArmor profile; pushing a `v*` tag builds them and publishes a GitHub pre-release with `SHA256SUMS`. Write the `release` project skill (version bump, CHANGELOG, `-rc.N` and final tags, verify the release assets); it asks the owner before pushing any tag. — 2026-12-09, PR #34

### Spikes

Results go to `milestones.md`; a failed spike is raised with the owner before M1. Spikes are throwaway, so they use a lighter Definition of Done: results and numbers recorded in `milestones.md`; spike code under `spikes/<id>/`, excluded from the build, lint, knip and coverage; real postings and other third-party content kept outside the repository; the owner approves the merge.

- [x] **M0.12** · M · **S1** Linux smoke and footprint on the owner's machine (Ubuntu GNOME, Wayland, AMD iGPU): Base UI dialogs, 3,000-row virtual list, CodeMirror with German dead keys, a react-pdf page, a Recharts chart; idle memory after 10 min (`smem`); installer sizes. 👤 — 2026-12-09, PR #35
- [x] **M0.13** · M · **S2** Typst CLI: a 2-page Jane Doe CV (from D.8) compiled 20× cold to PDF and per-page SVG/PNG; byte-identical output; preview latency against the 300 ms debounce; page images a local vision model can read. — 2026-12-09, PR #36
- [x] **M0.14** · M · **S3** Keychain: `@napi-rs/keyring` on GNOME (host), KDE and a window manager without Secret Service (VMs); macOS and Windows via CI runners only. Clear message per error code, no silent fallback. 👤 — 2026-12-09, PR #37
- [x] **M0.14a** · S · Fix the flaky E2E test "the theme follows the OS until a choice is made" (`apps/desktop/e2e/design-system.e2e.ts`): it failed 2 of 3 runs on PR #37 on GitHub's ubuntu-26.04 image 20261207 (dark scheme not applied within 5 s after `emulateMedia`), while main and local runs passed. Find the cause (renderer listener vs. emulation timing) with `diagnosing-bugs`, fix the app or the test, and prove it with 10 consecutive green CI runs. — 2026-12-10, PR #39
- [x] **M0.15** · M · **S4** OS integration: AppImage on the owner's Ubuntu 26.04 host and a Fedora VM, deb with AppArmor (and the README's AppImage profile), rpm added to the release build (decision 0025), tray on GNOME with/without AppIndicator and on KDE, autostart minimised, notifications, opt-in update notice against GitHub Releases. 👤 — 2026-12-10, PR #40
- [x] **M0.15a** · S · The window never appears where Chromium doesn't paint a hidden window (found in S4 on the Fedora 45 KDE VM, software rendering): show it at `ready-to-show` or after 3 s at the latest, through a small tested helper that logs when the timeout path was taken. Proof: the AppImage and the rpm open their window in that VM without a second launch. 👤 — 2026-12-10, PR #42
- [x] **M0.16** · M · **S5** AI streaming and capture: `streamText` through a tRPC subscription with cancel using **Ollama** (`num_ctx` per call, JSON-schema output, what Ollama / llama.cpp / LM Studio report about a model); capture three public postings with `outerHTML` + `printToPDF`; Readability on linkedom over ~30 saved postings (kept outside the repository; only counts and rates are recorded); JSON-LD hit rate. 🔑 Anthropic and Gemini streaming only with the owner's yes. — 2026-12-10, PR #43
- [x] **M0.17** · S · **S6** Data scale and CI: a Jane Doe folder scaled to 500 jobs opens (parse, validate, MiniSearch) in < 2 s; Playwright E2E green on GitHub Actions. — 2026-12-10, PR #44
- [x] **M0.18** · L · **S7** Local model quality: throwaway prompts for `profile-extract`, `job-extract`, `job-evaluate`, `letter-write` against 2–3 open-licence Ollama models that fit 30 GB RAM; quality and seconds per call; pick the recommended model and record the import accuracy floor used in M2. Includes a vision check of Typst page images (`spikes/s2/run.mjs vision`) with at least one larger vision model, since `gemma4:e2b` failed it in S2. — 2026-12-11, PR #46

### Gate

- [x] **M0.gate-a** · M · Gate review fixes, split from M0.gate: `/security-review` and the `pr-review-toolkit` agents over the whole M0 code. Fixed: the Claude hook fails closed and sees through `bash -c`, `eval`, git aliases and `GIT_CONFIG_*`; the privacy guard reads UTF-16 and blocks unknown binaries; startup and page-load failures explain and quit; `app://`, IPC and renderer logs keep codes and classes; E2E proof of the running baseline (windows, navigation, permissions, CSP, sandbox refusal); E2E fuses checked in CI. Spec §17 M0 criteria checked. 🔒 — 2026-12-12, PR #47
- [x] **M0.gate** · M · Release part of the gate (the review is M0.gate-a) · tag v0.1.0-rc.1 · 👤 demo: install the v0.1.0-rc.1 AppImage, open the empty shell, switch language and theme, see the kitchen sink in a dev build · demo note · tag v0.1.0 · retro. — 2026-12-12, PR #51

---

## M1 — Data folder

Spec §4, §5, §15 (profiles, locale presets), §17 M1. 🔒

- [x] **M1.0** · S · Error reporting and IPC schema hardening, deferred from the M0 gate review: renderer errors (window `error`, `unhandledrejection`, router errors) forwarded to the main log by code and class, with a translated error screen on the root route; the procedure builder refuses non-strict nested objects and records; output schemas for procedures; a test proving the i18n lint fails on a hard-coded string and a missing key; a timeout on the Typst download; a one-time warning when the theme or language choice can't be saved; the Claude hook runs the guard in the repository a commit targets (`git -C dir`, `cd dir && git commit`), not only in its own folder. 🔒 — 2026-12-12, PR #52
- [x] **M1.0a** · S · Button states, found in the M0 demo: in light mode the secondary button must stand out from the ghost button on both the page and a card (today the secondary fill `#f4f4f5` almost equals the page background `#f6f6f7`); every button variant gets a visible pressed state in light and dark, not only the 1 px shift. Change `docs/design/tokens.json` (never the CSS); a pressed state that needs `components/ui/button.tsx` changed beyond the CLI output gets a decision note first. `pnpm design-check` gains a "surface" pair kind: component fills (at least `secondary`) against `ui.background` and `ui.card` in both themes, with a minimum ratio chosen and recorded here (**1.15:1**, agreed 2026-12-12: WCAG sets no number for fills, and 1.15:1 keeps a button visible without heavy grey); it fails before the token fix and passes after. Kitchen sink and design docs updated; screenshots in light and dark, keyboard focus checked. — 2026-12-12, PR #53
- [x] **M1.0b** · S · Ghost hover, found in M1.0a: the ghost button's hover fill (`ui.muted`, also `ui.accent`, `#f4f4f5` in light) is 1.02:1 on the page, so hovering a ghost button barely shows. Add `muted` and `accent` to the surface pairs in `pnpm design-check` (1.15:1 against `ui.background` and `ui.card`) and fix the light tokens; `muted` is also the fill for neutral badges, disabled fields and code, so check those text pairs and the kitchen sink in light and dark. Also check the pressed state: lay `extra.pressed-overlay` over each button fill in the check and test the result against the rest fill (surface) and the label (text). — 2026-12-12, PR #54
- [x] **M1.0c** · S · Destructive button states, found in M1.0b: its fill is a tint (`destructive/10`, `/20` in dark) over the surface, so `pnpm design-check` doesn't yet test it. Add the tinted rest, hover and pressed fills (tint, then `extra.pressed-overlay`, over page, card and popover) as surface pairs, and the `destructive` label on each as a text pair; fix the tokens if any fail. From the M1.0b review, in the same check: the dialog footer is `muted/50` over the popover, where a hovered ghost or outline button reaches only 1.12:1 (light) and 1.09:1 (dark); the dark outline button (`input/30`, hover `input/50`) has no pairs yet; and in light the `border` almost matches a `muted` fill (1.02:1), so a hovered outline button loses its edge. — 2026-12-12, PR #55
- [x] **M1.1** · M · Shared types and manifest schema: ULID ids, ISO dates (month precision), `I18nText`, `Provenance`, `Visibility`, `career-aid.json`; JSON Schema generation into `docs/schema/`. — 2026-12-12, PR #56
- [x] **M1.2** · L · All §5 schemas in `packages/core/schema` (profile, criteria, job, evaluation, application, CV variant, theme, letter, document, contact, saved searches, watchlist, run log, usage line); YAML round-trip property tests; schema docs generated. — 2026-12-13, PR #57
- [x] **M1.3** · M · `Platform` interface, `InMemoryPlatform`, and `NodePlatform` file I/O: atomic write (temp + fsync + rename + parent fsync; Windows `EPERM`/`EBUSY` retry), read, list, path safety (no traversal outside the data folder). — 2026-12-13, PR #59
- [x] **M1.4** · M · Lock: exclusive `.lock` with pid/host/start time, stale-lock detection and clearing with a log entry, read-only mode with the reason shown. — 2026-12-13, PR #60
- [x] **M1.5** · M · Repository layer: typed read/write per file kind, layout creation, the "refuse inside the app's source tree or install dir" rule, warning for a git repo with a remote. — 2026-12-13, PR #61
- [x] **M1.6a** · L · Zip backups (split from M1.6 on 2026-12-13, decision 0032): binary file I/O, daily zips with fflate in `.backups/` (14 daily + 4 weekly, the newest 5 pre-migration and pre-restore zips kept apart), restore per file and whole folder, `backupNow` before migrations and restores. 🔒 — 2026-12-15, PR #62
- [x] **M1.6b** · L · Version history: system `git` with fixed argument lists through `Platform`, local repository without a remote, `.gitignore`, commits debounced to one a minute with readable messages, history per file and restore from a commit; with history on, the backup before migrations and restores is a commit. 🔒 — 2026-12-15, PR #64
- [x] **M1.7** · M · Migration framework: ordered migrations, backup before migrating (M1.6a), a sample v1 → v2 migration with tests; newer version → read-only + "update the app". — 2026-12-18, PR #65
- [x] **M1.8** · M · In-memory index: typed maps and a MiniSearch index built from validated files. Scale test: 500 jobs < 2 s. — 2026-12-18, PR #68
- [x] **M1.9a** · L · Validation on open, steps 1–4, 6 and 7 (split from M1.9 on 2026-12-19, decision 0036): manifest (offer to recreate it when the layout is recognisable), lock right after the manifest check (stale locks cleared), version (migrations from M1.7; newer → read-only), structure, file validation with quarantine + `reason.json` (never delete), index build (M1.8); a held lock checks without writing. 🔒 — 2026-12-19, PR #69
- [x] **M1.9b** · M · Validation on open, step 5: reference checks with suggested fixes (application whose job is missing, variant pointing to a deleted profile item, snapshot with missing files or a changed hash, file `id` differing from its folder), with `DataFolder.sha256` (decision 0037). 🔒 — 2026-12-19, PR #70
- [x] **M1.10** · M · Watcher (chokidar): ignores own writes by hash, temp files, `.lock`, `.git/`, `.backups/`, `.quarantine/`; external edits are revalidated and reindexed. — 2026-12-19, PR #71
- [x] **M1.11** · M · App config in the OS config dir (known folders, display name, last opened); sync-folder detection (iCloud, Dropbox, OneDrive, Google Drive) with a one-time note; conflict-copy detection into the Repair Center. — 2026-12-19, PR #72
- [x] **M1.12** · M · Locale presets: the preset mechanism with `de-CH` (default) and `en-international`, and `Intl` formatting helpers; the manifest's `locale` picks the preset. M8.3 adds the other three. — 2026-12-19, PR #73
- [x] **M1.13** · M · The ten corruption fixtures in `tests/fixtures/` (missing manifest, invalid YAML, wrong field type, newer/older `schemaVersion`, missing directory, dangling reference, tampered snapshot, stale lock, sync conflict copy), each with a test of its expected outcome. No test deletes or overwrites user data. — 2026-12-19, PR #74
- [x] **M1.14a** · M · Workspace session (split from M1.14 on 2026-12-19, decision 0041): one open folder in the main process; `workspace.*` procedures for state, create, open, try the example data (temp copy of Jane Doe), recreate manifest, take over and close, with the folder picker in the main process; the lock taken on open, a held lock read-only with its reason and `takeOver()`, a cleared stale lock logged (decision 0030); recorded in the app config, daily backup or history on open; the last folder reopened at start; history flushed, lock released and demo copy removed on quit. 🔒 — 2026-12-19, PR #75
- [x] **M1.14b** · M · First-run UI: `/welcome` outside the shell (UI language, Create / Open / Try with example data), routes guarded while no folder is open, refusals and warnings inline under their choice, Recreate and Take over offered there; banners for read-only (lock held, newer format: "update the app") with **Take over**, and for the demo with **Create your own workspace**; the line about a last folder that didn't open; E2E: create, refuse a repo path, open the demo. — 2026-12-19, PR #76
- [x] **M1.15a** · M · Apply suggested fixes (added on 2026-12-19, decision 0037), in core: `restore-file` from a backup or the version history, `remove-reference` from a CV variant, `set-id` to the folder or file name; each re-reads the file first and writes under the lock. 🔒 — 2026-12-23, PR #78
- [x] **M1.15b** · M · Repair service (split from M1.15 on 2026-12-23, decision 0043), in core and IPC: the session keeps the open's issues (quarantined files kept until resolved), each with an id and its allowed actions; `repair.*` procedures take an issue id, never a path: list, apply the suggested fix, restore sources, restore, revalidate one or all (the folder checked again under the lock it holds), discard after confirmation (a conflict copy moved to the quarantine), open in the system editor and show in the file manager (main process, inside the folder only). 🔒 — 2026-12-23, PR #79
- [x] **M1.15c** · M · Repair Center UI: each issue with what is wrong, the file, and its actions (open in system editor, restore from backup, revalidate, accept suggested fix, discard after explicit confirmation); sidebar item with the count while issues exist; the rest of the app stays usable. E2E: open a corrupted fixture → Repair Center → fix an issue. — 2026-12-23, PR #80
- [x] **M1.16a** · M · Workspaces in core and IPC (split from M1.16 on 2026-12-23, decision 0044): the known folders with their accent colour (app config, picked automatically), switch to a known folder (the current one stays open until the next has opened), forget a folder (never its files; not the open one); the watcher started after each open and closed before the lock goes, its updates kept in the Repair Center's findings, `reopen-needed` checking the folder again; the one-time sync note in the state until dismissed; a `workspace.changes` subscription with signals only. 🔒 — 2026-12-23, PR #81
- [x] **M1.16b** · M · Workspaces UI: the switcher menu in the sidebar (known workspaces, Open another folder…, Create a new workspace…, Manage workspaces), a progress state while switching, window title `<name> — career-aid` from the page title, accent stripe on the switcher and the window's top edge, the sync note banner, a minimal Settings → Workspaces page (switch, forget, show in file manager); the renderer reloads on `workspace.changes`. E2E: switch between two workspaces, the first one's lock released. — 2026-12-23, PR #82
- [x] **M1.17** · S · Jane Doe grows: manifest, profile and criteria filled; folder validated in CI. — 2026-12-23, PR #83
- [x] **M1.gate-a** · M · Agent part of the gate, split from M1.gate on 2026-12-24 because the owner had no time for the demo: spec §17 M1 criteria mapped to their tests and E2E flows; all 43 E2E tests pass (create folder, refuse repo path, open demo, corrupted fixture → Repair Center, switch workspaces); CI on `main`, red since #82, fixed (the known list now waits for the folder just opened, PR #84); `/security-review` over `v0.1.0..main` found nothing to fix; `examples/jane-doe/` validates in CI; `v0.2.0-rc.1` tagged (PR #85), published and verified. 🔒 — 2026-12-24, PR #87
- [ ] **M1.gate** · S · 👤 Owner part of the gate, **deferred by the owner on 2026-12-24**: it doesn't block the M2 steps, but it must be done before M2.gate. Run the v0.2.0-rc.1 demo checklist in `milestones.md` (M1 demo note) · finish the demo note · tag `v0.2.0` · retro. `main` has moved on since the candidate, so `v0.2.0` is cut from a `release/v0.2` branch off the demoed commit `c0aaaa7` (only the version and the CHANGELOG change; the tag goes on that branch), and the CHANGELOG change is then merged back into `main`. A failed demo step means a fix on `main`, then a new candidate from it.

---

## M2 — Master profile and AI basics

Spec §6, §14, §15 (AI settings), §17 M2. 🔒

### Profile

- [x] **M2.0** · S · Time budgets under load, found in M1.gate-a: `pnpm test` fails locally on the 500-job scale test (`packages/core/src/data-index/scale.test.ts`, M1.8), 2.6–3.3 s against its 2 s budget, because all 83 test files run in parallel on the dev machine; alone it takes 0.8 s, and CI passes. Make the budget measure the code, not the machine's load (for example, timed tests in their own Vitest project that runs after the others without file parallelism), so `pnpm test` is clean locally again; keep the 2 s check meaningful in CI. — 2026-12-24, PR #88
- [x] **M2.1** · M · Profile service: CRUD per section, reorder, duplicate, bullet library, skill evidence links, visibility, verified flags; change events that later mark CV variants `changedSinceApproval`. — 2026-12-25, PR #90
- [x] **M2.2** · L · Profile editor part 1: section pages with list/detail, React Hook Form + Zod, DE/EN tabs per text field, drag to reorder (dnd-kit); experience, education, projects. — 2026-12-25, PR #91
- [x] **M2.3** · L · Profile editor part 2: skills (evidence picker, "no evidence linked" hint), languages, certificates, awards, volunteering, publications, references, interests, links, person; completeness hints; "Unverified" dashed style everywhere. — 2026-12-25, PR #92
- [x] **M2.4** · M · Criteria wizard (station/town as commute origin, workload range with the strong-fit ceiling `strongFitMaxPercent` (decision 0015), remote, languages, seniority, salary floor, start date, free text, weights) and writing-style input. — 2026-12-27, PR #93
- [ ] **M2.5** · M · JSON Resume import; public profile export (`portfolio` items only; never phone, address, birth date, nationality, permit, references, private items — unit test).

### AI plumbing

- [ ] **M2.6** · M · Keychain service: `@napi-rs/keyring` (service `career-aid`, accounts per §14), probe only when needed, clear refusal messages, opt-in `CAREER_AID_KEY_<PROVIDER>` env vars; keys never reach the renderer after entry. Apply S3's findings (`milestones.md`): Linux store pinned to the Secret Service, the probe reads the real key (a sentinel can't see a locked keyring), errors mapped by message, keys over 1,280 characters refused, keychain never awaited on the startup path; check that the packaged AppImage and deb load the addon. The CI E2E job gets an in-memory secret store (GNOME Keyring in the D-Bus session, moved from M0.7) and an E2E test that stores and reads a fake key.
- [ ] **M2.7** · L · Main-process HTTP layer: per-provider key-injecting `fetch` (base-URL match, HTTPS or loopback only), retries with backoff on 429/5xx, cancellation, local/cloud classification (loopback or "This is my own machine"; Ollama `-cloud` tags count as cloud), **Keep my data on this device** blocking every cloud call (unit test).
- [ ] **M2.8** · L · Provider adapters on the AI SDK: Anthropic, OpenAI, Gemini, Mistral, OpenRouter, Ollama (`ai-sdk-ollama`, `num_ctx` per call), OpenAI-compatible (llama.cpp, LM Studio, custom); `MockProvider` replaying fixtures; capabilities per model; bundled models.dev snapshot, price table with `retrievedAt`, suggested models per tier. Tested with mocks and Ollama only.
- [ ] **M2.9** · M · Local runtime detection (Ollama, llama.cpp server, LM Studio), capabilities and context length from the runtime, one-click Ollama download of the recommended model (from S7) with size and progress, Hugging Face GGUF search filtered by memory and pulled as `hf.co/…` (decision 0015), install guide when none is found.
- [ ] **M2.10** · L · Skill runner: `SKILL.md` frontmatter, strict `{{input}}` renderer (output never re-rendered), input builder (verified, non-private items only — unit test), context-size check, structured output validation + one retry, redaction markers for cloud only, usage log `usage/<yyyy-mm>.jsonl`, monthly budget (warn 80 %, block scheduled runs at 100 %), user skill overrides from the data folder.
- [ ] **M2.11** · L · AI settings + onboarding AI step: local runtimes first, then providers by cost, each with cost/privacy/openness labels and check dates; no preselection; key entry + test call; **primary and backup model** pickers with a Local | Cloud switch (decision 0015), tiers and per-skill overrides under Advanced; backup switching in the runner (automatic within local or within cloud, asks before local → cloud; unit tests); the local-only switch with its replacement flow; "AI disabled because …" states.

### Import and review

- [ ] **M2.12** · M · Typst runner in `NodePlatform`: find the bundled CLI (dev and packaged), run it with `execFile` (`--ignore-system-fonts`, bundled fonts via `--font-path`, `SOURCE_DATE_EPOCH`), PDF/PNG/SVG output, and PDF pages to PNG via `image(..., page: n)` (decision 0006); tests on temporary folders. Templates follow in M3.
- [ ] **M2.13** · L · CV import: `profile-extract` skill (copy, never infer; page/text spans), PDF to model when supported, else unpdf text + page images from the Typst runner (M2.12); original copied to `documents/` tagged `original-import`; all items unverified. Fictional `examples/jane-doe-cv.pdf` (built with Typst from D.8). `evals/profile-extract` with field-level accuracy; meets the S7 floor with the local model. 🔑 the ≥ 90 % cloud-model check.
- [ ] **M2.14** · L · Review screen: PDF page images (zoomable) next to extracted items, highlight on click, Confirm / Edit / Delete, progress bar, "Confirm all in section" with the one-time question.
- [ ] **M2.15** · M · `profile-translate` (marks `ai-translation`, unverified) and the "What will be sent" view on every AI action.
- [ ] **M2.16** · M · Onboarding wired end to end (folder → AI → profile source → review → criteria → writing style → done; the first-CV step follows in M3.11).
- [ ] **M2.gate** · M · Spec §17 M2 criteria (cloud accuracy 🔑) · E2E: onboarding with a mocked import, verify items, unverified blocked from generation · `/security-review` + `pr-review-toolkit` · 👤 demo with Ollama · tag v0.3.0 · retro.

---

## M3 — CV rendering

Spec §10, §17 M3. 🔒

- [ ] **M3.1** · M · Render-model builder (pure JSON: resolved, language-specific text, no ids) and `docs/templates.md`.
- [ ] **M3.2** · M · Render pipeline on the Typst runner from M2.12: render model → `model.json` → PDF/PNG/SVG, `SOURCE_DATE_EPOCH` from the variant's `updatedAt`, bundled OFL fonts listed in `THIRD_PARTY_NOTICES.md`; < 1 s per Jane Doe render; byte-identical across two runs.
- [ ] **M3.3** · M · `classic` template from D.8 and the visual regression harness (Typst PNG + pixelmatch, stored images under `tests/fixtures/visual/`).
- [ ] **M3.4** · L · `sidebar` and `compact` templates; shared letter header so CV and letter match; selectable text, standard headings, PDF metadata.
- [ ] **M3.5** · M · Theme service, workspace default theme (`defaultThemeId`, decision 0015) and theme editor (template, accent, font, size, margins, photo, personal details, date format, section order, max pages) with live preview. Choosing the person's photo (`person.photo`, a file in the workspace) comes here too: M2.3 left it out (decision 0047).
- [ ] **M3.6** · L · Variant service: section/item/bullet selection, local overrides, save-to-master, readiness rules (AI change → Generated; user edit after approval → "Edited after approval"; master change → "Master profile changed" with what changed), unverified items blocked.
- [ ] **M3.7** · L · Variant editor UI: profile tree with checkboxes and drag, override dots, live preview (300 ms debounce, latency recorded), page count and overflow warning, language toggle with missing translations, theme picker.
- [ ] **M3.8** · M · Review mode: rendered section by section, Mark as read, Needs work notes, Thumbs up only when all read, one-click re-approval of changed sections.
- [ ] **M3.9** · M · CV library page: thumbnails, readiness, flags, filters, duplicate/rename/download/delete rules.
- [ ] **M3.10** · S · User templates in `cv/templates/` with the Typst error shown and classic as fallback.
- [ ] **M3.11** · S · Onboarding step 7: pick a theme, generate the "General" variant.
- [ ] **M3.gate** · M · Spec §17 M3 criteria · visual regression for all templates in CI · E2E: create variant, edit, review, approve · `/security-review` · 👤 demo · tag v0.4.0 · retro.

---

## M4 — Manual job intake and evaluation

Spec §7 (channel C, dedup, fair use, Inbox), §8, §14 (search path, untrusted input), §17 M4. 🔒

- [ ] **M4.1** · M · Job service and fingerprint normalisation (legal suffixes, gender markers, workload text, punctuation) with property tests.
- [ ] **M4.2** · M · Fetcher: browser UA for manual fetches, `career-aid` UA token + robots.txt for automated ones, 1 request/second/host, tests against a local server.
- [ ] **M4.3** · L · Extraction pipeline: schema.org `JobPosting` JSON-LD, ATS feed adapters (Greenhouse, Lever, Ashby, Personio, Recruitee) as disableable modules, linkedom + Readability + turndown → `posting/text.md`; DOMPurify for display. Fixtures served by a local test server.
- [ ] **M4.4** · M · `job-extract` and `job-extract-image` skills; direct input UI for link, text, image(s) and mixed notes.
- [ ] **M4.5** · M · Capture window: own in-memory session, no preload, deny permissions/downloads/new windows/non-http(s) navigation; HTML read from an isolated world, `printToPDF`; fetch-failure fallbacks (paste text, drop screenshot, open capture window).
- [ ] **M4.6** · M · Dedup: exact fingerprint, fuzzy (trigram ≥ 0.8, same/nearby city) with `job-dedup-judge`, "Possible duplicate of …" with Merge / Keep separate; labelled-pair tests + `evals/job-dedup`.
- [ ] **M4.7** · L · Hard filters (workload, commute, seniority, language, freshness, deadline, exclusions, eligibility) with pass/fail/unknown; commute via transport.opendata.ch (CH) and Transitous (elsewhere) with cache and attribution, model estimate marked "estimate". Languages come from the master profile, and an unset criterion gives unknown (decision 0048). Also suggest stops while typing the commute origin on the criteria page, left out of M2.4.
- [ ] **M4.8** · L · `job-evaluate`: soft dimensions with evidence, weighted `fitScore` capped at 40 on a failed filter, labels, requirements coverage table, pros/cons/gaps, staleness by profile/criteria hash.
- [ ] **M4.9** · L · `SearchSource` interface with a **SearXNG** adapter (local container for development: free, no account), `research-queries`, untrusted `sources` passed to skills; `salary-estimate` with sources or "insufficient data" (validator unit test: never a bare number), Salarium as link + user-entered figure.
- [ ] **M4.9a** · L · Company records (decision 0015): `companies/<id>/company.yaml`, matching by name and aliases, facts from posting, company website and Wikidata with source and `retrievedAt`, logo file, fast-tier summary from those sources only, "unknown" when unstated; tests against a local server and Wikidata fixtures.
- [ ] **M4.10** · L · Inbox (sorted by fit, salary column, filters, J/K/S/D/Enter, dismiss reasons 1–9) and job detail in the order of decision 0015: company header, at a glance, your criteria, required and preferred requirements, posting, then fit details and salary card.
- [ ] **M4.11** · S · Architecture checkpoint: `improve-codebase-architecture` across the code so far; agreed refactors become steps here.
- [ ] **M4.gate** · M · Spec §17 M4 criteria · E2E: add job by text, evaluate (mock), dismiss with reason · `/security-review` + `pr-review-toolkit` · 👤 demo with real public postings and Ollama · tag v0.5.0 · retro.

---

## M5 — Applications (MVP complete)

Spec §9, §10 (reuse, tailoring), §11, §12 (tracker, home), §13, §14 (grounding), §17 M5. 🔒

- [ ] **M5.1** · M · Application service and status state machine: every legal transition and every illegal one tested (100 %), `statusHistory` with `auto` flag.
- [ ] **M5.2** · M · Start application: job → `applying`, posting archive (HTML without scripts, PDF, images, optional MHTML), process suggestion (planned rounds or one "?"), deadline reminders (data only; notifications in M7).
- [ ] **M5.3** · L · Documents library: upload, hash, page count, `document-classify`, preview, metadata, tags, `sensitive` handling, expiry; downloads with the naming pattern, multi-download zip; type, page count and size per file. Also link certificates, languages and transcripts in the profile to their document (`documentId`, `certificateDocId`, `transcriptDocumentId`), left out of M2.3 (decision 0047).
- [ ] **M5.4** · M · Requirements checklist: sources (posting, defaults, user), `requirements-check`, matching against documents and profile, needs-update recency logic, gaps and eligibility notes, blocking items on top.
- [ ] **M5.5** · M · Reuse before create: `cv-variant-match` ranking, "covers 7/9 — missing …", Use as is / Tailor a copy / Create from master; a dropdown of every variant with the recommended one preselected (decision 0015).
- [ ] **M5.6** · M · Grounding check (pure, property tests): source ids exist and are verified; numbers, dates, organisations, degrees and technologies traceable; violations listed; Thumbs up blocked until resolved; "I confirm this is true" → offer to add to master.
- [ ] **M5.7** · L · `cv-tailor` with a CV brief first (sections, items per section, page limit, language, length; decision 0015), result in three panels (master profile mapping, coverage, preview); output as a diff against the source with one-line reasons, accept/reject per change, coverage report, page limit respected, checked by the grounding check (M5.6); `evals/cv-tailor` (no grounding violations, coverage ≥ base).
- [ ] **M5.8** · L · `letter-write` and the letter editor: CodeMirror Markdown, live PDF, AI on a selection with suggestions to accept or reject (decision 0015), Swiss letter format for de-CH, attachments line from the checklist, banned clichés per language with one regeneration.
- [ ] **M5.9** · M · `message-write` for every type in §11 including `form-answer` (question and character limit, several per application), versions and comparison, Regenerate with instruction, Copy / Copy subject / `mailto:`, mark as sent; "Write…" entries in the command palette.
- [ ] **M5.10** · M · Submission snapshot: copies, SHA-256 per file, read-only on disk, tamper detection in the Repair Center, "CV changed since you applied".
- [ ] **M5.11** · L · `RoundsChain` (full and mini) with every node state and the "?" rules; round side panel (date, duration, place/link, interviewers, attachments) with .ics export; failed round → rejected after confirmation.
- [ ] **M5.12** · M · Preparation workspace tabs and top bar (status, deadline countdown, fit, next action).
- [ ] **M5.13** · L · Tracker: board (drag runs the state machine, illegal moves refused with the reason) and table (TanStack Table v9), search across jobs, applications, notes, contacts.
- [ ] **M5.14** · M · Home screen (Today, New, Waiting, Needs attention) as approved in D.7.
- [ ] **M5.15** · M · The full spec §16 E2E flow: onboarding with a mocked import → add job by text → start application → tailor → approve → submit (snapshot read-only) → round passed (new "?") → round failed (rejected) → switch profile.
- [ ] **M5.gate** · M · Spec §17 M5 criteria · `/security-review` + `pr-review-toolkit` · 👤 demo: one complete application on v0.6.0-rc.1 · tag v0.6.0 · copy the v0.6.0 Jane Doe folder to `tests/fixtures/` as the first migration fixture · retro.

---

## R1 — Real-use checkpoint

Two weeks of the owner's real job search in the app ("dogfooding"). The goal is to find friction that tests can't.

From R1 on, real data exists and this repository is public. The real data folder stays outside the repository; agents reproduce bugs with Jane Doe data and never open a real data folder without asking. Findings written here describe screens and behaviour only, with no company names, people or posting text; raw notes stay in a file outside the repository. A breaking schema change ships with a migration (see the Definition of Done).

- [ ] **R1.1** · S · 👤 Setup checklist: install v0.6.0, create a real data folder **outside the repository** (e.g. `~/Documents/career-data`), turn on version history, use Ollama with the recommended model (cloud only 🔑).
- [ ] **R1.2** · — · 👤 Use it for two weeks. Keep raw notes in a file outside the repository, and copy one line per annoyance, bug or wish to [Real-use findings](#real-use-findings): date, screen, what happened, what you expected.
- [ ] **R1.3** · S · Triage the findings with the owner: **fix before M6** / later (moved into a milestone) / won't fix (with reason).
- [ ] **R1.4** · — · Fix the "before M6" findings as steps R1.4.a, R1.4.b, … (normal Definition of Done) and ship them as v0.6.x patch releases.

---

## M6 — Search and recommendations

Spec §3 (background work), §7 (channels A, B, D), §14 (web search, quotas, budget), §17 M6. 🔒

- [ ] **M6.1** · L · Scheduler: croner, 30 s wall-clock check, `powerMonitor` resume, catch-up offer on launch, tray with close-to-tray (only with a tray host, one-time note; detect the host per S4: a `StatusNotifierWatcher` with a registered host on the session bus, checked again at every close), opt-in start at login minimised (XDG autostart on Linux pointing at `$APPIMAGE` for the AppImage, login item elsewhere), schedules only for the open profile.
- [ ] **M6.2** · L · Search sources: SearXNG, Tavily, Exa, Brave (each with cost and openness labels, keys in the keychain), provider built-in search adapter (Anthropic, OpenAI) with a measured cost per run 🔑 (until measured, a price-table cost marked "estimate"); quota guard per key and month across profiles in the app data dir (stop scheduled runs at 90 %, ask before going past it otherwise; tests for two profiles sharing a key).
- [ ] **M6.3** · L · Search pipeline: `job-search-queries` (6–15 DE/EN queries) → search → fetch → extract → dedup → hard filters → score → top N; run log with recommended, near-miss and rejected entries with reasons; only fetched URLs stored.
- [ ] **M6.4** · M · On-demand search ("Find me …") with live progress, stop, criteria toggle, results list, save as schedule.
- [ ] **M6.5** · M · Saved searches UI (prompt, schedule, count, freshness, near-misses) and OS notifications.
- [ ] **M6.6** · L · Company watchlist: add from URL or from a job, source detection (ATS feed → JSON-LD → page text), page-text hash, `job-list-extract` only on change, `stillOnline` updates, run log; tests against a local server with feed, JSON-LD and plain-page fixtures.
- [ ] **M6.7** · M · Budget and repost rules: scheduled runs stop at 100 % budget; never re-recommend a seen job (repost fixtures); dismissed reposts stay dismissed, saved ones get a "reposted" badge.
- [ ] **M6.gate** · M · Spec §17 M6 criteria · E2E: on-demand search with a mock source and cancel · `/security-review` · 👤 demo: a scheduled run through SearXNG overnight, catch-up after sleep · tag v0.7.0 · retro.

---

## M7 — Process support

Spec §12, §17 M7. 🔒

- [ ] **M7.1** · M · Reminders engine with every default from §12 (configurable), auto-create and auto-close, OS notifications (with an explicit icon: the AppImage has no desktop entry to supply one, S4), missed ones on Home and in the tray menu.
- [ ] **M7.2** · S · Calendar: per-event .ics and an optional `calendar.ics` in the data folder.
- [ ] **M7.3** · M · Contacts: `applications/contacts.yaml`, from posting / by hand / from interviewers, reused across applications, used by message skills.
- [ ] **M7.4** · L · `interview-prep` (through `research-queries`): company, role, likely questions with STAR stories from verified items, questions to ask, logistics with the snapshot, past-round questions; editable `prep/<round-id>.md`.
- [ ] **M7.5** · M · Reflections form and `reflection-summarize` feeding future prep packs.
- [ ] **M7.6** · M · Offers: record, compare (salary normalised to yearly FTE and actual, workload, start, vacation, benefits, commute, fit, estimate range), `negotiation` message.
- [ ] **M7.7** · M · `criteria-suggest` from dismiss patterns, applied only on accept.
- [ ] **M7.8** · S · Ghost check (21 days) and follow-up (10 working days) wired to rounds and messages; sending a follow-up resets its reminder.
- [ ] **M7.gate** · M · Spec §17 M7 criteria · E2E: reminder appears and closes when a round is updated · `/security-review` · 👤 demo · tag v0.8.0 · retro.

---

## M8 — Features and polish

Spec §12 (statistics), §13 (dossier), §15 (locales), §16 (Jane Doe), §17 M8. 🔒

- [ ] **M8.1** · L · Statistics: funnel, response rate and time to first response by channel / CV variant / fit label, dismiss reasons over time, search runs and AI cost per run; each chart with a "view data" table.
- [ ] **M8.1a** · S · **S8** spike: lower the resolution of images inside an existing PDF with permissive licences only (pdf-lib + Electron `nativeImage` on JPEG streams; Ghostscript and MuPDF are AGPL); size before and after on 5 fictional scans; decide whether it ships in M8.2a.
- [ ] **M8.2** · L · Dossier builder: pick and order documents, optional cover page and outline, merge with Typst, size shown, warning above the limit with image compression.
- [ ] **M8.2a** · M · Document tools (decision 0015): resize and recompress images (`nativeImage`), images to PDF (Typst), split and extract pages (pdf-lib), PDF image downsampling if S8 says so; each writes a new document and keeps the original.
- [ ] **M8.3** · M · The remaining locale presets (de-DE, de-AT, en-CH) on the mechanism from M1.12; all five checked with `Intl` formatting.
- [ ] **M8.4** · M · Translation pass: complete DE and EN, native-quality review of German UI copy against D.10.
- [ ] **M8.5** · M · Command palette complete (navigation, actions, "Write follow-up for …").
- [ ] **M8.6** · M · Jane Doe complete per §16 (DE+EN profile, 3 themes, 4 variants in all readiness states, 12 jobs in all states, 5 applications covering every status, rounds in every node state, letters, messages, fictional documents, run logs, reminders); README screenshots from it in `docs/images/`.
- [ ] **M8.gate** · M · Spec §17 M8 criteria · axe on every screen · `/security-review` · 👤 demo · tag v0.9.0 · retro.

---

## M9 — Hardening and v1.0

Spec §16 (CI and release), §17 M9, §18 Q13. 🔒

- [ ] **M9.1** · M · Accessibility audit: axe on every route in E2E, keyboard-only walk-through of the core loop, visible focus, labels, AA contrast in both themes.
- [ ] **M9.2** · M · Performance: startup time, 500-job open, preview latency, idle memory, search-run duration; fix regressions against the spike numbers.
- [ ] **M9.3** · M · Security: full `/security-review`, Electron baseline re-check, dependency and licence audit, log review (no profile content, posting text, prompts or keys). 👤 The owner runs `/code-review ultra` once (billed; the agent can't start it).
- [ ] **M9.4** · M · macOS (dmg) and Windows (NSIS) in the tag build matrix; best-effort manual checks with step-by-step instructions 👤 if a machine is available. Includes S3's open check: an unsigned macOS app keeps keychain access across an update, or the prompt it shows is documented.
- [ ] **M9.5** · S · Opt-in update notice (off by default) on all three OSes. S4 tested the check: `releases/latest` (normal releases only; 404 until the first one), unauthenticated limit 60 calls an hour per IP, timeouts and refused connections reported.
- [ ] **M9.6** · L · Docs: README (screenshots, install per OS incl. unsigned-app steps and the manual macOS login item, privacy model), `architecture.md`, `data-folder.md`, `templates.md`, `skills.md`.
- [ ] **M9.7** · S · Spec §18 Q13: re-check Gemini's EEA/CH/UK terms for bring-your-own-key apps; record the outcome as a decision note.
- [ ] **M9.8** · S · 🔑 Cloud smoke pass: one short call per cloud provider (Anthropic, OpenAI, Gemini, Mistral, OpenRouter) and one built-in search run each for Anthropic and OpenAI, which also measures the per-run price for the search label. The agent asks once with an itemised cost estimate; without a yes, the step stays under [Pending owner approvals](#pending-owner-approvals).
- [ ] **M9.9** · — · 👤 Second real-use round (one week) on `v1.0.0-rc.1` (later release candidates carry the fixes); fix blockers.
- [ ] **M9.10** · S · Check the migration chain from every older `schemaVersion` (fixtures kept since v0.6.0); CHANGELOG; release notes.
- [ ] **M9.gate** · M · Everything above green · `/security-review` + `pr-review-toolkit` · 👤 final demo on a fresh install · tag **v1.0.0** · final retro.

---

## After v1.0 (not scheduled)

- Bundesagentur für Arbeit API adapter (decision 0004).
- Car and bike commute routing (spec §18 Q6).
- Claude Code plugin so a subscription can replace API keys (spec §18 Q10).
- Portfolio site reading `public-profile.json` from a release asset (spec §18 Q12).
- Additional UI languages.

---

## Pending owner approvals

Cloud or billed actions waiting for a yes (🔑). Add a line when a step reaches one.

| Step | What would be called | Est. cost | Status |
| --- | --- | --- | --- |
| M0.16 (S5) | Anthropic and Gemini streaming with cancel through the same tRPC subscription (`spikes/s5/electron-main.mjs` with an `anthropic(…)` / `google(…)` provider instance): 3 full streams and 3 cancels each, about 300 output tokens per provider, on the cheapest current models (Haiku, Gemini Flash free tier) | under USD 0.01 in total | open |

## Real-use findings

One line per finding during R1 and M9.9. This file is public: describe screens and behaviour only, with no company names, people or posting text.

| Date | Screen | What happened | Expected | Triage |
| --- | --- | --- | --- | --- |
| — | — | — | — | — |

## Process log

Changes to how we work, from retros and reviews.

| Date | From | Change |
| --- | --- | --- |
| 2026-12-08 | Grill rounds 1–2 | Roadmap, Definition of Done, gates, real-use checkpoint, local-only AI during development (decision 0012) |
| 2026-12-08 | Roadmap review | Step order fixed; security review and release candidates at every gate; migrations from v0.6.0; real-data rules; light DoD for spikes; cloud smoke pass in M9; target months |
| 2026-12-08 | P.1 grill | `webapp-testing` dropped: it only ships inside the `example-skills` bundle, which duplicates `frontend-design` and `skill-creator`; `playwright` and `run` cover screenshots. `mattpocock-skills` at project scope only; the owner's user-level skills stay. `typescript-language-server` installed. The Definition of Done means the built-in `/code-review`. |
| 2026-12-08 | P.3 dry run | `career-aid-step` skill revised after a dry run on P.4 (no-change steps, owner-only setup steps, binary downloads). GitHub merges are squash-only with the PR title as the commit title; branches are deleted after merging. |
| 2026-12-09 | D retro | Gate steps end by asking the owner to type `/mattpocock-skills:retro`. The design check also covers the salary range on its track (range and median recoloured so every salary pair reaches 3:1) and runs in CI from M0.6. `career-aid-step` gains a design-preview recipe (background server, headless Chrome screenshots) and hands the owner an open command for visual output. |
| 2026-12-12 | M0 retro | Gate order written into `career-aid-step` (final tag first, step PR last). The `release` skill writes the demo checklist: README install facts first, download straight into `~/Applications` with `gh -R`, the route to dev-only pages, sizes in MB from the release. DoD: user-facing CHANGELOG line per step. CI lints PR titles with commitlint, since they become the squash commits. M1.0a adds a design-check pair kind for component fills against their surfaces. |
| 2026-12-24 | M1 gate | The owner can defer the 👤 part of a gate (demo, final tag, retro) when time is short: the gate splits into `<id>.gate-a` (agent part, up to a verified release candidate) and `<id>.gate` (owner part), and the next milestone's steps go on. The deferred gate must be done before the next milestone's gate. A final tag on a `main` that has moved on is cut from a `release/v0.N` branch off the demoed candidate commit, with only the version and the CHANGELOG changed. |
