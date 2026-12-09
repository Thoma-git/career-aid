# 0022 — Design system in code: generated theme, shadcn on Base UI, theme storage

Status: accepted · 2026-12-09 · Roadmap: M0.8a · Spec: §16; decisions 0007, 0008, 0014, 0018, 0020

## Context

M0.8 turns the design sheet into code: the Tailwind theme, shadcn/ui components, the Inter font, light and dark, and a dev-only page that shows it all. Decision 0014 says the theme is generated from `tokens.json`; it doesn't say how the CSS variables are named, where the generated components live, how the theme choice is kept, or how a dev page is kept out of a release. The step was also too large for one review. The owner settled these on 2026-12-09.

## Decision

1. **Split.** M0.8 becomes M0.8a (design system) and M0.8b (app shell: sidebar, router, TanStack Query, the sidebar E2E check).
2. **Generated theme.** `docs/design/build-design-sheet.mjs` also writes `apps/desktop/src/renderer/src/styles/tokens.css` and `theme-names.json` (the type styles, elevations, radii and colour names, for code), next to the sheet and the mock-up tokens. `pnpm design-check` fails CI when any of them is out of date. Naming:
   - `color.ui` and `color.extra` drop the group: `--background`, `--muted-foreground`, `--link`. These are shadcn's names (0014).
   - Every other colour set is named by its path: `--fit-strong-bg`, `--rounds-current-fill`, `--workspace-teal`. `tone` is left out; components use set names (0014).
   - Shadows become `--elevation-*`. `:root` holds the light colours plus focus, stroke, layout and duration values; `.dark` holds the dark colours.
   - An `@theme inline` block maps them to Tailwind: `--color-*` (so `bg-fit-strong-bg` works), `--shadow-*`, `--font-sans` with "Inter Variable" first, `--text-*` with line height, weight and letter spacing (`text-section-title`), `--radius-*`, `--spacing` and `--ease-standard`.
3. **Components.** The shadcn CLI adds components with the `base-nova` style (Base UI, decision 0008) into `src/renderer/src/components/ui/`, using `cn` (shadcn's own MIT class-merge package) and Lucide icons. Those files stay as generated: ESLint, Prettier and knip's unused-export check skip the folder, and `tsc` still checks it. Our own components go in `components/app/` and are linted like all code. Updating a generated component means running the CLI again, not editing it by hand.
   - The generated files import the bare `cn` package. Vite, Vitest and `tsconfig.web.json` alias that import to `src/lib/cn.ts`, a `createCn` that reads the theme's type styles and elevations from `theme-names.json`; otherwise `cn('text-muted-foreground', 'text-caption')` drops the colour.
   - The generator also writes `--radius` (the `lg` radius), which some shadcn components use in `calc()`.
4. **Inter is bundled.** `@fontsource-variable/inter` is imported by `styles/app.css`, so Vite copies its WOFF2 files into the renderer and the CSP's `'self'` covers them. Its OFL-1.1 is allowed for bundled fonts by decision 0007; the licence check lists it as a reviewed exception that ships, and `THIRD_PARTY_NOTICES.md` names it.
5. **Theme.** Light, dark or system, system by default. Until Settings → Appearance stores it with the workspace (M1), the choice lives in `localStorage` under `career-aid.theme`. `public/theme-init.js`, a plain script the CSP allows, sets the `dark` class on `<html>` before the first paint; `src/lib/theme.ts` keeps it in step with the OS while the choice is "system". A unit test checks that both files use the same key.
6. **Dev-only kitchen sink.** `src/dev/kitchen-sink.tsx` shows every component and token; its colour sets come from `theme-names.json`. `App.tsx` loads it lazily behind `import.meta.env.DEV`, so a release build drops the chunk; M0.8b moves it to the `/dev/kitchen-sink` route. An E2E test checks that the packaged app ignores the route and that no built script mentions it.
7. **Strings.** The kitchen sink and the theme switch use English strings until M0.9 brings i18next.

## Consequences

- A token change is one edit in `tokens.json` and one run of the build script; the app, the sheet and the mock-ups change together.
- `components/ui/` is not reviewed line by line. A change there arrives as a new CLI run in its own commit.
- E2E tests run axe in light and dark.
- Moving the theme choice into workspace settings (M1) replaces the storage, not `theme-init.js`'s job: it still has to set the class before React runs.
