# 0023 — App shell: hash routing, file-based routes, placeholders before workspaces

Status: accepted · 2026-12-09 · Roadmap: M0.8b · Spec: §3, §15; decisions 0008, 0013, 0018, 0022 · Amends: 0022 (item 6), `components.md` (`sidebar`)

## Context

M0.8b builds the shell the information architecture describes (IA §2–§5): sidebar, routes for every nav item, the command palette and TanStack Query. The IA says the routes are file-based TanStack Router routes. It doesn't say how routes reach the page under the `app://` protocol, how the dev-only kitchen sink stays out of a release once it is a route, or what the shell shows before workspaces (M1) and AI settings (M2) exist. The owner settled these on 2026-12-09.

## Decision

1. **Hash history.** The router uses `createHashHistory()`: every route lives after `app://career-aid/index.html#`. The `app://` handler serves files and has no fallback to `index.html`. With hash history, deep links and reloads work without changing that 🔒 handler.
2. **File-based routes.** Route files live in `src/renderer/src/routes/`, named with dots (`settings.appearance.tsx`; list pages are `inbox.index.tsx` so detail routes can join later without a layout change). The router's Vite plugin generates `routeTree.gen.ts` with automatic code splitting. The generated file is committed, so `tsc` works before a build, and ESLint, Prettier and knip skip it.
3. **The kitchen sink is not a route file.** The root route's not-found handler serves `/dev/kitchen-sink` behind `import.meta.env.DEV`. The route tree is then the same in every build mode, and a release build still drops the chunk. A route file with a mode-dependent ignore pattern would make the committed tree differ between dev and release builds. Amends 0022 item 6. The E2E test still checks that the packaged app answers the path with "Page not found" and that no built script mentions it.
4. **Our own sidebar.** The approved mock-up sidebar is a plain column: brand, workspace card, nav groups, AI status. shadcn's `sidebar` brings a mobile sheet, a state cookie and a Ctrl+B toggle that the design doesn't use. `components/app/app-sidebar.tsx` builds it from links and Base UI tooltips instead. Below 900 px (`layout.sidebar-collapse-below`) it collapses to icons through a `collapsed:` Tailwind variant in `app.css`. Media queries can't read CSS variables, so the variant repeats the width, and `collapse-breakpoint.test.ts` checks it against `tokens.json`. Labels stay as screen-reader text and appear in the tooltips with their shortcut. The window's minimum width drops from 960 to 768 px, so the collapsed mode can be reached (half a 14" screen, IA §2).
5. **Placeholders until their milestones.**
   - The workspace card shows the default indigo stripe and "No workspace open", with no menu (M1).
   - The AI status says "AI off" and isn't a link until Settings → AI exists (M2). `AiStatus` has a `localOnly` slot for the "Local only" badge (spec §14); the kitchen sink shows it switched on.
   - Sidebar pages without content yet render `PlaceholderPage`: the nav item's title and icon (from `lib/nav.ts`) and the IA §4 empty state. Empty states leave out actions that don't work yet. Working links stay (Tracker → Go to Inbox).
   - Settings has Appearance (the theme switch) and About (the version). `/settings` redirects to Appearance until Workspaces exists.
6. **One theme choice.** `lib/theme.ts` holds the choice as a small store that the Settings switch and the palette share. `main.tsx` starts it, so the app follows the OS from launch, whichever page is open.
7. **Queries.** One `QueryClient` with `networkMode: 'always'` for queries and mutations (0008). Pages call the tRPC client from plain `useQuery` hooks. `@trpc/tanstack-react-query` can come later, once many queries exist.

## Consequences

- A new screen is a new file in `routes/`; the plugin regenerates the tree on the next `pnpm dev` or build, and that diff is committed with it.
- URLs in E2E tests and deep links use the hash form (`goTo(page, '/inbox')` in `e2e/fixtures.ts`).
- TanStack Router depends on `isbot` (Unlicense), which only server rendering uses. The licence check lists it as a reviewed exception; it isn't in the renderer bundle.
- The shell's strings are English until M0.9 extracts them.
