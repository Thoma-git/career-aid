# CV and letter template sketches

Roadmap D.8 · Spec §10 (themes and templates), §11 (Swiss letter format), §15 (locale presets) · Decision [0006](../decisions/0006-typst-cli.md) (Typst CLI)

These are the first versions of the three CV templates and the cover-letter template, written in Typst and filled with Jane Doe's data ([`persona.md`](persona.md)). They are sketches: they fix the look, the layout rules and a first render-model shape. Later steps build on the sources directly:

| Step | Takes from here |
| --- | --- |
| M0.13 (spike S2) | `classic-en` as the 2-page Jane Doe CV for timing, determinism and page images |
| M2.13 | The CV sources to build the fictional `examples/jane-doe-cv.pdf` |
| M3.1 | The draft render model below, as the starting point for `docs/templates.md` |
| M3.2 | `fonts/` (Inter, OFL-1.1) and the compile flags in `build.sh` |
| M3.3, M3.4 | `classic.typ`, then `sidebar.typ`, `compact.typ` and `letter.typ`, and the shared `theme.typ` |

## Files

All in [`templates/`](templates/):

| Path | What it is |
| --- | --- |
| `theme.typ` | Shared parts: input loading, page and PDF metadata, the header CV and letter share, entries, label/text pairs, photo |
| `classic.typ`, `sidebar.typ`, `compact.typ` | The three CV templates |
| `letter.typ` | The cover letter (Swiss format) |
| `data/*.json` | Render models: `cv.en-ch`, `cv.de-ch`, `letter.de-ch`, `letter.en-ch` |
| `themes/*.json` | Theme parameters, one per built-in template (fields from spec §5 `Theme`) |
| `assets/avatar.svg` | Jane's photo placeholder: a neutral illustrated figure, no face |
| `fonts/` | Inter 4.1 static TTFs (Regular, Italic, Medium, SemiBold, Bold), `OFL.txt` and `SHA256SUMS` |
| `build.sh` | Compiles every render twice, checks the PDFs are byte-identical, then writes PNG pages |
| `out/` | The committed PDFs and 110 dpi PNG pages; regenerate with `build.sh` |

Build:

```bash
docs/design/templates/build.sh
```

It runs `typst compile --root . --ignore-system-fonts --font-path fonts --input model=… --input theme=…` with `SOURCE_DATE_EPOCH` fixed to 2026-12-09, as decision 0006 asks of the app. With Typst 0.15.1 all five renders are byte-identical across two runs.

## The renders

| Render | Template | Model | Theme | Pages |
| --- | --- | --- | --- | --- |
| `classic-en` | classic | `cv.en-ch` | classic (Libertinus Serif, indigo, 11 pt, no photo) | 2 |
| `sidebar-de` | sidebar | `cv.de-ch` | sidebar (Inter, indigo, 9.5 pt, photo) | 2 |
| `compact-en` | compact | `cv.en-ch` | compact (Inter, teal, 9 pt, no photo) | 1 |
| `letter-de` | letter | `letter.de-ch` | sidebar | 1 |
| `letter-en` | letter | `letter.en-ch` | classic | 1 |

The two letters use different themes on purpose: the letter takes the font, accent and header of whatever theme the CV uses (spec §10), so the same `letter.typ` matches every CV.

### classic

One column, conservative. Libertinus Serif (built into Typst, so no font file is needed), name large at the top, contact on one line, an accent rule, then sections with upper-case accent headings and a thin rule. Dates and workload sit right-aligned beside each entry title. Two pages for Jane; the footer shows "Jane Doe · Page n of N" only when there is more than one page.

![classic, page 1](templates/out/classic-en-1.png)
![classic, page 2](templates/out/classic-en-2.png)

### sidebar

Two columns. A tinted band (the accent at 10 %) on the left holds the photo, contact, personal details, skills, languages and interests; the main column holds name, headline and every other section in model order. The German version tests long compounds ("Werkstudierendenstelle", "Aufenthaltsbewilligung"), which wrap without overflowing at 9.5 pt. Which sections go to the sidebar is fixed in the template (`skills`, `languages`, `interests`); the theme's section order still applies within each column.

The de-CH preset prints no nationality or permit by default (spec §15); this theme turns both on to show where personal details go.

![sidebar, page 1](templates/out/sidebar-de-1.png)
![sidebar, page 2](templates/out/sidebar-de-2.png)

### compact

One column, dense, ATS-friendly: no photo, no icons, no side columns, so text extraction reads top to bottom in one order (checked with `pdftotext`). Header on one line (name left, contact right), entry title and organisation on one line, skills and languages as inline "Label: text" runs. Jane fits on one page at 9 pt, with room left for a longer tailored variant. The teal accent (`#0F766E`, one of the profile accent options) shows that the accent is a theme parameter.

![compact](templates/out/compact-en-1.png)

### letter

Swiss window-envelope layout (SN 010130, window on the right), as spec §11 describes for `de-CH`:

| Part | Position and rule |
| --- | --- |
| Header | The theme's header: name, headline, contact line, accent rule. Doubles as the sender block |
| Return-address line | Small, underlined, directly above the recipient, so it shows through the window |
| Recipient | 118 mm from the left edge, 50 mm from the top, 75 × 45 mm. The space above the date has a fixed height, so the recipient never moves |
| Place and date | "Luzern, 9. Dezember 2026" / "Lucerne, 9 December 2026", from the locale preset |
| Subject | Bold, no "Betreff:" |
| Salutation | With the contact's name. German Swiss style has no comma ("Sehr geehrte Frau Muster"), and the first paragraph starts with a capital |
| Body | Structure from spec §11: why this role → evidence mapped to requirements → practicalities (start date, workload, studies) → short close |
| Closing | "Freundliche Grüsse" (ss, never ß) / "Kind regards", space to sign, name |
| Attachments | "Beilagen: …" / "Enclosures: …", generated from the application checklist |

Margins: 25 mm left, 20 mm right, 15 mm top. The letter is addressed to the fictional *Statistikamt Zentralschweiz* (the statistics-heavy role of spec §10) and claims nothing Jane's profile doesn't contain; in particular, no R.

![letter, German](templates/out/letter-de-1.png)
![letter, English](templates/out/letter-en-1.png)

## Rules every template follows

- **Input only from the render model and theme.** No Jane Doe text, ids or logic in `.typ` files; templates only lay out what the model gives them (spec §10).
- **Real headings.** Section titles are Typst headings, so the PDF has an outline, tags and standard section headings that text extraction and ATS parsers find. Typst writes a tagged PDF.
- **PDF metadata.** Title, author and keywords come from `model.meta`; the creation date comes from `SOURCE_DATE_EPOCH`.
- **Selectable text.** Everything except the photo is text; contacts are links.
- **Fonts only from the bundle.** `--ignore-system-fonts` plus `fonts/`. Typst's built-in fonts (Libertinus Serif, New Computer Modern, DejaVu Sans Mono) are always available too.
- **Language.** `text(lang:, region: "ch")` from the model, so hyphenation and quotes follow the language.
- **No overflow logic in templates.** The template renders everything it gets; the app counts pages and shows the overflow warning against `maxPages` (spec §10).

## Draft render model

Templates read two JSON files, passed as `--input model=<path>` and `--input theme=<path>` (paths from the Typst root). Splitting content from theme lets several themes render the same variant without copying it; M3.1 decides whether the app merges them into the single `model.json` that decision 0006 mentions.

**CV model** (`kind: "cv"`): all text resolved for one language, no ids.

```jsonc
{
  "kind": "cv", "lang": "en", "locale": "en-CH",
  "meta": { "title": "…", "author": "…", "keywords": ["…"] },
  "labels": { "page": "Page", "of": "of" },          // UI words the template prints
  "person": {
    "name": "…", "headline": "…", "photo": "/assets/avatar.svg",   // photo path, or absent
    "contact": [{ "kind": "email|phone|web|code", "text": "…", "url": "…" }],
    "details": [{ "label": "…", "text": "…" }]        // already filtered by the theme's personalDetails
  },
  "sections": [                                       // in the variant's order; titles resolved
    { "kind": "summary|interests", "title": "…", "text": "…" },
    { "kind": "experience|education|projects|awards|references|…", "title": "…",
      "entries": [{ "title": "…", "org": "…", "place": "…", "dates": "…", "note": "…",
                    "text": "…", "bullets": ["…"] }] },   // every field but title optional
    { "kind": "skills|languages", "title": "…", "pairs": [{ "label": "…", "text": "…" }] }
  ]
}
```

A section carries exactly one of `text`, `entries` or `pairs`; `kind` is there so a template can place a section (the sidebar does), not to change how it renders. Dates are already formatted for the locale ("Feb 2026 – now", "02/2026 – heute").

**Letter model** (`kind: "letter"`): `person` (name, headline, contact, `address` lines), `recipient` (lines), `placeDate`, `subject`, `salutation`, `body` (paragraphs), `closing`, `signature`, `attachments` (`label`, `items`).

**Theme** (spec §5 `Theme`, the fields the sketches use): `template`, `accentColor`, `font`, `baseSizePt`, `marginsMm`, `photo`, `maxPages`. `personalDetails`, `dateFormat` and `sectionOrder` are applied by the render-model builder before the template sees the model, which keeps templates free of logic.

## Notes for later steps

- **Jane's bullets.** The sketches give Jane's experience and projects concrete bullets (about 40 students, auto-graded notebooks, SQL views). They fit `persona.md` and should become her master-profile bullets in `examples/jane-doe/`, so CV, letter and data agree.
- **Fonts.** Inter came from the official `rsms/inter` v4.1 release (`Inter-4.1.zip`, SHA-256 `9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e`; the release publishes no checksum of its own). `fonts/SHA256SUMS` lists the five TTFs. M3.2 lists them in `THIRD_PARTY_NOTICES.md`.
- **Sidebar page 2.** The tinted band continues on every page, empty after page 1. That keeps pages consistent; M3.4 may end it on page 1 if the owner prefers.
- **Letter header for the sidebar theme.** The letter uses the same header for every theme; only font and accent change. A sidebar-style letter (with a tinted band) is possible in M3.4 if the plain header looks too different.
- **Photo.** `assets/avatar.svg` is the placeholder behind `profile/photo.png` in `persona.md`; the example data can export it to PNG.
