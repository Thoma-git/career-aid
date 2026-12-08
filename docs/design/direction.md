# Visual direction: B · Calm workspace

Chosen by the owner on 2026-12-08 (roadmap P.0) from a direction board that showed the same Home screen with the same data in three looks:

| | Direction | Outcome |
| --- | --- | --- |
| A | Swiss / typographic | Not chosen |
| **B** | **Calm workspace** | **Chosen** |
| C | Warm editorial | Not chosen |

The board is a private canvas only the owner can open. This file and the copy in [`direction-board/`](direction-board/) record everything the later design steps need, so nothing depends on that link. The values below are **measured from the board**; D.4 turned them into tokens (light and dark) with the corrections listed under [Contrast](#contrast) applied: [`tokens.json`](tokens.json) and the [design sheet](design-sheet.html) are now the reference, and win wherever they differ from this page (decision 0014).

![Direction B, Home screen, light theme](direction-board/calm-workspace-home.png)

Source: [`direction-board/calm-workspace-home.html`](direction-board/calm-workspace-home.html) (static copy of the board's artboard; open it in a browser). All names and employers in it are fictional.

## In one sentence

Neutral greys, white rounded cards, pill badges, one muted indigo accent and Inter: a tidy workspace where colour only appears when something needs attention.

## Palette (light)

### Neutrals (zinc scale)

| Role | Hex | Used for on the board |
| --- | --- | --- |
| Page background | `#F6F6F7` | Main content area |
| Sidebar background | `#EFEFF1` | Navigation column |
| Surface | `#FFFFFF` | Cards, profile switcher, search field, active nav item |
| Subtle fill | `#F4F4F5` | Neutral badge ("Not reviewed") |
| Divider | `#F0F0F2` | Rows inside cards |
| Border | `#E4E4E7` | Card and control borders, count pill |
| Connector | `#D4D4D8` | Lines between RoundsChain nodes |
| Placeholder / unknown | `#A1A1AA` | Dashed "unknown" node (fails 3:1, see below) |
| Muted text | `#71717A` | Secondary lines, dates, captions |
| Secondary text | `#52525B` | Sidebar footer, durations, neutral badge text |
| Nav text | `#3F3F46` | Sidebar links |
| Text | `#18181B` | Headings and body |

### Accent

| Role | Hex | Notes |
| --- | --- | --- |
| Accent | `#4F5BD5` | Muted indigo. Logo mark, profile stripe, time of the next event, current RoundsChain node, links |
| Accent text on tint | `#3B44A8` | "Good" fit badge text |
| Accent tint | `#EEF0FB` | "Good" fit badge background |

The board offered two alternative accents as a switch: teal `#0F766E` and graphite `#52525B`. They are candidates for the per-profile accent stripe palette in D.4; the app accent stays indigo.

### Status

| Meaning | Text | Background | On the board |
| --- | --- | --- | --- |
| Positive / strong / local | `#1E6B34` | `#E6F4EA` | "Strong · 82" badge, "Local only" badge |
| Passed (graphic) | `#2F8A4A` | — | Filled RoundsChain node |
| Warning / needs work | `#92400E` | `#FEF3C7` | "Needs work" badge |
| Deadline soon | `#B45309` | — | "2 days" in Today |
| Neutral / not reviewed | `#52525B` | `#F4F4F5` | "Not reviewed" badge |

Error/failed red, dismiss, and the remaining RoundsChain states (failed, planned, cancelled) were not on the board; D.4 defines them in the same style (text-on-tint pills, darker text than tint).

## Type

- **Family:** Inter (bundled in the app from M0.8; the board loads it from Google Fonts), fallback `system-ui, sans-serif`. Weights 400, 500, 600, 700.
- **Base:** 14 px, line height 1.45.

| Use | Size | Weight | Extra |
| --- | --- | --- | --- |
| Page title (h1) | 26 px | 600 | line height 1.2, letter spacing −0.01em |
| App name | 15 px | 600 | |
| Card title (h2) | 14 px | 600 | |
| Body, list titles | 14 px | 500 (titles) / 400 | |
| Caption, badges, kbd hints | 12 px | 400 / 600 (badges) | |

Hierarchy comes from weight and colour more than size: the board uses only four sizes.

## Shape

| Element | Radius |
| --- | --- |
| Badges, count pills | 999 px (pill) |
| Cards | 14 px |
| Controls (buttons, search, profile switcher) | 10 px |
| Nav items | 8 px |
| Logo mark | 7 px |
| Keyboard hint (`Ctrl K`) | 5 px |
| Profile accent stripe | 4 × 28 px, radius 2 px |

## Space and layout

- Sidebar 220–240 px, padding 20 × 14 px, groups 22 px apart, nav items 2 px apart (8 × 10 px padding).
- Main area padding 32 × 40 px; sections 24 px apart; card grid gap 20 px (two columns on Home).
- Cards: padding 18 × 20 px; list rows 10 px vertical padding with 14 px gaps, separated by 1 px dividers.
- Spacing values seen: 2, 6, 10, 14, 16, 20, 22, 24, 32, 40 px. D.4 rounds these into a 4 px-based scale.

## Elevation

Flat. Cards are separated by a 1 px `#E4E4E7` border and white against grey, not by shadows. The only shadow is on the active nav item: `0 1px 2px rgba(0,0,0,0.06)`. Dialogs and popovers (not on the board) get one soft shadow level in D.4.

## Signature elements

- **Profile switcher** at the top of the sidebar: a white card with the profile's accent stripe, name and data-folder path.
- **Local only** badge and the active AI model at the bottom of the sidebar.
- **Command search** in the page header with its `Ctrl K` hint.
- **Pill badges** that pair a word with a number ("Strong · 82").
- **Mini RoundsChain** (dots and connectors) on application rows.

## Contrast

Measured with the WCAG 2 formula on the board's colours (light theme).

| Pair | Ratio | Result |
| --- | --- | --- |
| Text `#18181B` on surface / page / sidebar | 17.72 / 16.40 / 15.43 | Pass |
| Secondary `#52525B` on surface / sidebar | 7.73 / 6.73 | Pass |
| Nav text `#3F3F46` on sidebar | 9.09 | Pass |
| Muted `#71717A` on surface | 4.83 | Pass |
| **Muted `#71717A` on page** | **4.47** | **Fail** (date line under the page title) |
| **Muted `#71717A` on sidebar** | **4.21** | **Fail** if used there |
| Accent `#4F5BD5` on surface, white on accent | 5.54 | Pass |
| Deadline `#B45309` on surface | 5.02 | Pass |
| Badges: Strong / Good / Not reviewed / Needs work | 5.76 / 7.17 / 7.03 / 6.37 | Pass |
| Passed node `#2F8A4A` on surface (non-text, needs 3:1) | 4.33 | Pass |
| **Unknown node `#A1A1AA` on surface (non-text, needs 3:1)** | **2.56** | **Fail** |
| Card border `#E4E4E7` on surface | 1.27 | Decorative only; cards also differ by background |

**Corrections for D.4:**

- Muted text → `#67676F` (5.61 on surface, 5.19 on page, 4.88 on sidebar), so muted text passes on every surface.
- Unknown / placeholder graphics → `#8A8A93` (3.42 on surface).
- Ranges and percentages use non-breaking spaces: the board breaks "Data Analyst 40–60 %" after the dash (see the screenshot), which principle 7 rules out.

## Settled in D.4

The dark theme, focus ring, error red, motion, dialog shadow, the full RoundsChain set and the workspace stripe palette are in [`tokens.json`](tokens.json) and shown in the [design sheet](design-sheet.html) (decision [0014](../decisions/0014-design-tokens.md)).

## Settled in D.7

The high-fi mock-ups in [`mockups/`](mockups/index.html) (Home, Variant editor, Tracker board, light and dark) apply the tokens to real screens and fix the visual language: colour by meaning only, one filled button per screen, one look for AI drafts, surfaces stepped by lightness, the focus ring on cards as well as controls. Their `index.html` lists the rules; the screenshots are in [`mockups/screens/`](mockups/screens/).

See also [`principles.md`](principles.md).
