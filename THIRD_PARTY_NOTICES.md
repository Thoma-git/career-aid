# Third-party notices

career-aid is licensed under the [MIT licence](LICENSE). This file lists third-party material that is bundled with the app or copied into this repository, with its licence. Dependencies installed through pnpm are checked against the licence allowlist in [decision 0007](docs/decisions/0007-licence-policy.md); the material they bring into a release is listed here once the app ships.

## Shipped with the app

| Material | Where | Version | Licence | Copyright |
| --- | --- | --- | --- | --- |
| Inter variable font (WOFF2) | `@fontsource-variable/inter`, bundled into the renderer | 5.3.1 | [SIL Open Font License 1.1](docs/design/templates/fonts/OFL.txt) | © 2016 The Inter Project Authors ([rsms/inter](https://github.com/rsms/inter)) |
| Lucide icons | `lucide-react`, bundled into the renderer | 1.89.0 | [ISC](https://github.com/lucide-icons/lucide/blob/main/LICENSE) | © Lucide Contributors |
| Typst CLI | `resources/typst/` in the installers, downloaded from the [official release](https://github.com/typst/typst/releases/tag/v0.15.1) with a pinned SHA-256 (`scripts/fetch-typst`); its `LICENSE` and `NOTICE` are shipped beside it | 0.15.1 | [Apache-2.0](https://github.com/typst/typst/blob/main/LICENSE) | © Typst contributors |

The installers also contain the Electron runtime, whose `LICENSE.electron.txt` and `LICENSES.chromium.html` electron-builder puts beside the app.

## In the repository only (design files, not shipped)

| Material | Where | Version | Licence | Copyright |
| --- | --- | --- | --- | --- |
| Inter font (static TTFs) | `docs/design/templates/fonts/` | 4.1 | [SIL Open Font License 1.1](docs/design/templates/fonts/OFL.txt) | © 2016 The Inter Project Authors ([rsms/inter](https://github.com/rsms/inter)) |
| Lucide icons (inline SVG paths) | `docs/design/mockups/icons.js` | lucide-static 1.89.0 | [ISC](https://github.com/lucide-icons/lucide/blob/main/LICENSE) | © Lucide Contributors |

The design mock-ups also load Inter from Google Fonts at view time; that copy is not stored in the repository.
