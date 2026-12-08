# Third-party notices

career-aid is licensed under the [MIT licence](LICENSE). This file lists third-party material that is bundled with the app or copied into this repository, with its licence. Dependencies installed through pnpm are checked against the licence allowlist in [decision 0007](docs/decisions/0007-licence-policy.md); the material they bring into a release is listed here once the app ships.

## Shipped with the app

Nothing yet. The first release (v0.1.0) adds the Electron runtime, the Typst CLI binary, the Inter font and the Lucide icons, each with its licence.

## In the repository only (design files, not shipped)

| Material | Where | Version | Licence | Copyright |
| --- | --- | --- | --- | --- |
| Inter font (static TTFs) | `docs/design/templates/fonts/` | 4.1 | [SIL Open Font License 1.1](docs/design/templates/fonts/OFL.txt) | © 2016 The Inter Project Authors ([rsms/inter](https://github.com/rsms/inter)) |
| Lucide icons (inline SVG paths) | `docs/design/mockups/icons.js` | lucide-static 1.89.0 | [ISC](https://github.com/lucide-icons/lucide/blob/main/LICENSE) | © Lucide Contributors |

The design mock-ups also load Inter from Google Fonts at view time; that copy is not stored in the repository.
