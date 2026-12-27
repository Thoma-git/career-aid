# Components

Every UI part career-aid needs, and what it is built from. Read this before D.6 (wireframes), D.7 (mock-ups) and any UI step from M0.8 on. It sits on the [principles](principles.md), the [information architecture](information-architecture.md) (screen numbers #1–#29 below are its §4) and the tokens in [`tokens.json`](tokens.json) ([decision 0014](../decisions/0014-design-tokens.md)).

Part 2 maps shadcn/ui components to their uses. Part 3 specifies the components we build ourselves. Part 4 maps screens to components, so D.6 can check that nothing is missing.

## 1. Rules

### Base UI, not Radix

shadcn/ui runs on **Base UI** primitives (decision 0008; shadcn's default since July 2026). Training data is mostly Radix-flavoured, so:

- Compose with the **`render` prop**, never `asChild`. `<DialogTrigger render={<Button variant="ghost" />}>Edit</DialogTrigger>`, `<TooltipTrigger render={<span />} />`.
- **Links are `<a>` (or the router's `Link`) styled with `buttonVariants()`**, never `<Button render={<a />}>`: Base UI's Button always sets `role="button"`, which hides the link role from assistive tech.
- Add components with the shadcn CLI on the Base UI registry (`/docs/components/base/<name>`). Generated files in `components/ui/` stay as the CLI wrote them; a change we need goes into a wrapper in `components/app/`. Re-running the CLI must never lose our work.
- **Toast** is used for brief confirmations only (decision of 2026-12-08, D.5): "Saved", "Job dismissed · Undo", plus notices that need no action ("Your choice couldn't be saved"). Never for an error that needs action; those go to an inline `Alert` or a `StatusBanner`. A toast that offers Undo stays at least 8 s and pauses on hover and focus. It is Base UI's Toast in `components/app/app-toasts.tsx`, shown through `toastManager` (`lib/toasts.ts`), not shadcn's `sonner`: Sonner adds a `<style>` tag at runtime, which the app's CSP refuses (M1.0).

### Where code lives

```
apps/desktop/src/renderer/
  components/ui/     shadcn CLI output, untouched
  components/app/    our components (part 3), one folder each: Component.tsx, Component.test.tsx (when it has logic), index.ts
  routes/            screens (TanStack Router, file-based)
```

There is no `packages/ui`: one app, one renderer. A component moves to `components/app/` once a second screen needs it; until then it lives beside its route.

### Every component

- **Tokens by set name** (decision 0014): `fit.strong`, `rounds.current`, `checklist.missing`. Never a tone (`tone.positive`) or a hex value. Tailwind classes come from the theme M0.8 generates (`bg-fit-strong-bg`).
- **No hard-coded strings.** Every label, accessible name and tooltip comes from i18next keys (the lint fails otherwise). Props take data, not sentences.
- **Numbers and dates through the locale** (`Intl`, Temporal; spec §15). Ranges, percentages and amounts use a non-breaking space or narrow no-break space ("40–60 %", "CHF 4 800"). Tabular figures in tables and badges.
- **German first.** Size every label for the German string (+35 %, principle 7). Badges and buttons grow; they don't truncate. Meaningful text wraps; truncation only with the full text on hover and focus.
- **Status = word or shape + colour** (principle 5). A component that shows a status takes the status value and draws the word, the icon and the colour together. There is no way to pass a colour alone.
- **Focus:** `focus-visible` ring from `focus.width` / `focus.offset` in `ui.ring`. When a dialog closes, focus returns to its trigger; when a list item disappears (dismiss), focus moves to the next item, or the previous one at the end.
- **Motion:** `duration.fast` / `base` / `slow`, `easing.*`. With `prefers-reduced-motion: reduce`, movement becomes a `duration.fast` fade and the pulse stops.
- **Loading:** shadcn `Skeleton` in the shape of the content for reads under a second or so; `Spinner` with a label only inside a button that is working. Long AI work shows progress and **Stop** (spec §14), never an endless spinner.
- **Icons:** Lucide, 16 px in text and controls, 20 px in empty states. Icons next to text are `aria-hidden`; icon-only buttons carry an accessible name and a `Tooltip` with the same text and the shortcut.

## 2. shadcn/ui inventory

The components we take from shadcn (Base UI variant), what they are for in career-aid, and any rule specific to us. Names are the shadcn CLI names.

### Layout and navigation

| shadcn | Used for | Notes |
| --- | --- | --- |
| `sidebar` | App shell sidebar (IA §2) | Built as our own `AppSidebar` from links and tooltips, not shadcn's `sidebar` (decision 0023). Collapses to icons below `layout.sidebar-collapse-below`; badges become dots with the count in the tooltip. Top slot: `WorkspaceSwitcher`; bottom slot: `AiStatus`. |
| `breadcrumb` | Back from detail screens to their list, filters restored (IA §3) | The current page is the last crumb, not a link. |
| `tabs` | Application workspace tabs (#14), Settings sub-sections, Tracker view switch (Board / Table / Contacts / Offers) | Tabs that change the route are links styled as tabs, so back and the palette work; in-page tabs use `tabs`. Arrow keys move between tabs. |
| `resizable` | Split views: CV import review (#3), Variant editor (#21), Letter editor (#24), Tailoring review (#16) | Keyboard: the handle is focusable, arrow keys resize. Sizes kept per screen. |
| `scroll-area` | Long side panels, the master profile tree, run logs | Native scrolling on the main page; `scroll-area` only inside panels. |
| `separator` | Between sidebar groups, menu sections | Decorative (`divider`). |
| `pagination` | Not used | Lists are virtualised or short. |
| `navigation-menu`, `menubar` | Not used | The sidebar and the command palette cover navigation; Electron's native menu covers the app menu. |

### Overlays

| shadcn | Used for | Notes |
| --- | --- | --- |
| `dialog` | Add a job, Mark as submitted, Catch-up prompt, Create workspace, Save as scheduled search | One primary action in the footer. Esc closes. The footer keeps its top border but not the generated `bg-muted/50` band (`styles/app.css`), so hovered buttons there meet the surface minimum. |
| `alert-dialog` | Confirmations with consequences: mark a round failed (sets the application to rejected), discard a repair, delete a variant, Confirm all in section (#3) | Says what happens in one sentence; the destructive button names the action ("Mark as failed"), never "OK". Focus starts on Cancel. Its footer loses the `bg-muted/50` band like `dialog`'s. |
| `sheet` | Round panel (#15) over the Process tab, job quick view from Home | Side sheet from the right; the route changes (`/process/:roundId`), so back closes it. |
| `popover` | Dismiss… (12 reasons), `ScoreExplainer`, filter menus, date pickers | Dismiss… lists reasons with their 1–9 keys visible. |
| `hover-card` | Not used | Hover-only content fails keyboard users; `ScoreExplainer` uses `popover` + `tooltip`. |
| `tooltip` | Icon-button names, shortcut hints, full text of truncated labels, label checked-dates | Opens on hover and focus; never holds the only copy of important information. |
| `dropdown-menu` | Row actions, Write… menu, workspace menu, Download options | Each item that has a shortcut shows it with `KeyHint`. |
| `context-menu` | Right-click on Inbox rows, tracker cards and CV cards | Mirrors the row's dropdown menu exactly; never the only path to an action. |
| `command` | Command palette (Ctrl/⌘ K, IA §5), model picker, company picker | cmdk inside a `dialog`. Groups: Go to, Actions, Jobs, Applications, CVs, Letters, Documents, Contacts. Every action shows its shortcut. |
| `drawer` | Not used | Desktop app; `sheet` covers side panels. |
| `toast` | Brief confirmations and Undo | See part 1. |

### Forms (React Hook Form + Zod)

| shadcn | Used for | Notes |
| --- | --- | --- |
| `field` | Every form field: label, control, description, error | Errors come from the Zod schema, translated; shown under the field and announced. Required fields say "required" in words. |
| `input`, `textarea`, `input-group` | Text, URLs, amounts with unit (CHF, %, min) | `input-group` for prefix/suffix units; borders use `ui.input` (3:1, decision 0014). |
| `select`, `native-select` | Fixed choices (language, theme, channel, round kind) | `select` by default; `native-select` in dense tables. |
| `combobox` | Choices from many (company, contact, model, skill tag, location) | Allows "Use '<typed text>'" where free text is valid. |
| `checkbox`, `radio-group`, `switch` | Options; `switch` only for settings that take effect at once (Keep my data on this device, Start at login) | Every control has a visible label. |
| `slider` | Criteria workload range (40–60 %), max commute | Always paired with number inputs, so the value can be typed. Our own `RangeSlider` on Base UI: shadcn's can't name its thumbs (decision 0048). |
| `toggle`, `toggle-group` | DE / EN language toggle on the Variant editor and Letter editor, Board/Table, light/dark/system | Single-select groups behave like radios for assistive tech. |
| `calendar`, `date-picker` | Deadlines, round dates, submission date | Week starts Monday in `de-CH`; dates typed in locale format are accepted too. |
| `input-otp` | Not used | |
| `button`, `button-group` | Actions; `button-group` for Accept / Reject pairs and Save / Dismiss in the Inbox | Variants: `default` (the one primary action per screen, principle 3), `secondary`, `outline`, `ghost`, `destructive` (only inside `alert-dialog` confirmations), `link`. The `secondary` fill stands apart from page, card and popover by the surface minimum, so it never reads as `ghost` (`pnpm design-check`, surface pairs). The ghost hover fill `muted` (also the light outline hover; `accent` is the hovered row and menu item) meets the same minimum; in dark, `styles/app.css` draws it at full strength in place of the generated `dark:hover:bg-muted/50`. Pressed, every variant lays `extra.pressed-overlay` over its fill and shifts 1 px; the rule lives in `styles/app.css` (`.group/button:active`, menu triggers excepted), so the generated `button.tsx` stays untouched. The check lays the overlay over the primary, secondary and hovered-ghost fills and the bare page and card, against the rest fill (surface minimum) and the label (4.5:1). `destructive` is a tint (`/10`, hover `/20`; dark `/20`, `/30`) under a `ui.destructive` label; in dark the tint is `extra.destructive-tint` (`tone.danger.solid`, drawn by `styles/app.css`) and the label a light red, so the label keeps 4.5:1 at rest, hovered and pressed on page, card and popover. The dark `outline` tints (`input/30`, `/50`) meet the surface minimum; a hovered light `outline` lets its `ui.border` edge blend into the `muted` fill, which carries the shape on its own, so only the edge at rest is checked. |
| `label` | Through `field` | |

### Data display

| shadcn | Used for | Notes |
| --- | --- | --- |
| `card` | Home cards, CV library cards, tracker cards, salary card | White `ui.card` on `ui.background`, `radius.lg`, no shadow at rest. |
| `badge` | Base of `LabelBadge` (part 3) and plain counts in the sidebar | Never used directly for a status; always through `LabelBadge`. |
| `table` | Small fixed tables: `CoverageTable`, Offers, Settings lists | Numbers right-aligned, tabular figures. |
| `data-table` | Inbox list (#5), Tracker table (#11), Contacts (#12), Run log rejected list (#9) | TanStack Table v9 (`useTable`), virtualised above ~200 rows. Row actions in a `dropdown-menu`; Inbox row keyboard in part 3 (`JobList`). |
| `item` | List rows that are not tables: Home card items, Repair issues, Sources lists, checklist rows | |
| `empty` | Base of `EmptyState` | |
| `alert` | Inline explanations and errors in a screen (AI off, extraction failed, missing archive, quota reached) | `feedback.*` sets; icon + title + one sentence + at most one action. |
| `accordion`, `collapsible` | Profile editor sections, Run log groups, `WhatWillBeSent` | `collapsible` for one block, `accordion` for a list of them. |
| `progress` | Model download, dossier size against the limit, search run progress | Always with a text value ("1.2 of 4.7 GB"). |
| `skeleton`, `spinner` | Loading (part 1) | |
| `avatar` | Contacts (initials only; no photos are fetched) | |
| `kbd` | Base of `KeyHint` | |
| `chart` | Statistics (#27), cost per month | Recharts through shadcn chart; `chart-1`…`chart-5`; every chart has a "View data" table (spec §12). Never colour alone for a series: direct labels or patterns. |
| `aspect-ratio` | CV and document thumbnails (A4) | |
| `typography` | Not used | Styles come from the `typography.*` tokens. |
| `carousel`, `marker`, `direction` | Not used | |
| `attachment`, `bubble`, `message`, `message-scroller`, `questionnaire`, `trace`, `code-block` | Not used in v1 | shadcn's chat and agent components; career-aid has no chat UI. |

### Libraries next to shadcn (decision 0008)

| Library | Used through | For |
| --- | --- | --- |
| dnd-kit | `SortableList`, `TrackerBoard` | The three drag places (part 3, Drag and drop) |
| cmdk | shadcn `command` | Command palette, pickers |
| react-hotkeys-hook | `useShortcut` hook | Global and list shortcuts; the palette reads the same registry |
| CodeMirror 6 | `MarkdownEditor` | Letters, writing style, notes |
| react-markdown + DOMPurify | `MarkdownView` | Posting text, notes, prep packs |
| react-pdf | `PdfPreview` | Every PDF on screen |
| Recharts | shadcn `chart` | Statistics |
| TanStack Table v9 | shadcn `data-table` | Lists |

## 3. Custom components

Each entry gives purpose, where it is used, what it is built from, its props (a sketch for M0.8; Zod types come from `packages/core`), its states and tokens, and its accessibility. Components with real logic get Testing Library tests (roadmap test policy): `RoundsChain`, `DiffReview`, `JobList` keyboard, `ChecklistItem`, `BilingualField`.

### 3.1 Labels and badges

#### `LabelBadge` (shared base)

The one way to show a status. A shadcn `badge` with an icon, a text label and an optional value, coloured from a token set.

```ts
type LabelBadgeProps = {
  set: 'fit' | 'readiness' | 'status' | 'filter' | 'coverage' | 'checklist' | 'feedback';
  value: string;              // key in the set, e.g. 'strong'
  detail?: string;            // pre-formatted value shown after a middle dot: "82", "Commute"
  size?: 'sm' | 'md';         // sm in tables and cards, md in headers
  onExplain?: () => void;     // makes the badge a button that opens its explanation
};
```

- Draws `{set}.{value}.fg/bg/border`, the icon registered for that value, and the translated label `labels.{set}.{value}`. Callers can't pass a colour or a label.
- Pill shape (`radius.full`), `typography.badge`, tabular figures.
- With `onExplain` it renders as a button with the accessible name "<label> · <detail>, show explanation". Without it, plain text.
- The wrappers below fix `set` and add their own logic; screens use the wrappers, not `LabelBadge`.

#### `FitBadge`

The fit label and score of a job (spec §8): "Strong · 82".

- Used on: Inbox rows, Job detail header, Home → New, tracker cards and table, Application top bar, CV reuse ranking.
- Props: `fit: { label: 'strong' | 'good' | 'partial' | 'weak'; score: number; capped: boolean; stale: boolean } | null`.
- States: four labels; `null` → "Not evaluated" (`feedback.dismiss`, no score); `stale` adds a "Re-evaluate" hint in the explainer and a small "outdated" word after the score; `capped` (a hard filter failed) is explained in the `ScoreExplainer`, not in the badge.
- Partial and weak share a grey tone (decision 0014: a low fit is grey, not red); the word keeps them apart.
- Always opens `ScoreExplainer` (principle 4).

#### `ReadinessBadge`

Readiness of a CV variant, letter or message (spec §10, §11).

- Used on: CV library cards, Variant editor top bar, Letter editor, Application CV and Letter tabs, Home → Needs attention, Documents.
- Props: `readiness: 'not-reviewed' | 'needs-work' | 'approved' | 'edited-after-approval'`, `noteCount?: number`.
- Labels: "Not reviewed", "Needs work" (+ "· 3 notes"), "Ready" (thumbs-up icon), "Edited after approval". Spec §10's state names map: Generated → not-reviewed, Thumbs up → approved.
- "Master profile changed" is not a readiness state; it shows as a separate `feedback.warning` line on the card with the list of changes.

#### `StatusBadge`

Application status (spec §9): ten states, five tones (decision 0014).

- Used on: tracker table, Application top bar, Home → Waiting, Contacts (per application).
- Props: `status: AppStatus`, `auto?: boolean` (status set by the app, e.g. rejected after a failed round; adds "set automatically" to the tooltip).
- Each state has its own icon, so states that share a tone (preparing / submitted / in process) differ by word and icon. The board columns show the status as the column title instead.

#### `FilterResult`

One hard filter (spec §8): pass ✓, fail ✗, unknown ?.

- Used on: Job detail, Find me … rejected list, Run log.
- Props: `filter: HardFilterId`, `result: 'pass' | 'fail' | 'unknown'`, `reason?: string`, `estimate?: boolean`.
- Label is the filter name; the reason follows for fail and unknown ("Language: French C1", "Commute: location unknown"). `estimate` adds "estimate" (model-estimated commute). Unknown is never styled as a failure.

#### `CoverageBadge`

Requirement coverage: Covered / Partly / Not covered (spec §8). Used inside `CoverageTable`, the tailoring review and the CV reuse ranking. Not covered is amber, not red: it's a gap to work on, not an error.

#### `CostLabel`, `PrivacyLabel`, `OpennessLabel`

The three labels on every AI provider, model and search source (spec §14), and the cost of single actions.

| Component | Values | Look |
| --- | --- | --- |
| `CostLabel` | `free` "Free" · `free-tier` "Free tier — limits apply" · `paid` "Paid — about CHF 0.04 per action" · `action` "~CHF 0.04" (a single action, before or after) | Outline badge, neutral; `paid` with an amount over the budget's remaining share turns `feedback.warning`. Adds "estimate" when computed from the price table, or "measured <date>" when measured (built-in search). |
| `PrivacyLabel` | `local` "Stays on your computer" · `may-train` "Free tier may train on your data" · `no-training` "Not used for training" | `local` uses `feedback.local` with a device icon; `may-train` uses `feedback.warning`; `no-training` neutral. |
| `OpennessLabel` | `open-source` "Open source" · `proprietary` "Proprietary service" | Neutral outline; the words carry it. |

- Props share `{ checkedAt: PlainDate }`: the tooltip says "Checked 2026-12-04" (spec §14: labels carry the date they were checked).
- Used on: Onboarding AI step, Settings → AI, model pickers (`command` items), search-source picker, `WhatWillBeSent`, the cost line after an AI action, Run log cost.
- Gemini's free-tier privacy label depends on the region (spec §14); the label receives the resolved value, the component doesn't decide it.

#### `KeyHint`

A shortcut shown as keys: shadcn `kbd` per key, joined by nothing ("Ctrl K"). Platform-aware (⌘ on macOS). Used in tooltips, menus, the palette and the page header's search field. Never in the sidebar (IA §7).

### 3.2 Process and tracking

#### `RoundsChain` (full)

The hiring process as a left-to-right chain of nodes from "Submitted" to "Offer" (spec §9 Rounds graph). No graph library (decision 0008).

- Used on: Application → Process tab (#14), Round panel header (#15, current node highlighted).
- Built from: a flex row of node buttons (`stroke.node-size` 20 px) joined by `rounds.connector` lines; each node has its name and a caption under it (date, "waiting 6 days", "Not reached"). Wraps onto a second row instead of scrolling when the window is narrow.
- Props:

  ```ts
  type RoundsChainProps = {
    rounds: Array<{ id: string; name: string; kind: RoundKind;
                    state: 'passed' | 'failed' | 'current' | 'planned' | 'unknown' | 'cancelled';
                    date?: PlainDate; waitingDays?: number; notReached?: boolean }>;
    onOpenRound: (id: string) => void;     // opens the Round panel; on "?" opens "What's next?"
    onAddRound?: () => void;
    onReorder?: (ids: string[]) => void;   // keyboard: Alt+←/→ on a focused node
  };
  ```

- Node looks (tokens `rounds.<state>.fill/border/icon`, spec §9):

  | State | Look | Caption |
  | --- | --- | --- |
  | passed | filled, check icon | date |
  | failed | filled, cross icon | date |
  | current | accent outline, pulsing dot (`duration.pulse`; still with reduced motion) | "waiting 6 days" or the scheduled date |
  | planned | grey outline | planned date or nothing |
  | unknown | dashed grey circle with "?" | "What's next?" |
  | cancelled | grey, name struck through | "Cancelled" |

  After a failed round, planned rounds draw as cancelled with "Not reached" (spec §9). Shape and icon differ for every state; passed and failed also differ by ≥ 10 L* under protan and deutan vision (checked by the D.4 build).
- Accessibility: an ordered list (`<ol>`) with the accessible name "Rounds"; each node is a button named "<name>, <state word>, <caption>" ("Technical interview, current, waiting 6 days"). Left/Right arrows move between nodes (roving tab index, one tab stop for the chain); Enter opens. The chain's state is never only in the drawing.
- Logic and tests: deriving `notReached`, the "?" node after the last passed round when `processKnown` is false, and the reorder handlers are pure functions in `packages/core` (tested there); the component test covers keyboard movement and accessible names.

#### `RoundsChain` (mini)

Dots only (`stroke.node-size-mini` 8 px), on every tracker card and in the tracker table's "current round" column.

- Same props without the handlers; not interactive. The `current` dot doesn't pulse in the mini chain (calm over busy: a board of pulsing dots is busy).
- Accessibility: `role="img"` with a summary name: "Rounds: submitted passed, interview current, 2 planned". The summary builder is the same pure function the full chain uses.
- More than 7 rounds: first 2, "…", last 4, with the full summary in the name and tooltip.

#### `TrackerBoard`

The Tracker board (#10): five status columns plus a collapsed Closed group, with drag between columns (spec §12).

- Built from: dnd-kit (sortable columns of cards), `TrackerCard` (shadcn `card`: company, title, `RoundsChain` mini, days since last activity, next action, deadline countdown with `feedback.deadline` under 7 days, `FitBadge sm`).
- A drop runs the status state machine in core; an illegal move snaps back and a `toast` says why ("A job can't go to Submitted without a submission. Use Mark as submitted."). Moves that need input (to Submitted, to Rejected) open the matching dialog instead of moving.
- Keyboard path: focus a card, Space picks it up, ←/→ change column, Space drops, Esc cancels (dnd-kit keyboard sensor, announced by its live region). Every card also has **Move to…** in its menu.

#### `ChecklistItem`

One requirements checklist row (spec §9): the item, its state, the matched document, and the next action.

- Used on: Application → Checklist (#14), the blocking items pinned above the tabs, Dossier builder (#26) pre-selection.
- Props: `item: { label: string; kind: ChecklistKind; state: 'missing' | 'available' | 'needs-update' | 'ready' | 'not-applicable'; blocking: boolean; match?: { documentId: string; title: string; issued?: PlainDate }; note?: string }` plus handlers `onUpload`, `onConfirm`, `onPickOther`, `onNotApplicable`.
- States use `checklist.*` (added in D.5): missing and needs-update amber, available blue, ready green, not-applicable grey, each with its word. Blocking items add the word "Blocking" in front, never only a colour.
- One primary action per state: missing → **Upload** (opens Documents upload with the category pre-filled, IA §6); available → **Use this file**; needs-update → **Upload newer**; ready → none (Change in the menu).
- Requirement gaps and eligibility notes (spec §9) render as `ChecklistItem` with no state badge and an info icon.

#### `DeadlineCountdown`

"Deadline in 6 days", "Deadline today", "Deadline passed 2 days ago". Text with a calendar icon; `feedback.deadline` from 7 days down, plain text above. The date itself in the tooltip. Used on tracker cards, Application top bar, Home → Today, Job detail.

### 3.3 Evaluation

#### `ScoreExplainer`

The popover behind every number (principle 4): what went in, which sources, how sure.

- Used by: `FitBadge`, `SalaryBar`, the cost line, Statistics numbers, Run log counts.
- Built from: `popover` (click or Enter; a `tooltip` shows the one-line summary on hover and focus).
- Content for fit: the weighted dimensions as rows (name, weight, score 0–100, one-line rationale, evidence links to profile items or posting quotes); a note if the score was capped at 40 because a hard filter failed; a stale note with **Re-evaluate**; the model and date of the evaluation.
- Never shows a number without its explanation being one step away.

#### `SalaryBar`

The salary estimate as a range bar (spec §8 Salary estimate).

- Used on: Job detail salary card (#7), Offers (#13).
- Built from: a track (`salary.track`) with the range (`salary.range`) from low to high, a median tick (`salary.median`), and the user's floor if set (`salary.floor`, dashed line with the word "Your floor"). Below the bar, the text that carries the meaning: "CHF 4 800–5 600 / month · median 5 200 · 3 sources" and the confidence word.
- Props: `estimate: SalaryEstimate` (spec §8) plus `floor?: Money`, `workload?: Percent`.
- When workload < 100 %: two rows, "Full-time equivalent" and "At 50 %"; hourly roles show the hourly rate and the monthly amount at the stated workload. 13 payments shown when `paymentsPerYear` is 13.
- `confidence: 'insufficient'` → no bar, "Insufficient data" and the sources that were checked (never a number). A model-only guess the user asked for → dashed range and the words "rough model estimate, no source".
- Sources listed under the card as links with their notes and retrieval dates; `ScoreExplainer` shows the reasoning.
- Accessibility: the bar is `aria-hidden`; the text line is the content.

#### `CoverageTable`

The requirements coverage table (spec §8): each posting requirement → covered / partly / not covered, with evidence. Reused by the CV reuse check and the tailoring review.

- Used on: Job detail (#7), Tailoring diff review (#16, alongside the diff), Application → CV tab (reuse ranking details).
- Built from: shadcn `table`. Columns: requirement (with "must" / "nice to have"), `CoverageBadge`, evidence (link to the profile item, or the posting quote in `MarkdownView`), and in the tailoring review a "Before → After" column.
- A summary line above: "7 of 9 covered · 1 partly · 1 not covered".
- Variants: `full`, and `compact` (summary + not-covered rows only, for the CV tab).
- Empty: "No requirements found in the posting."

#### `DismissMenu`

The Dismiss… popover (spec §8): 12 reasons, 1–9 shortcuts on the first nine, optional note, one click per reason. After dismiss: the row leaves, focus moves on, and a `toast` offers Undo. Used from Inbox rows, Job detail, Find me … results.

### 3.4 Writing and reviewing

#### `DiffReview`

Accept or reject each change between two texts.

- Used on: Tailoring diff review (#16, CV variant changes from `cv-tailor`), Letter editor version compare (#24, read-only), criteria suggestions (Criteria #18, one change). The CV import review is not a diff; it uses `ImportReviewItem`.
- Modes: `review` (each change has Accept / Reject and a one-line reason from the skill) and `compare` (read-only, side by side or inline).
- Props:

  ```ts
  type DiffReviewProps = {
    mode: 'review' | 'compare';
    changes: Array<{ id: string; section: string; before: string; after: string; reason?: string;
                     grounding?: { ok: boolean; message?: string };   // spec §14 grounding check
                     decision?: 'accepted' | 'rejected' }>;
    onDecide?: (id: string, d: 'accepted' | 'rejected' | undefined) => void;
    onAcceptAll?: () => void;    // only when no change has a grounding violation
  };
  ```

- Look: grouped by CV section; word-level diff with `diff.added` (underlined) and `diff.removed` (struck through), plus hidden "Added:" / "Removed:" prefixes for screen readers. Colour is never the only cue.
- Grounding violations: the change shows "No source in your profile" (`feedback.error`) and offers **Edit**, **Remove** and **I confirm this is true** (spec §14). It cannot be accepted until one of them is chosen; **Accept all** skips it and says how many need a decision.
- Keyboard: J/K next/previous change, A accept, R reject, U undo the decision, Enter edit. Progress "12 of 18 decided" in the header; **Save variant** (the page's primary action) enables once every change is decided.
- Logic (diffing, grouping, "all decided") is pure and tested; the component test covers keys and the grounding block.

#### `GroundingNote`

A claim without a source, flagged inline (principle 1). Used inside `DiffReview`, the Letter editor and generated messages. `feedback.error` with the claim, the reason and the three actions above.

#### `PdfPreview`

Every PDF on screen, through react-pdf (pdf.js).

- Used on: Variant editor (#21, live), Theme editor (#22), Letter editor (#24), CV import review (#3, with highlights), Document detail (#25), Application → Posting (archived `page.pdf`), snapshots, Dossier builder (#26).
- Props: `source: { kind: 'bytes'; data: Uint8Array }`, `highlights?: Array<{ page: number; rects: Rect[]; id: string }>`, `activeHighlight?: string`, `maxPages?: number`, `onPageCount?`.
- Toolbar: page *n* of *m*, previous/next, zoom (fit width, 100 %, +/−), Download.
- Live preview keeps the last good render while the next one is built and fades between them (no flashing). A render error shows the error and keeps the last good page.
- `maxPages` exceeded → `feedback.warning` line "3 pages: this theme allows 2" (overflow warning, spec §10).
- Highlights (`ui.ring` outline, 20 % `primary` fill) scroll into view when `activeHighlight` changes.
- 🔒 PDFs reach the renderer as bytes over IPC, never as `file://` URLs (spec §3 baseline). pdf.js runs with `isEvalSupported: false`, its worker is bundled (no CDN), and links inside PDFs open only through the main process's external-link handler.
- Accessibility: the text layer is on, so text is selectable and readable; the canvas has the document title as its name.

#### `MarkdownEditor` and `MarkdownView`

- `MarkdownEditor`: CodeMirror 6 with Markdown highlighting, spell check in the document language, German dead keys checked in S1. It mounts inside a shadow root: CodeMirror adds its styles as a `<style>` tag, which the strict CSP blocks, and in a shadow root it uses constructed stylesheets instead (S1, `milestones.md`). Used for letters, writing style and notes. Plain-text mode with a character count for messages (spec §11).
- `MarkdownView`: react-markdown + DOMPurify. Posting text, prep packs and anything from outside is **untrusted** (spec §14): no raw HTML, links open externally through the main process, images only from the data folder.

#### `BilingualField`

A profile field with DE / EN tabs (spec §6). Built from `tabs` + `field`. Shows a dot on a tab whose text is missing while the other language has one, and **Translate with AI** (behind `WhatWillBeSent`) into the empty language. Ctrl/⌘ Alt ←/→ switches the language.

#### `ImportReviewItem`

One extracted item in the CV import review (#3): the item's fields, Confirm / Edit / Delete, and a link that highlights the source region in `PdfPreview`. Confirmed items are solid; unconfirmed ones dashed with "Not confirmed" (the same look the Profile editor uses for unverified items).

### 3.5 Trust and AI

#### `WhatWillBeSent`

The panel before every AI action that sends data off the device (spec §14 Privacy, principle 2).

- Used before: tailoring, letter and message writing, evaluation, salary estimate, translation, prep packs, Find me … searches, CV import with a cloud model.
- Built from: `collapsible` inside the action's dialog or panel, above its run button.
- Content:
  - the header line: provider and model, `PrivacyLabel`, `CostLabel` ("~CHF 0.04");
  - expanded: the profile items, documents and text included (counts per kind, then the list), with redaction on/off and what it replaces ("Name, email and phone are replaced before sending");
  - what is **left out**: "2 private items and 1 sensitive document are never sent";
  - for searches: the queries that will go to the search source and the source's quota left.
- Local model → one collapsed line "Stays on your computer · <model>", no cost.
- In local-only mode a cloud action never reaches this panel: the action is disabled with the reason ("Local only is on. Pick a local model for tailoring in Settings → AI.").
- The run button sits under the panel, so a keyboard user passes it on the way.

#### `AiStatus`

Sidebar bottom (IA §5): the active strong-tier model and runtime; the **Local only** badge (`feedback.local`) while *Keep my data on this device* is on; "AI off" with a link to Settings → AI; budget > 80 % → "Budget 84 % used" (`feedback.warning`). The whole block is a link to Settings → AI.

#### `WorkspaceSwitcher`

Top of the sidebar (IA §5, decision 0013): a white card with the workspace accent stripe (`workspace.*`, `stroke.stripe-width`), the workspace name and the data-folder path (middle-truncated, full path in the tooltip). Opens a `dropdown-menu`: known workspaces with last opened, Open another folder…, Create a new workspace…, Manage workspaces. Collapsed sidebar: the stripe and the first letter.

#### `WorkspaceStripe`

The 4 px stripe along the window's top edge in the workspace colour. Decorative (`aria-hidden`); the window title carries the workspace name.

#### `StatusBanner`

The one banner at the top of the main area (IA §5): read-only, demo data, running work, in that priority. Built from `alert` with an icon, one sentence, and at most one action (Create your own workspace, Stop). `role="status"`; read-only uses `feedback.warning`, demo and running work use the neutral `feedback.dismiss`.

#### `ProgressRun`

Long AI or search work: steps done ("Checked 23 of 41 postings"), a `progress` bar when the total is known, the elapsed time, the running cost when it is a cloud model, and **Stop** (Esc). Used by Find me … (#6), tailoring (#16), letter generation (#24), model download (Settings → AI), CV import. `aria-live="polite"`, updated at most every 2 s.

### 3.6 Lists and structure

#### `JobList`

The Inbox list (#5) and Find me … results (#6): `data-table` rows with title, company, location, workload, `FitBadge`, source and posted date.

- Keyboard (list focused, IA §5): J/K move, Enter open, S save, D opens `DismissMenu` (1–9 pick a reason directly), A start application. Shortcuts listed in the palette and in a `KeyHint` row in the list header.
- After save or dismiss, focus moves to the next row. The selection is kept in the URL's search params so back restores it.
- Tests: the key handling and focus movement.

#### `SortableList`

Drag to reorder with dnd-kit: profile items (#17), CV section order in themes (#22), dossier documents (#26), rounds (through `RoundsChain`). Each item has a drag handle (a button named "Move <item>"); keyboard: focus the handle, Space to lift, ↑/↓ to move, Space to drop; plus Alt+↑/↓ on the focused item without lifting. Moves are announced.

#### `EmptyState`

What a screen or card shows when it has nothing yet (IA §4 "Empty" column, principle 3).

- Built from: shadcn `empty`. A 20 px Lucide icon in `muted-foreground`, a title, one sentence saying what will appear, **one** primary action, an optional secondary link. No illustrations, no apology, no celebration.
- Variants: `page` (centred in the main area), `card` (inside a Home card or a tab, left-aligned, smaller), `filtered` ("Your filters hide all 41 jobs." + **Clear filters**), `blocked` (a feature needs setup: "Evaluation needs an AI model." + link to Settings → AI).
- Copy for each screen comes from IA §4; [`voice-and-copy.md`](voice-and-copy.md) (D.10) finalises the wording.

#### `PageHeader`

Page title, the search field that opens the palette (with `KeyHint` "Ctrl K"), and at most one primary action (IA §5). Detail screens add the `breadcrumb` above the title.

#### `HomeCard`

A Home card (#4: Today, New, Waiting, Needs attention): `card` with a title, a count in words ("3 due"), up to five `item` rows and "Show all". Hidden while empty, except Today ("Nothing due today").

### 3.7 Added by the D.6 review (decision 0015)

#### `ModelPicker`

Picks one model for a role (primary or backup) in onboarding (#2) and Settings → AI (#29).

- Built from: `toggle-group` (**Local | Cloud**, Local by default), a search `input`, `item` lists (installed, recommended, Hugging Face), a `table` for Hugging Face results (model, quantisation, size, licence, downloads), `CostLabel` / `PrivacyLabel` / `OpennessLabel`, `ProgressRun` for downloads, the key `field` with **Test** for cloud providers.
- Props: `role: 'primary' | 'backup'`, `value: ModelRef | null`, `localOnly: boolean` (cloud entries shown but blocked with the reason).
- Hugging Face results are filtered to GGUF and to what fits the machine's memory; models that barely fit say "tight fit".
- Accessibility: the switch is a tablist; the selected model is a radio in a radiogroup per list.

#### `CompanyHeader`

Logo, company name (largest text on Job detail), industry, size, founding year, place, website, two-line summary, sources with date, **Refresh**, **Watch company**. Each missing fact reads "unknown". Logo `img` has the company name as alt text; with no logo, a neutral placeholder with initials.

#### `AtAGlance`

A row of up to six tiles (level, type and contract length, workload and start, place and commute, salary, deadline). Each tile: label, value, one muted line with the source or detail; the source also in its tooltip (principle 4). Two columns below 900 px.

#### `CriteriaCheck`

The user's criteria against one job: one row per criterion with ✓ met / ✕ not met / ? unknown, the posting's value and the criterion. Not-met rows first. Built on `FilterResult`.

#### `CvBrief`

Tailoring step 1 (#16): sortable section rows (`SortableList`) with include `checkbox` and an items rule (`select`: all, highest only, N most relevant, max N bullets each), plus pages, language, length, design and starting point (`toggle-group`, `select`). Shows the skill's suggestion as applied values, never hidden. **Save as my default brief**.

#### `ProfileMapping`

Tailoring step 2: the master profile tree with a chip per item naming the CV sections it feeds ("→ Projects, Summary"); unused items muted, unverified dashed. Hover and focus link an item to its section card and its text in the preview.

#### `SelectionAssist`

AI on a selection in `MarkdownEditor` (#24). A floating bar at the selection (Rewrite, Shorten, Expand, Paragraph from this, Ask…; Ctrl/⌘ J), and the result as an inline suggestion card under the text it changes: diff, sources, **Accept** (Y) / **Reject** (N) / Try again. Nothing replaces text without Accept. The bar is a `toolbar` with roving focus; the suggestion is announced politely.

### Drag and drop

dnd-kit is used in three places only (decision of 2026-12-08, D.5): the Tracker board, `SortableList` (profile items, theme section order, dossier order, rounds) and nothing else. Every drag has a keyboard path and a menu path (**Move to…**, Alt+↑/↓). Files dropped from the desktop (Add a job image, Documents upload) use the native drop events with a visible drop zone that is also a button for the file picker.

## 4. Screen → component check

The components each screen needs beyond the shell (`sidebar`, `WorkspaceSwitcher`, `AiStatus`, `PageHeader`, `StatusBanner`, palette). D.6 wireframes use these names.

| # | Screen | Components |
| --- | --- | --- |
| 1 | Welcome | `toggle-group` (language), `button`, `alert` (folder refused) |
| 2 | Onboarding | step indicator (`ol` of steps), `ModelPicker` ×2 (primary, backup), `CostLabel`/`PrivacyLabel`/`OpennessLabel`, `ProgressRun` (model download), `switch` (Keep my data on this device), `field`s, `EmptyState blocked` |
| 3 | CV import review | `resizable`, `PdfPreview` (highlights), `ImportReviewItem`, `alert-dialog` (Confirm all) |
| 4 | Home | `HomeCard`, `item`, `DeadlineCountdown`, `FitBadge`, `StatusBadge`, `ReadinessBadge`, `EmptyState card` |
| 5 | Inbox | `JobList`, `FitBadge`, `DismissMenu`, filters (`popover`), Add a job `dialog`, `EmptyState` (page, filtered) |
| 6 | Find me … results | `ProgressRun`, `JobList`, `FilterResult`, `WhatWillBeSent` |
| 7 | Job detail | `CompanyHeader`, `AtAGlance`, `CriteriaCheck`, `FitBadge` + `ScoreExplainer`, `CoverageTable` (required / preferred), `SalaryBar`, `MarkdownView`, `DismissMenu`, `EmptyState blocked` |
| 8 | Sources | `item` lists, `dialog` (saved search), `CostLabel`, `EmptyState` |
| 9 | Run log | `accordion`, `data-table`, `FilterResult`, `CostLabel` |
| 10 | Tracker board | `TrackerBoard`, `RoundsChain` mini, `DeadlineCountdown`, `FitBadge` |
| 11 | Tracker table | `data-table`, `StatusBadge`, `RoundsChain` mini, `FitBadge` |
| 12 | Contacts | `data-table`, `avatar`, `combobox` (merge) |
| 13 | Offers | `table`, `SalaryBar` |
| 14 | Application workspace | `tabs`, `StatusBadge`, `DeadlineCountdown`, `FitBadge`, `ChecklistItem`, `RoundsChain`, `CoverageTable compact`, Mark as submitted `dialog`, `alert` (CV changed, no archive), `select` (CV variant, recommended preselected), Download all (zip) |
| 15 | Round panel | `sheet`, `RoundsChain` (header), `date-picker`, `MarkdownEditor`, `WhatWillBeSent` (prep pack), `alert-dialog` (failed) |
| 16 | Tailoring | step 1: `CvBrief`; step 2: `resizable` (three panels), `ProfileMapping`, `DiffReview` per section, `GroundingNote`, `CoverageTable compact`, `PdfPreview`, `ProgressRun` |
| 17 | Profile editor | `SortableList`, `BilingualField`, `accordion`, "Not confirmed" badge, `EmptyState card` |
| 18 | Criteria | `field`s, `slider` + inputs, `DiffReview` (suggestion) |
| 19 | Writing style | `MarkdownEditor`, `EmptyState card` |
| 20 | CV library | `card` grid, `aspect-ratio` thumbnails, `ReadinessBadge`, `dropdown-menu`, `EmptyState` |
| 21 | Variant editor | `resizable`, master profile tree (`SortableList` + `checkbox`), `PdfPreview`, `toggle-group` (DE/EN), `ReadinessBadge`, AI draft actions (Write a summary, Rephrase bullets), review mode sections |
| 22 | Theme editor | `field`s, `SortableList` (section order), `PdfPreview` |
| 23 | Letters & messages | `item` list grouped, `ReadinessBadge`, `EmptyState` |
| 24 | Letter / message editor | `resizable`, `MarkdownEditor` + `SelectionAssist`, `PdfPreview`, `DiffReview compare`, `GroundingNote`, `ProgressRun` |
| 25 | Documents | `card`/`item` list with type, pages and size, `aspect-ratio`, drop zone, `PdfPreview`, Tools `dropdown-menu`, `EmptyState` |
| 26 | Dossier builder | `SortableList`, `ChecklistItem` (pre-selection), `progress` (size), `PdfPreview` |
| 27 | Statistics | `chart` with "View data" `table`, `select` (period), `EmptyState` per chart |
| 28 | Repair Center | `item` list, `alert`, `alert-dialog` (discard), `EmptyState` |
| 29 | Settings | `tabs`/sub-nav, `field`s, `switch`, `ModelPicker` ×2, `CostLabel`/`PrivacyLabel`/`OpennessLabel`, `ProgressRun`, `WhatWillBeSent` (what's sent page) |

## 5. Principles traded off

- **Calm over busy (3) vs Every number is explained (4):** explanations live behind a click (`ScoreExplainer`) rather than on the card; the badge's tooltip gives a one-line summary on hover and focus, so nothing needs a click just to be read.
- **Calm over busy (3):** the mini RoundsChain doesn't pulse, though the full chain does (spec §9 describes the pulse for the full graph only).
- **Keyboard-first (6) vs Base UI defaults:** hover-card is not used at all, because hover-only content can't be reached by keyboard.
- **Status never by colour alone (5):** diff colours are paired with underline and strike-through, which makes the diff heavier than colour alone would.
