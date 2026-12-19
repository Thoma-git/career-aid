# 0040 — Locale presets

Status: accepted · 2026-12-19 · Roadmap: M1.12, M1.14, M3, M5, M8.3 · Spec: §15 "Locale presets" and "Languages", §11 "Writing rules", §14 (Gemini region label) · Builds on: [0027](0027-data-schema-conventions.md), [0028](0028-data-file-schemas.md)

## Context

Spec §15 lists five locale presets and what each sets, in prose: spelling, date style, currency, workload in %, the 13th salary, photo and personal details on the CV, reference letters, the dossier, the letter format and the closing line. It says presets only set defaults, and that dates, numbers and currency are formatted with `Intl`. It doesn't say how the defaults are shaped, which `Intl` locale `en-international` uses, what currency it starts with, or what a folder gets whose preset has no defaults yet (de-DE, de-AT and en-CH arrive in M8.3). The owner chose all four recommendations in the M1.12 question round on 2026-12-19.

## Decision

- **One typed record per preset.** `LocaleDefaults` (`packages/core/src/locale/presets.ts`) holds the preset's `id`, its `intlLocale`, `documentLanguage`, `swissSpelling`, the default `currency`, `workloadInPercent`, `thirteenthSalaryCommon`, CV defaults (`photo`, `personalDetails`, `maxPages`, the same shape as a `Theme`), letter defaults (`format`: `swiss` or `plain`, and `closing` per document language), `referenceLettersExpected`, `singlePdfDossier`, and `region`, the ISO country for region-dependent labels (`null` means show the stricter label). The records are code, frozen, and not stored in the data folder: the manifest's `locale` names one, and `presetOf(manifest)` returns it.
- **de-CH** (the default, `DEFAULT_LOCALE`): `de-CH` formatting, German documents, Swiss spelling, CHF, workload in %, 13th salary common, photo on, no personal details, two pages, the Swiss letter format, "Freundliche Grüsse", reference letters expected, one-PDF dossier, region `CH`.
- **en-international**: `en-GB` formatting ("4 December 2026", day before month), English documents, EUR, no photo, no personal details, one page, plain letter format, "Kind regards", no reference letters, region `null`.
- **A closing line in every document language.** Each preset has a closing for German and English, so a German letter under `en-international` still closes in German ("Mit freundlichen Grüßen", standard spelling, since the preset has no Swiss spelling).
- **Fallback until M8.3.** `presetFor(locale)` returns `{ requested, defaults, fallback }`. de-DE and de-AT borrow de-CH's defaults, and en-CH borrows en-international's, with `fallback: true`, so a hand-edited manifest still opens. First run (M1.14) offers only the two finished presets.
- **Intl helpers** (`packages/core/src/locale/format.ts`) take the preset: `formatDate` (a day in full, "4. Dezember 2026", or a month alone, "Dezember 2026"), `formatPlaceDate` ("Luzern, 4. Dezember 2026"), `formatNumber`, `formatMoney` (the preset's currency unless the amount names its own; cents only when there are any), and `formatPercent` (a share of 0–100). Dates are calendar dates formatted in UTC, so no time zone shifts the day. A date that fails the `ISODate` schema throws a `RangeError`. Formatters are cached per locale and options, since lists and the live preview format many values. Percent keeps what `Intl` writes ("80%"), without forcing the Swiss space.

## Consequences

- Nothing reads the presets yet. M1.14 writes the chosen `locale` into a new manifest; M3 starts new themes from `cv`; M5 uses `letter`, `referenceLettersExpected` and `singlePdfDossier`; salary estimates (M4) use `currency` and `thirteenthSalaryCommon`; the AI settings use `region`.
- M8.3 adds three records to `FINISHED_PRESETS` and drops their `FALLBACK` entries; a folder that used a fallback then gets its own defaults. Since presets only set defaults for new things, nothing already saved changes.
- Node and Electron ship full ICU, so the `Intl` output is the same in main and renderer. Exact strings depend on the ICU version (de-CH groups digits with `'` in current ICU), so tests compare grouping against `Intl` itself.
