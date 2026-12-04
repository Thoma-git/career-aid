# 0008 — UI library and tooling updates

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md)

## Context

The spec's UI and tooling baseline was checked against releases current in December 2026.

## Decision

**UI**

- shadcn/ui on **Base UI** primitives, shadcn's default since July 2026; Radix now gets maintenance releases only. Agents must use Base UI's `render` prop, not Radix's `asChild`.
- The rounds graph is a small custom `RoundsChain` component, not React Flow. The chain is linear, and a mini version appears on every tracker card.
- i18next-cli handles key extraction and typed keys, and its lint bans hard-coded UI strings.
- TanStack Query runs with `networkMode: 'always'`, because all its data is local.
- Other picks:
  - Forms: React Hook Form + Zod.
  - Tables: TanStack Table v9 (`useTable`).
  - Charts: Recharts, through shadcn charts.
  - Interaction: dnd-kit, cmdk, react-hotkeys-hook.
  - Editing and display: CodeMirror 6, react-markdown + DOMPurify, react-pdf.
  - Dates: Temporal, native in the renderer and polyfilled in the main process.

**Tooling**

- pnpm workspaces with no task runner. Node 24 LTS in development and CI, the same major as Electron's Node.
- TypeScript 6.0, because typescript-eslint doesn't support TypeScript 7 yet.
- ESLint 10 flat config + Prettier; knip for unused code.
- Vitest + fast-check. Main-process platform code is tested against temporary folders.
- E2E tests use Playwright for Electron + axe, on Linux only. This replaces WebdriverIO and tauri-driver.
- Privacy and security checks:
  - lefthook runs `scripts/privacy-guard` before each commit.
  - CI runs the gitleaks binary, because the gitleaks GitHub Action is no longer MIT.
  - OSV-Scanner checks for known vulnerabilities.
  - Dependabot proposes updates, with a separate group for Electron.
- Conventional Commits with commitlint. A release starts when a version tag is pushed, and electron-builder builds it. There is no release bot (decision 0010).
- `AGENTS.md` (under 200 lines) holds the rules agents must follow, and `CLAUDE.md` imports it.

## Consequences

- Agent training data leans towards Radix, TanStack Table v8 and old, insecure Electron tutorials. `AGENTS.md` names these traps.
- Exact versions live in the package manifests. The research report lists the versions current on 2026-12-04.
