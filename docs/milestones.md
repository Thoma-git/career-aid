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

2026-12-09 · PR #36 · Verdict: **pass** for export, determinism and preview; page images pass, the smoke model reading them **fails** (handed to S7)

**Setup.** The owner's laptop (Ryzen 7 PRO 5850U, 8 cores / 16 threads, 30 GB RAM), run from the agent's shell. Typst 0.15.1 called the way decision 0006 says: a new process per compile, `--ignore-system-fonts`, the bundled fonts through `--font-path`, a fixed `SOURCE_DATE_EPOCH`, the render model as a JSON file through `--input`. The two 2-page D.8 CVs: classic (EN, Libertinus Serif) and sidebar (DE, Inter, photo). Spike script `spikes/s2/run.mjs`, 20 runs per case.

**Export** (20 cold compiles each, ms):

| CV | Output | Median | p95 | Max | 20 runs byte-identical |
| --- | --- | --- | --- | --- | --- |
| classic EN | PDF (49 KB) | 68 | 72 | 73 | yes |
| classic EN | SVG, 2 pages | 65 | 70 | 76 | yes |
| classic EN | PNG 144 ppi, 2 pages | 149 | 156 | 157 | yes |
| sidebar DE | PDF (59 KB) | 47 | 50 | 72 | yes |
| sidebar DE | SVG, 2 pages | 48 | 53 | 55 | yes |
| sidebar DE | PNG 144 ppi, 2 pages | 102 | 112 | 114 | yes |

The < 1 s requirement (spec §17 M3) holds by a factor of more than ten. The first run of each series was no slower than the rest.

**Preview latency** (model edited before each compile; what the user waits for = 300 ms debounce + compile, medians):

| Output after an edit | classic EN | sidebar DE |
| --- | --- | --- |
| SVG, all pages | 33 ms → 333 ms | 49 ms → 349 ms |
| SVG, page 1 only (`--pages 1`) | 33 ms → 333 ms | 48 ms → 348 ms |
| PNG 144 ppi, all pages | 81 ms → 381 ms | 101 ms → 401 ms |
| PNG 144 ppi, page 1 only | 124 ms → 424 ms | 97 ms → 397 ms |
| `typst watch`, edit to new page-1 PNG | 194 ms → 494 ms | 166 ms → 466 ms |

`--pages 1` saves nothing, because Typst lays out the whole document either way. `typst watch` (decision 0006's fallback) is slower than a cold compile: it waits on its own file-change debounce, and its first build takes 77–98 ms.

**PDF page images for a model** (decision 0006: a one-line Typst document places the page with `image(…, page: n)` and exports PNG):

| ppi | Page size | Time per page | Size per page |
| --- | --- | --- | --- |
| 72 | 595 × 842 | 26–67 ms | 31–175 KB |
| 110 | 909 × 1286 | 47–103 ms | 54–312 KB |
| 150 | 1240 × 1754 | 75–133 ms | 79–455 KB |

All three are sharp to the eye: text, diacritics (ä, ü) and dates read clearly at 110 ppi and up. The smoke model `gemma4:e2b` (Ollama 0.21.1, temperature 0, JSON-schema output, both pages in one call) then extracted name, email, phone and the 9 entries of experience, education, projects and awards (30 fields):

| ppi | classic EN | sidebar DE | Seconds per call |
| --- | --- | --- | --- |
| 72 | 5 / 30 | 5 / 30 | 55–71 |
| 110 | 3 / 30 | 2 / 30 | 49–60 |
| 150 | 5 / 30 | 2 / 30 | 60–61 |

Name and email were right; the rest was misread or invented. It got a phone digit wrong, filed skill rows as experience and made up dates. Free-text transcription of a single page was better but still reordered blocks and dropped dates. The cause is the model's image budget, not the images: Ollama gave each image about 290 prompt tokens whatever its resolution, and cutting a page into three strips (also made with Typst) didn't raise that. Gemma 4 itself supports budgets of 70–1120 tokens per image; no Ollama setting for it was found.

**Findings.**

1. The CLI is fast and deterministic enough as decided: no in-process compiler, no `typst watch`. The variant editor's preview compiles to **SVG for all pages** on each debounced change (about 350 ms end to end on this laptop).
2. Page images: **110 ppi** is the default (sharp, half the size of 150 ppi). Higher resolution doesn't help a model that downsamples to a fixed budget.
3. A 2B-class local model can't read CV page images. CV import on local models relies on the pdf.js text (spec §6) and adds page images only for a model that reads them well.

**What it changes.** S7 (M0.18) adds a vision check to `profile-extract`: page images made the S2 way, scored against the Jane Doe model with `spikes/s2/run.mjs vision` (`S2_VISION_MODEL=…`). Pulling a larger vision model is part of S7's owner-run setup. M2.12 renders page images at 110 ppi; M2.13 sends them only to a model S7 rated as reading them. M3's variant editor uses SVG preview with the 300 ms debounce as specified.

### S3 — Keychain (M0.14)

2026-12-09 · PR #37 · Verdict: **pass with caveats**. The store works everywhere; the startup probe and the error handling planned in the research report need changing.

**Setup.** `@napi-rs/keyring` 2.1.2 with the Linux store pinned to the Secret Service (`{ linux: { store: 'secret-service' } }`), service `career-aid-spike-s3`, dummy values only, deleted afterwards. One script, `spikes/s3/probe.mjs`, runs the same checks everywhere: store, read, overwrite and delete under the spec's account names (`anthropic`, `p1/anthropic`, `search/tavily`, `p1/search/tavily`), Unicode, 4 KB and empty values, sync and async API, `findCredentials`, 20 timed reads, and each failure's `code` and message.

| Where | Store | Result | Read, median / max |
| --- | --- | --- | --- |
| Owner's laptop, Ubuntu 26.04 GNOME, Node 24 and Electron 45 main | GNOME Keyring | all pass | 7 / 17 ms |
| Fedora 45 KDE Plasma VM (QEMU), Node 22 | KWallet through `ksecretd` | all pass | 4.9 / 6.5 ms |
| GitHub `ubuntu-latest`, headless | GNOME Keyring in `dbus-run-session` | all pass | 5.1 / 6.2 ms |
| GitHub `macos-latest` (macOS 26, arm64) | Keychain | all pass | 1.4 / 4 ms |
| GitHub `windows-latest` | Credential Manager | all pass except the 4 KB value | 0.1 / 0.5 ms |
| Docker, D-Bus session without a Secret Service (stands in for a window manager without a keychain) | none | every call throws, as intended | — |

**Locked and missing stores** (GNOME on the host and in Docker, KDE in the VM):

| State | Reading an absent entry | Reading an existing entry, or writing | Message |
| --- | --- | --- | --- |
| No Secret Service on the bus | throws | throws; with the pin, `new Entry(…)` itself throws | `Platform failure: DBus error: … not provided by any .service files` |
| No session bus | throws | throws | `Platform failure: DBus error: …` |
| Daemon running, no keyring ever created | `null` | write throws | `Couldn't access platform storage: Secret Service: no result found` |
| Locked, user cancels the unlock dialog | `null` | throws | `Couldn't access platform storage: Secret Service: unlock prompt was dismissed` (GNOME and KDE alike) |
| Locked, user unlocks | `null` | succeeds after the dialog (2.4–9.5 s: the user's time) | — |

**Findings.**

1. **Silent fallback without the pin.** On Linux, an entry created without the store option silently falls back to the kernel keyring (keyutils) when no Secret Service answers. That store lives in memory and is lost at reboot. Seen on the host with no session bus: the unpinned write succeeded and the pinned one threw. Every entry must be pinned.
2. **No error codes to branch on.** `code` is always `GenericFailure`; only the message tells the cases apart. "No entry" isn't an error in 2.1.2 at all: `getPassword()` returns `null`. `findCredentials` words a missing Secret Service differently (`zbus error: org.freedesktop.DBus.Error.ServiceUnknown …`).
3. **A sentinel read can't detect a locked keyring.** Searching for an absent item needs no unlock, so it returns `null` whether the keyring is open, locked or was never created. Only reading an existing item or writing one shows the real state.
4. **A locked store blocks the call** until the user answers the dialog, and an `AbortSignal` is ignored (an already-aborted signal still returned the value). There is no timeout.
5. **Windows Credential Manager limit:** a value may be at most 2,560 bytes as UTF-16 (1,280 characters). Real API keys are far shorter.
6. **KDE Plasma 6** serves the Secret Service from `ksecretd`, started at login with `--pam-login`, so the wallet opens with the login password. The old `kwalletd6` D-Bus calls (`closeAllWallets`) don't lock it; the Secret Service `Lock` method does.
7. **The addon loads in Electron 45's main process** unchanged. Whether electron-builder unpacks it from the asar archive in the AppImage and deb is checked in M2.6, when the dependency enters the app.
8. **Headless CI recipe:** `dbus-run-session -- sh -c 'echo -n <pw> | gnome-keyring-daemon --unlock --components=secrets; <command>'` gives tests a working, unlocked store on `ubuntu-latest` (`.github/workflows/spike-s3.yml`).

Not tested: KeePassXC's Secret Service, and an unsigned macOS app across an update. Keychain access is tied to the app's code signature, so an unsigned update may ask again; that needs a real app build and a GUI, so it moves to M9.4.

**What it changes.** M2.6 (keychain service):
- Pin `linux: { store: 'secret-service' }` on every entry, with a test that no entry is created without it; create the entry inside the same `try` as the call.
- Probe by reading the configured provider's real key, not a sentinel. On the AI settings page, storing a key is the write that shows a locked or missing keyring.
- Map errors by message prefix: `Platform failure:` or `zbus error: …ServiceUnknown` → no keychain; `unlock prompt was dismissed` → locked; `no result found` → no keyring set up yet; anything else → a generic message. Keep `@napi-rs/keyring` pinned exactly and test the mapping, because messages aren't a stable API.
- Never wait for the keychain on the startup path or the UI thread: run one probe at a time in the background and show the provider as "checking" meanwhile.
- Refuse keys over 1,280 characters with a clear message.
- Read the key for every request, with no cache in memory: reads take under 20 ms.
- Use the headless GNOME Keyring recipe above in the E2E job.

S4 (M0.15) uses the same Fedora KDE VM (QEMU, since GNOME Boxes' libvirt session is blocked by AppArmor on the owner's Ubuntu 26.04). M9.4 adds the unsigned-macOS keychain check.

### S4 — OS integration (M0.15)

2026-12-10 · PR #40 · Verdict: **pass with caveats**. Packaging, sandbox, tray, autostart, notifications and the update check work on GNOME and KDE. One bug in the app: in the Fedora VM its window never appears (M0.15a).

**Setup.**
- **Machines:** the owner's laptop (Ubuntu 26.04, GNOME Shell 50.1 on Wayland, `kernel.apparmor_restrict_unprivileged_userns = 1`, Ubuntu's AppIndicator extension on) and the Fedora 45 KDE Plasma VM from S3 (Wayland, QEMU `virtio-vga` without 3D acceleration).
- **The real app:** version 0.0.0 from `pnpm dist`, now with rpm.
- **The spike app:** `spikes/s4/`, a small Electron 45.6.1 app packaged the same way, which logs every event.
- **Who ran it:** the owner, in a normal terminal (an agent shell in the VS Code snap isn't restricted, decision 0025).

**Packages and the sandbox.**

| Check | Ubuntu 26.04 GNOME | Fedora 45 KDE |
| --- | --- | --- |
| Real app AppImage, no profile | Refuses with its dialog; the launcher had added `--no-sandbox` | Starts sandboxed (no restriction), but see finding 1 |
| Spike AppImage, no profile | Runs **unsandboxed**: the launcher put `--no-sandbox` first in `argv` | Runs sandboxed |
| AppImage with the README profile (`~/Applications/career-aid-*.AppImage`) | Real app and spike start sandboxed | — |
| deb (`apt install`) | Installs, loads `/etc/apparmor.d/career-aid`, starts; `apt remove` unloads and deletes the profile | — |
| rpm (`dnf install`) | — | Installs both (dnf warns: unsigned), dependencies resolved; spike starts, real app see finding 1; `dnf remove` clean |

Installer sizes (0.0.0, Typst bundled): AppImage 142.2 MB, deb 121.3 MB, **rpm 108.1 MB** (installed 329 MiB). An `-rc.1` version becomes `0.1.0~rc.1` in the rpm, so it sorts before `0.1.0`.

**Tray, autostart and notifications** (spike):

| Check | GNOME (AppImage, deb) | KDE (AppImage, rpm) |
| --- | --- | --- |
| Tray host on the session bus | Yes with the AppIndicator extension; switching it off is seen within 5 s, and back on as well | Yes |
| Tray icon and menu (show, notify, quit) | Pass; the icon comes back by itself when the extension is turned on again | Pass |
| Close (✕) with a tray host | Window hidden, tray "Show window" restores it | Pass |
| Close without a tray host | Window minimised; the dock brings it back | — (Plasma always has one) |
| Start at login, minimised | The autostart entry, started with `gio launch` (a real logout would have closed the owner's session): tray only, sandboxed | Real logout and login: tray only, no window |
| Autostart entry | `Exec="$APPIMAGE" --hidden`, not the temporary `/tmp/.mount_…` path | Same |
| Notification | Shown (`show` event); clicking it brings the window forward | Same |
| Notification app icon | deb: the app icon; AppImage: a generic icon | rpm: the app icon; AppImage: none |

**Update check** (unauthenticated GitHub REST API, `releases/latest`, from the main process with `net.fetch`):
- **Our repository:** 404 in 314 ms, because there is no normal release yet.
- **`electron/electron`:** 200 in 262 ms; `v45.7.0` was correctly seen as newer than 0.1.0.
- **Rate limit:** 60 calls an hour per IP (`x-ratelimit-remaining`).
- **Refused connection:** fails in 1 ms (`ERR_CONNECTION_REFUSED`).
- **Unroutable address:** ends at the 3 s `AbortSignal.timeout`.

**Findings.**

1. **The real app's window never appears in the Fedora VM**, whether started from the AppImage or the rpm. The app opens its window hidden and shows it at `ready-to-show`, which waits for the first frame. Here no first frame of a hidden window ever arrives, so the app stays invisible for good and keeps the single-instance lock. Evidence:
   - Chromium's DevTools endpoint showed the page `app://career-aid/index.html` loaded, with a live renderer.
   - When a second launch made the first instance show its window, the window drew completely: German UI, dark theme, sidebar.
   - The spike, with a smaller and simpler page, gets its first frame and isn't affected.
   - Not a language issue: the German UI works locally.

   The fix is step **M0.15a**: show the window at `ready-to-show` or after 3 s at the latest.
   **Fixed in M0.15a** (2026-12-10): in the same VM, the AppImage and the rpm (fresh install) both open their window without a second launch. Both log `window shown after 3000 ms without ready-to-show`, so the fallback is the path that shows it there.
2. **The AppImage launcher turns the sandbox off silently** where user namespaces are blocked: the spike, which has no guard, ran unsandboxed. This confirms the real app's sandbox guard and the README profile (decision 0025).
3. **Tray host detection works through D-Bus**: ask whether `org.kde.StatusNotifierWatcher` exists and has `IsStatusNotifierHostRegistered`. The host can disappear while the app runs (a GNOME extension switched off), so check again at every close.
4. **The AppImage has no desktop entry**, so the notification server finds no icon for it on GNOME or KDE. The deb and rpm install one and show the app icon.
5. **Autostart from an AppImage** must use `$APPIMAGE`: `process.execPath` points into a temporary mount that is gone after exit. Neither desktop set `DESKTOP_AUTOSTART_ID`, so the app recognises a login start by its own `--hidden` flag.
6. **GNOME's Do Not Disturb** hides banners, but the notification still lands in the list, and Electron reports `show` either way. The app can't tell whether a person saw it, which supports spec §12's "missed ones on Home".

**What it changes.**
- **M0.15a** (new, before S5): the window-show fallback.
- **M6.1:** tray-host check per finding 3; the autostart entry per finding 5.
- **M6.5 and M7.1:** pass the notification icon explicitly (finding 4).
- **M9.5:** the update notice reads `releases/latest` (normal releases only), keeps well under 60 calls an hour, and reports timeouts and refused connections as "couldn't check".
- **Releases:** rpm is built and published from now on (decision 0025); the `release` skill checks four assets.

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
