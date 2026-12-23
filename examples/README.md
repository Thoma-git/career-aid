# Examples

Everything here belongs to **Jane Doe**, the fictional persona every demo, screenshot, test and eval uses ([`docs/design/persona.md`](../docs/design/persona.md)). All names, employers, schools, addresses, emails (`example.com`) and phone numbers (`+44 7700 900xxx`) are fictional. Real data never goes here; the privacy guard (decision 0017) enforces that.

## `jane-doe/`

A career-aid data folder with the layout of spec §4. The app's **Try with example data** opens a temporary copy of it (M1.14).

So far it holds the manifest `career-aid.json`, Jane's master profile `profile/profile.yaml` (German and English) and her criteria `profile/criteria.yaml` (M1.17); the other directories are still empty, each held in git by a `.gitkeep`. CI opens the folder with the app's validation and expects no issues (`apps/desktop/src/main/platform/open-folder.test.ts`), and checks Jane's data itself in `scripts/examples/jane-doe.test.ts`. Later steps fill in the rest:

| Step | Adds |
| --- | --- |
| M1.17 ✓ | Profile, criteria; the folder is validated in CI from here on |
| M2–M5 | Themes (including the manifest's `defaultThemeId`), CV variants, companies, jobs, evaluations, applications, letters, documents |
| M6–M8 | Search runs, saved searches, watchlist, reminders, usage log; the complete set of spec §16 |

Notes:

- `defaultThemeId` already names the theme new CV variants start with; the theme file `cv/themes/<id>.yaml` with that id arrives with the CV themes (M3). Until then the reference dangles on purpose.
- `createdWithAppVersion` stays `0.0.0`, the version the skeleton was written with.
- Ids are fixed ULIDs (`01M8R9W9Z8JANE…`, numbered by section) so tests and screenshots stay stable. A new item takes the next free number in its section.
- The profile has no `photo` yet: the illustrated avatar (D.8) is added with the CV themes.
- App-written state (`.lock`, `.backups/`, `.quarantine/`, `.git/`) is not part of the example. The `.gitkeep` files are; validation (M1.9) must ignore them.
