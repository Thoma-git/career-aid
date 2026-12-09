# 0016 — Workspace conventions: ESM source packages, one catalog, guarded installs

Status: accepted · 2026-12-09 · Roadmap: M0.2

## Context

Roadmap step M0.2 sets up the pnpm monorepo. The spec (§3) names pnpm workspaces, TypeScript project references, ESLint, Vitest and knip, but not how packages are consumed, how versions are pinned, or how installs are protected. The owner settled six questions on 2026-12-09. Every later package and dependency follows these rules.

## Decision

1. **ESM everywhere.** Every package is `"type": "module"` and compiles with `module: "preserve"` and `moduleResolution: "bundler"`. Relative imports carry no file extension; electron-vite and Vitest resolve them.
2. **Packages are consumed as TypeScript source.** A package's `exports` points at `src/index.ts`; there is no per-package build. A package's `tsconfig.json` only extends `tsconfig.base.json`, which sets `src/`, `dist/` and the build info per package through `${configDir}`. `pnpm typecheck` runs `tsc -b` over the project references. TypeScript requires a referenced project to emit something, so each one emits declarations only (`emitDeclarationOnly`) into its gitignored `dist/`.
3. **Root scripts exist before their step.** `dev`, `build`, `e2e` and `eval` are placeholders that exit with an error naming the step that fills them in, so CI can't pass on a stub.
4. **Prettier formats code and config only.** Markdown, `docs/` and `examples/` keep their reviewed formatting.
5. **Lint strictness.** typescript-eslint `strictTypeChecked` with the project service; no stylistic preset, because Prettier owns style. React rules (react-hooks, jsx-a11y-x) apply to `*.tsx`.
6. **Dependencies.**
   - **One catalog.** Every dependency version lives once, exactly pinned, in the default `catalog:` of `pnpm-workspace.yaml`; package manifests say `"catalog:"`.
   - **One-day minimum release age** (`minimumReleaseAge: 1440`, strict). A version younger than a day isn't installed; pin the previous one. Dependabot gets a matching cooldown (M0.6).
   - **Install scripts only by name.** pnpm blocks dependency build scripts; a package that needs one is added to `allowBuilds` in its own reviewed change.
   - pnpm settings live in `pnpm-workspace.yaml`; `.npmrc` holds registry and auth settings only.
   - The pnpm version is pinned through `packageManager`, Node through `engines` (`>=24 <25`) and `.node-version`, with `engineStrict` on.

## Consequences

- No package build step to keep in sync; the Electron build (M0.4) bundles the source packages directly.
- `dist/` folders hold only declarations and build info and are never committed.
- An urgent security fix younger than a day needs an explicit `minimumReleaseAgeExclude` entry, added in a reviewed change.
- `packages/core`, `packages/ai` and `packages/render` compile without Node typings (TypeScript 6's default `types: []`; only `tsconfig.tools.json` adds `node`), and ESLint bans Node built-ins and Electron there, so the `Platform` boundary (spec §3) is checked, not just agreed.
- Vitest projects and coverage already include `apps/*`. TypeScript references can't use globs, so M0.4 adds `apps/desktop` to the root `tsconfig.json` by hand.
