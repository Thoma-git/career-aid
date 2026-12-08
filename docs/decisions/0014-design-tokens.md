# 0014 — Design tokens: one DTCG file, shadcn names, checked contrast

Status: accepted · 2026-12-08 · Roadmap: D.4

## Context

Roadmap step D.4 turns the chosen visual direction ([`direction.md`](../design/direction.md)) into light and dark tokens, which M0.8 then uses for the Tailwind theme. The spec doesn't say how tokens are stored, how they're named, or how the WCAG AA promise (spec §16, principle 5) is kept once the values start changing. The owner settled nine questions on 2026-12-08.

## Decision

1. **One source.** [`docs/design/tokens.json`](../design/tokens.json) is the only place token values live. It follows the W3C DTCG Design Tokens Format Module 2025.10: `$type`, `$value`, `$description`; colours as `{colorSpace: "srgb", components, hex}`; dimensions and durations as `{value, unit}`; aliases as `{path}`. `light` and `dark` are two top-level sets with the same keys.
2. **shadcn names.** Theme colours under `color.ui` use shadcn/ui's variable names (`background`, `card`, `primary`, `muted-foreground`, `ring`, `sidebar-*` …), so M0.8 maps them one to one. The brand indigo is `primary`; `accent` keeps shadcn's meaning: the hover fill. Our own groups sit next to it: `extra`, `tone`, `fit`, `readiness`, `status`, `rounds`, `filter`, `coverage`, `checklist` and `diff` (both added in D.5), `feedback`, `salary`, `workspace`.
3. **Five tones.** Every status set points at one of five tones (neutral, info, positive, warning, danger). Application status uses five tones for its ten states, not ten colours. Amber and red are kept for things that need action; a low fit is grey, not red.
4. **Checked, generated sheet.** [`build-design-sheet.mjs`](../design/build-design-sheet.mjs) (Node, no dependencies) checks the tokens and generates [`design-sheet.html`](../design/design-sheet.html). The build fails if light and dark keys differ, if an alias points outside its theme, if a text pair is below 4.5:1 or a graphic pair below 3:1, if passed and failed graphics differ by less than 10 L* under normal, protan or deutan vision, or if two workspace stripes are closer than ΔE 20. The HTML is committed so the sheet opens without running anything.
5. **Field borders reach 3:1.** Text fields, checkboxes and radios use `input` (`#8A8A93` light), which reaches 3:1 against their surface (WCAG 1.4.11). Card borders stay decorative, because cards also differ from the page by background.

## Consequences

- Change a token by editing `tokens.json` and running `node docs/design/build-design-sheet.mjs` (`--sync` fills colour components from hex, `--check` writes nothing). Commit both files.
- M0.8 generates the Tailwind v4 CSS (`:root`, `.dark`, `@theme inline`) from `tokens.json` rather than copying values. The contrast check can move into the app's test suite then.
- Components (D.5) use set names (`fit.strong`, `rounds.current`), never a tone or a hex value directly.
- `direction.md` keeps the board's measured values as history; where they differ, `tokens.json` wins.
