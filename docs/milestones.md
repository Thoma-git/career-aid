# career-aid — Milestone evidence

Evidence for [`roadmap.md`](roadmap.md): the development baseline, spike results with their numbers, and one demo note per milestone gate. The roadmap says what is done; this file says what was measured. This file is public: no real personal data, and no third-party posting text (only counts and rates).

---

## Development baseline

The dev machine as set up in P.4 (2026-12-08, PR #5): Ubuntu 26.04.1, x86_64, GNOME on Wayland, AMD iGPU, 30 GB RAM.

| Tool | Version | Installed how |
| --- | --- | --- |
| Node | 24.17.0 (corepack 0.35.0) | Already present |
| pnpm | 12.28.0 | `corepack install -g pnpm@12.28.0`; the repo pins its own version through `packageManager` from M0.2 |
| Typst CLI | 0.15.1 (9dfd3a08) | Official release `typst-x86_64-unknown-linux-musl.tar.xz` into `~/.local/bin` |
| gitleaks | 8.30.1 | Official release, checked against the official `checksums.txt`, into `~/.local/bin` |
| smem | 1.5-5 | apt |
| GNOME Boxes | 49.1 | apt; `/dev/kvm` available |
| Ollama | 0.21.1, smoke model `gemma4:e2b` | Already present |
| Docker | 29.9.2 | Already present (local SearXNG in M4/M6) |
| gh | 2.46.0 | Already present |
| typescript-language-server | 6.1.0 | npm global (P.1) |

Typst publishes no checksum file. SHA-256 of the archive downloaded in P.4, for CI to pin (decision 0006):

```
a6d077d0a95eed5a2eba715b2dae06be954f624ccbf85758a03f389ded33118c  typst-x86_64-unknown-linux-musl.tar.xz
```

---

## M0 spikes

Each spike records: date, PR, setup, numbers, verdict (pass / fail / pass with caveats), and what it changes in later steps. A failed spike is raised with the owner before M1.

### S1 — Linux smoke and footprint (M0.12)

2026-12-09 · PR #35 · Verdict: **pass with caveats**

**Setup.** The owner's laptop: Ubuntu 26.04.1, GNOME on Wayland (Electron chose Ozone/Wayland by itself), AMD iGPU, display scale 2 (1920×1080 logical). Electron 45.6.1 (Chrome 156). Spike app in `spikes/s1/` with the app's renderer settings (sandbox, context isolation) and its release CSP served over `app://`. Run by the owner in a normal terminal with the `career-aid-dev` AppArmor profile from `CONTRIBUTING.md`; the GPU feature line was not recorded.

**Smoke test (owner, all passed with no environment-variable workarounds).**

| Check | Library | Result |
| --- | --- | --- |
| Dialog, nested dialog, alert dialog: backdrop, focus trap, Esc closes only the top one, focus returns | `@base-ui/react` 1.9.0 | Pass |
| 3,000-row virtual list: wheel, touchpad, scrollbar, PgDn/End | `@tanstack/react-virtual` 3.14.32 | Pass: smooth, 60 fps, longest frame 17 ms |
| Swiss German dead keys (^ ´ ` ¨ ~, ^ + space), AltGr+e, ä ö ü | CodeMirror 6 (`codemirror` 6.0.2) | Pass, after the CSP fix below |
| A Typst-made page: sharp at scale 2, text selectable | `react-pdf` 11.1.0 / `pdfjs-dist` 6.5.438 | Pass: first page in 51 ms; worker served from `app://` under the CSP |
| Bar and line chart, tooltips | `recharts` 3.11.3 | Pass |

**Idle memory after 10 minutes** (`smem`, whole process tree, untouched window; `spikes/s1/measure.sh`):

| Build | USS | PSS | RSS | Processes |
| --- | --- | --- | --- | --- |
| Spike (all five libraries loaded, Machine tab open) | 147 MiB | 268 MiB | 676 MiB | 7 |
| career-aid shell, release build (`linux-unpacked`, fuses set) | 151 MiB | 277 MiB | 697 MiB | 7 |

PSS is the fair total (shared pages counted once across processes). Largest parts in the release build: main 102 MiB, renderer 62 MiB, GPU process 60 MiB, utility (network service) 24 MiB, three zygotes 29 MiB.

**Installer sizes** (`pnpm --filter @career-aid/desktop dist`, version 0.0.0, Typst 0.15.1 bundled):

| Artifact | Size |
| --- | --- |
| AppImage (static runtime) | 142.2 MB |
| deb | 121.3 MB (installed: 329 MiB) |
| of which Typst binary | 54 MB unpacked |

NSIS and dmg are not built until M9 (decision 0025), so their sizes are recorded then.

**Findings.**

1. **CodeMirror and the strict CSP.** CodeMirror injects its styles as a `<style>` element, which `style-src 'self'` blocks: the editor renders without layout and Chromium logs a CSP violation. Mounting the editor in a shadow root (`EditorView({ root: shadowRoot, parent: shadowRoot })`) makes it use constructed stylesheets, which the CSP allows: no violation, correct layout, dead keys fine. The CSP stays as it is; `MarkdownEditor` (components.md) mounts in a shadow root.
2. **react-pdf's worker** must be imported as a bundled asset from a direct `pdfjs-dist` dependency at the version react-pdf pins (`pdfjs-dist/build/pdf.worker.min.mjs?url`); a `new URL(…, import.meta.url)` on a transitive dependency doesn't resolve under pnpm.
3. **The agent's shell inside the VS Code snap** reports software compositing (`gpu_compositing: disabled_software`); GPU numbers and memory measured there are not representative. Measurements are taken in a normal terminal.

**What it changes.** No flip (research report, flip table): the owner set no hard size or memory limit, Electron needed no GPU flags on Wayland, and scrolling is smooth. M5.8 (letter editor) mounts CodeMirror in a shadow root. M8 (statistics) checks shadcn's `chart` under the CSP before using it: its `ChartStyle` writes colour variables through an inline `<style>` element, which the CSP would block the same way.

### S2 — Typst CLI (M0.13)

Pending.

### S3 — Keychain (M0.14)

Pending.

### S4 — OS integration (M0.15)

Pending.

### S5 — AI streaming and capture (M0.16)

Pending.

### S6 — Data scale and CI (M0.17)

Pending.

### S7 — Local model quality (M0.18)

Pending.

---

## Demo notes

One note per milestone gate: release candidate demoed, what was built, what was measured, the demo checklist result, known gaps.

### M0 — v0.1.0

Pending.
