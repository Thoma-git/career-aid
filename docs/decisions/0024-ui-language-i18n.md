# 0024 — UI language: bundled i18next files, typed keys, checks in `pnpm lint`

Status: accepted · 2026-12-09 · Roadmap: M0.9 · Spec: §15, §17 M0; decisions 0008, 0022, 0023 · Amends: 0008 (typed keys), 0023 (item 5, Settings start page)

## Context

M0.9 brings i18next to the shell: German and English, typed keys, extraction, a lint against hard-coded UI strings and against "ß" in the German file (`voice-and-copy.md` §2), and a language switcher. The spec says what (§15: all strings in translation files, adding a language = adding a file) but not where the choice is kept before app settings exist (M1), how keys are typed, which tool owns which check, or where the switcher sits. The owner settled these on 2026-12-09.

## Decision

1. **Files.** One file per language, `src/renderer/src/locales/en.json` and `de.json`, one namespace, nested keys named by place and purpose (`tracker.empty.title`). They are bundled and loaded synchronously before the first render: no backend, no fetch, nothing new in the CSP. German is written once, in Swiss Standard German.
2. **The choice.** `lib/language.ts` keeps it in `localStorage` under `career-aid.language` until app settings exist (M1). With nothing stored, the app follows the OS: German when the first OS language is German (`de`, `de-CH`, …), otherwise English. `<html lang>` follows the choice.
3. **Typed keys.** `src/renderer/src/i18next.d.ts` declares `CustomTypeOptions` from `typeof en`. `t('nav.inbox')` is checked by `tsc` against the English file. There is no generated types file to go stale, so `i18next-cli types` isn't used (amends 0008, which named i18next-cli for typed keys).
4. **Texts by hand, checks by tool.** Both files are written by hand. `pnpm lint` runs `i18next-cli lint` (hard-coded JSX text and attributes, concatenation and placeholder mismatches as errors) and `i18next-cli extract --ci --dry-run`, which fails when a key the code uses is missing from either file, or a file holds a key the code doesn't use. Extract never writes placeholder text. `locales/locales.test.ts` checks what the tool doesn't: no "ß" in `de`, the same keys and placeholders in both files, no empty text, no exclamation marks.
5. **Keys stay literal.** The extractor reads `t('…')` calls, so lists such as the sidebar map hold `label: (t) => t('nav.inbox')` instead of a key string. Names that are never translated are constants: `APP_NAME`, `APP_MONOGRAM` and the language names (`Deutsch`, `English`, each in its own language).
6. **Switcher.** Settings → Language (spec §15 "Language & locale"; the document language and locale preset join in M1) and two palette actions ("Language: Deutsch", "Language: English"). Nothing new in the sidebar, which the approved mock-up keeps free of it. Language comes before Appearance in Settings, as in the spec's page order, so `/settings` now opens on Language (amends 0023 item 5).
7. **Kitchen sink.** `src/dev/` stays English and outside the lint: it is a developer page that release builds drop.
8. **Context for translators** (`voice-and-copy.md` §6) goes in a code comment next to the `t()` call, since JSON has no comments.

## Consequences

- A new string is a key in both files plus a `t()` call. `pnpm lint` fails until all three agree, and `tsc` fails on a key that doesn't exist.
- A third language is one more JSON file, one entry in `LANGUAGES`, `locales` in `i18next.config.ts` and a name in `LANGUAGE_NAMES`.
- E2E tests launch the app with a fixed OS language (`systemLanguage`, English by default), so a developer's own locale can't change what they see.
- `@swc/core`, i18next-cli's parser, gets no install script (`allowBuilds`): the script only fetches a WebAssembly fallback when the native binary is missing.
- M1 moves the stored choice into app settings and adds the Welcome screen's language step (IA §4 #1); the store's API stays.
