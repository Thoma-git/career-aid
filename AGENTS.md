# career-aid — agent rules

career-aid is a local-first Electron desktop app for one person's job search. This repository is **public** and holds code only, never anyone's real data.

## Where to start

- **Work:** [`docs/roadmap.md`](docs/roadmap.md) names the `▶ Current step`, the Definition of Done and the milestone gate. Run a step with the `career-aid-step` skill: one step per session, on a `step/<id>-<slug>` branch, merged only after the owner says yes.
- **What to build:** [`docs/spec.md`](docs/spec.md). Read the sections (§n) the step names. MUST is a hard requirement: when one is in the way, stop and ask the owner.
- **Why it is built this way:** [`docs/decisions/`](docs/decisions/). Read the notes that touch the area you change. Decision 0008 lists the agent traps for this stack.
- **Design (any UI work):** [`docs/design/`](docs/design/): tokens, components, wireframes, mock-ups, voice and copy.

## Layout

```
apps/desktop/        Electron app: src/main (NodePlatform, IPC router), src/preload, src/renderer (React UI)
packages/core/       Zod schemas, services, state machines, migrations, repair (pure; reaches out only via Platform)
packages/ai/         providers, skill runner, grounding, cost log
packages/render/     render-model builders for the Typst CLI
templates/  skills/  examples/jane-doe/  docs/  scripts/
```

Core, AI and render run in the main process and reach files, keychain, HTTP and binaries only through the `Platform` interface (`NodePlatform` in the app, `InMemoryPlatform` in tests). The renderer is sandboxed and reaches core only through typed IPC.

## Stack pins

Exact versions live in the package manifests; these are the majors and the reasons agents get them wrong.

- **Electron 45**, built with electron-vite, packaged with electron-builder. Node **24** in development and CI (Electron's own Node major).
- **TypeScript 6.0.** TypeScript 7 lacks the API typescript-eslint needs.
- **ESLint 10, flat config only** (`eslint.config.*`), with typescript-eslint, Prettier, react-hooks, jsx-a11y.
- **pnpm 12** workspaces and catalogs. pnpm settings live in `pnpm-workspace.yaml`; install scripts run only for packages listed under `allowBuilds`.
- **Vitest `projects`** in the root config, coverage with v8, fast-check for property tests. A test with a time budget (`expectWithinBudget`) is named `*.timed.test.ts`: it runs in the `timed` project, after the others and one file at a time, so the budget measures the code and not the machine's load. Playwright `_electron` + axe for E2E (Linux): `pnpm e2e` builds the E2E-fused app and runs `apps/desktop/e2e/*.e2e.ts`, headless locally (`E2E_HEADED=1` shows the window), under Xvfb in CI, always in a private D-Bus session (decision 0021).
- **Zod** for every schema; JSON Schema is generated from Zod into `docs/schema/` (`pnpm schema`; conventions in decision 0027).

## Agent traps (decision 0008)

Training data is older than this stack. Write it this way:

- **Base UI, not Radix.** shadcn/ui components use Base UI's `render` prop to swap the element: `<Button render={<a href="…" />} />`. Radix's `asChild` does not exist here.
- **TanStack Table v9.** The hook is `useTable`; v8's `useReactTable` is gone.
- **AI SDK: provider instances.** Pass a model as `anthropic('model-id')` or `ollama('model-id')`. A bare string such as `'anthropic/model-id'` routes through Vercel's AI Gateway.
- **Electron tutorials before 2024 are insecure.** Follow the security baseline below, not a tutorial.
- **TanStack Query** runs with `networkMode: 'always'`, because every query is local IPC.
- **German UI text** uses Swiss spelling: "ss", never "ß" ([`docs/design/voice-and-copy.md`](docs/design/voice-and-copy.md)).

## Electron security baseline (spec §3, MUST)

`apps/desktop/src/main/security-baseline.test.ts` checks it; the settings live in `web-preferences.ts`, `app-protocol.ts`, `harden.ts`, `fuses.ts`, `sandbox-guard.ts` and `ipc/` beside it (decisions 0018, 0019, 0025). Keep every item; a change that needs one weakened goes to the owner first.

- Renderer: `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`. The app refuses to start with `--no-sandbox`, which the AppImage launcher adds by itself where user namespaces are blocked.
- Preload exposes only the electron-trpc link.
- App pages load from the `app://` protocol with a strict Content Security Policy, never from `file://`.
- Permission requests, navigation away from the app and new windows are denied.
- Every IPC procedure declares a Zod `.input()` (strict objects); the router's `allow` check accepts only the top frame of the app's own pages. The capture window uses its own session.
- Release builds set fuses that turn off `RunAsNode` and the Node CLI/inspect options. Only the separate E2E build enables `EnableNodeCliInspectArguments`.
- API keys live only in the OS keychain and are injected into request headers in the main process. They never reach the renderer, logs or the data folder.

## AI calls: local first (🔑)

- Development uses local models through **Ollama**. Tests use the `MockProvider`, always.
- A call to a cloud or paid AI API (Anthropic, OpenAI, Gemini, OpenRouter, Mistral …) needs the owner's explicit yes **for that call**, after you have said what you will call, why, and roughly what it costs. Without a yes, close the step on its local criteria and add a row to `## Pending owner approvals` in the roadmap.

## Data and privacy

- **Jane Doe only.** Examples, fixtures, tests, screenshots and bug reproductions use the fictional persona in `examples/jane-doe/` ([`docs/design/persona.md`](docs/design/persona.md)): `example.com` addresses, reserved phone ranges, fictional employers.
- **Real data stays outside the repository.** From R1 on, the owner has a real data folder elsewhere. Open it only when the owner asks. Roadmap findings describe screens and behaviour, with no company names, people or posting text.
- **The privacy guard** (decision 0017) blocks a commit with a `career-aid.json`, PDF, DOCX or image outside the allowed paths, an email outside `example.com`, a phone number outside `+44 7700 900xxx`, or a key. It runs in the git hooks and in a Claude Code hook that also stops commands skipping them. When it blocks, fix the content. Tests that need such a value build it at run time.
- **Logs** record ids, sizes and timings, never profile content, posting text, prompts or keys.
- **Dependencies** that ship use MIT, Apache-2.0, BSD, ISC or MPL-2.0 only (decision 0007). Third-party binaries come from official releases with a verified checksum; list bundled third-party material in `THIRD_PARTY_NOTICES.md`.

## Code

- **Checks before a PR:** `pnpm typecheck`, `pnpm lint` (ESLint + Prettier), `pnpm knip`, `pnpm test` (`pnpm coverage` for the thresholds). CI runs these on Linux, macOS and Windows, plus `pnpm licence-check` and the other guards; a new dependency outside the licence allowlist needs a reviewed exception (decision 0020). Workspace rules (catalog pins, release age, `allowBuilds`, source packages) are in decision 0016.
- Core first, test first: Zod schema and pure logic (red → green → refactor) → service on `InMemoryPlatform` → `NodePlatform` → tRPC procedure → UI.
- Every user-visible string goes through i18next, in German and English: a key in `src/renderer/src/locales/en.json` and `de.json`, written by hand, and a literal `t('…')` call; `pnpm lint` checks both files against the code (decision 0024).
- **Routes** are TanStack Router files in `apps/desktop/src/renderer/src/routes/` with hash history; `routeTree.gen.ts` is generated by the Vite plugin and committed (decision 0023).
- **UI:** shadcn components in `apps/desktop/src/renderer/src/components/ui/` stay as the CLI generates them (add or update them from `apps/desktop` with `pnpm dlx shadcn@4 add <name>`); our own go in `components/app/`. Colours, type and radii come from the generated theme (`styles/tokens.css`): change `docs/design/tokens.json`, never the CSS (decision 0022).
- Data files are YAML or Markdown a person can read. Corrupt or unknown data is quarantined and reported, never deleted or overwritten. A schema change that breaks existing files bumps `schemaVersion` and ships a migration with a test (from v0.6.0).
- Commits follow Conventional Commits (`feat(core): …`, `fix(ui): …`, `docs: …`). See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Agent skills

### Issue tracker

Work is tracked as numbered steps with checkboxes in `docs/roadmap.md`; no GitHub Issues. See `docs/agents/issue-tracker.md`.

### Domain docs

Single context: glossary in `docs/spec.md` §1, decisions in `docs/decisions/`. See `docs/agents/domain.md`.
