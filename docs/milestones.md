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

2026-12-10 · PR #43 · Verdict: **pass** for everything local. Streaming with cancel, `num_ctx` per call, JSON-schema output, capture and extraction all work; two capture cases need handling in M4.5. Anthropic and Gemini streaming are not tested yet (🔑, see the roadmap's Pending owner approvals).

**Setup.**
- **Machine:** the owner's laptop (Ryzen 7 PRO 5850U, 30 GB). Ollama 0.21.1 runs `gemma4:e2b` (5.1B, Q4_K_M) **on the CPU only**: 0 of 36 layers go to the iGPU, with one request at a time (`Parallel:1`).
- **Libraries:** AI SDK `ai` 7.1.3 with `ai-sdk-ollama` 4.7.0 provider instances; electron-trpc 1.0.0 and tRPC 11.36.7 as in the app.
- **llama.cpp:** official build b12977 (v1.1.1), CPU, with Qwen3-0.6B Q8_0.
- **LM Studio:** not installed (owner's choice); its documented API is recorded instead.
- **Code:** `spikes/s5/`.
- **Third-party content:** postings, captures and models stay in `~/.cache/career-aid-spikes/s5/`, outside the repository.

**Streaming through a tRPC subscription** (`electron-main.mjs`):
- **Setup:** a sandboxed `app://` page subscribes. Main runs `streamText` and yields each text chunk. The page unsubscribes to cancel, and the AI SDK's `abortSignal` is the subscription's `signal`.
- **Full streams:** first token in 287–515 ms; 40–52 tokens in 2.6–3.0 s, about 17 tokens/s.
- **Cancel mid-stream** (2 s after the first token, 3 runs):
  - Main saw the abort within 0–1 ms. Its loop ended with `AbortError` within 1–11 ms.
  - The page got no chunk after unsubscribing.
- **Cancel before the first token** (50 ms after subscribing, 2 runs): same result.
- **Ollama really stops.** A 1-token request sent right after a cancel took 426–733 ms, against 339–355 ms when idle. Had Ollama finished the cancelled 1,500-token run, that request would have waited about 100 s. Ollama's own log shows the cancelled requests ending 2.5 s after they started (0.5–0.7 s for early cancels: Ollama notices the closed connection only after reading the prompt).

**`num_ctx` per call** (`json.mjs`, Ollama `/api/ps` after each call):

| Requested `num_ctx` | Context of the loaded model | Call time |
| --- | --- | --- |
| not set | 4,096 (Ollama's default) | 6.7 s (cold load) |
| 2,048 | 2,048 | 7.1 s |
| 8,192 | 8,192 | 7.2 s |
| 8,192 again | 8,192 | 0.4 s |
| 2,048 | 2,048 | 7.1 s |

`num_ctx` applies per call, but **every change reloads the model** (about 7 s here). The app should pick one context per model and runtime, and not size it per prompt.

**JSON-schema output** (`generateText` with `Output.object` and a 10-field Zod schema, on a fictional ~200-word German posting, temperature 0):

| Variant | Valid on the first try | 4 checked values right | Median time |
| --- | --- | --- | --- |
| Raw: no retries, no repair (`reliableObjectGeneration: false`), `think: false` | 10/10 | 40/40 | 14.5 s |
| Provider default (repair and up to 3 retries), `think: false` | 10/10 | 40/40 | 14.4 s |
| Raw, `think: true` | 3/3 | 12/12 | 59.1 s |

Ollama's grammar-constrained `format` makes the raw output valid. `ai-sdk-ollama` repairs and retries silently by default, which would hide failures from the skill runner's own validation and retry (spec §14). Thinking took 4× longer for the same result.

**What the runtimes report about a model** (`runtimes.mjs`; app-relevant fields only):

| Runtime and endpoint | Context | Capabilities | Other |
| --- | --- | --- | --- |
| Ollama `/api/show` | `model_info["<arch>.context_length"]` = training maximum (131,072); `parameters` has no `num_ctx` unless the Modelfile sets one | `capabilities`: `completion`, `vision`, `audio`, `tools`, `thinking` | `details.parameter_size`, `quantization_level` |
| Ollama `/api/ps` | `context_length` of the **loaded** model | — | `size_vram` (0 = CPU only) |
| Ollama `/v1/models` | — | — | only `id`, `object`, `created`, `owned_by` |
| llama.cpp `/props` | `default_generation_settings.n_ctx` = the loaded context (set at server start with `-c`) | `modalities` (`vision`, `audio`, `video`) | `build_info` |
| llama.cpp `/v1/models` | `meta.n_ctx` (loaded), `meta.n_ctx_train` (maximum) | — | `n_params`, `size`, `ftype`; the id is the file path unless `--alias` is set |
| LM Studio `/api/v1/models` (documentation, not run) | `max_context_length`; loaded context in `loaded_instances[].config.context_length` | `capabilities.vision`, `trained_for_tool_use`, `reasoning` | `quantization`, `size_bytes`, `params_string`; port 1234 by default; context per request only on its native `/api/v1/chat` |

The OpenAI-compatible `/v1/models` alone says almost nothing about Ollama models. M2.9 needs each runtime's native endpoint.

**Capture** (`capture.mjs`: hidden window, own in-memory session, sandbox, no preload, permissions, downloads and new windows denied, DOM read from an isolated world). 30 public postings, all fetched with HTTP 200:
- 6 from jobs.ch
- 6 from Greenhouse boards
- 3 from Lever
- 4 from SmartRecruiters
- 2 from Workday
- 4 from the federal job portal
- 4 from a canton's portal
- 1 company career page embedding a Greenhouse board

| Measure | Median | Range |
| --- | --- | --- |
| Load (`loadURL`) | 469 ms | 147–2,841 ms |
| Settle (visible text stable for 1 s) | 1,047 ms | 1,004–2,310 ms |
| `outerHTML` from the isolated world | 3 ms | 1–8 ms |
| `printToPDF` (A4) | 89 ms | 35–1,009 ms |
| PDF pages / size | 4 pages, 124 KB | 2–7 pages, 48 KB–9.6 MB |
| HTML size | 146 KB | 17–727 KB |

**Extraction** (`extract.mjs`, on linkedom; a page counts as usable at ≥ 80 words):

| | Readability 0.6.0 | Defuddle 0.19.13 |
| --- | --- | --- |
| Usable text | 29/30 | 27/30 |
| Median time (parse included) | 13 ms | 51 ms |
| Median words | 477 | 463 |
| Posting title found, on the 19 pages with JSON-LD | 18/19 | 18/19 |
| Kept ≥ 70 % of the JSON-LD description's words | 18/19 | 19/19 |

- **JSON-LD `JobPosting`:** on 19 of 30 pages (63 %): all of jobs.ch, Lever, Workday, the federal and the canton pages. None on Greenhouse, SmartRecruiters or the embedded board, which the ATS feed adapters planned in M4.3 cover instead.
- **JSON-LD fields:** where present, title, description, `datePosted`, `hiringOrganization`, `jobLocation` and `employmentType` were always filled. `validThrough` appeared on the public-sector pages, `baseSalary` and `workHours` only on jobs.ch. linkedom parsed every page (median 4 ms) and no extractor threw.

**Findings.**

1. **Scroll-locked pages print as one page.** jobs.ch locks scrolling: `body` is `position: fixed` at viewport height, apparently while its consent dialog is open. `printToPDF` therefore cut every posting after page 1 (116–188 words in the PDF).
   - Emulating `screen` media didn't help.
   - Print CSS injected before printing fixed it: `position: static; height: auto` on `html, body`, plus `overflow: visible; max-height: none` on everything. The six jobs.ch postings then printed in full: 399–578 words, against 116–188 before. The 24 other PDFs stayed within ±3 % of their word count, the difference being dynamic page parts.
2. **Embedded boards are invisible in `outerHTML`.** The company page shows its Greenhouse posting in an `<iframe>`, so the top frame's HTML holds no posting (Defuddle found 0 words; Readability kept the page's own marketing text). The PDF has it all (1,073 words).
3. **Short postings fall under the threshold.** Two Greenhouse postings of about 150 words gave Readability 66–83 words and Defuddle 41. That's no extractor failure: the visible text was only 1,000 characters, navigation included.
4. **One GGUF file doesn't fit every runtime.** llama.cpp b12977 refuses Ollama's `gemma4:e2b` blob ("wrong number of tensors; expected 2012, got 601"), because Ollama stores the vision and audio parts its own way. A model pulled with Ollama can't be handed to llama.cpp by file path.
5. **The CPU-only speed sets the expectation for S7.** About 17 tokens/s and 14.5 s per structured extraction of a short posting, with `think: false`.

**What it changes.**
- **M2.8:**
  - Ollama calls pass `think: false` unless a skill asks for reasoning.
  - Turn off `ai-sdk-ollama`'s silent repair and retries (`reliableObjectGeneration: false`) so the skill runner's own validation and single retry (M2.10) see real failures.
  - Choose `num_ctx` per model, not per prompt, so the model isn't reloaded on every change.
- **M2.9:** detect capabilities and context from native endpoints:
  - Ollama: `/api/show` plus `/api/ps`.
  - llama.cpp: `/props` plus `/v1/models` `meta`.
  - LM Studio: `/api/v1/models`.

  Report the loaded context and the maximum separately. Don't offer to reuse an Ollama model file in llama.cpp.
- **M4.3:** the planned order holds: JSON-LD, then the ATS feed adapters, then Readability on linkedom. Defuddle is not needed: it was slower and usable less often, and only marginally better at keeping the JSON-LD description.
- **M4.5:** the capture window adds:
  - the scroll-lock print CSS before `printToPDF`;
  - for known ATS iframes (Greenhouse `grnhse_iframe`, refline and the like), the frame's HTML read as well, or the frame's URL captured instead;
  - a size cap or warning for PDFs (one was 9.6 MB, from images).
- **Streaming design:** confirmed as planned. A tRPC subscription per AI call, the subscription's `signal` passed to the AI SDK as `abortSignal`, and no extra cancel procedure needed.

### S6 — Data scale and CI (M0.17)

**Result: pass.** A Jane Doe folder scaled to 500 jobs opens in about 1 s in Electron's main process, against the 2 s target (decision 0012). Playwright E2E is green on GitHub Actions. Code: [`spikes/s6/`](../spikes/s6/).

**Set-up.**
- Owner's laptop: AMD Ryzen 7 PRO 5850U (8 cores, 16 threads), 30 GB RAM, NVMe. Electron 45.6.1 main process, no window; Node 24.17 for the warm loops.
- `generate.mjs` writes a synthetic, fictional folder shaped like spec §4/§5, outside the repository: 500 jobs (`job.yaml`, `posting/text.md` of about 500 words, `evaluation.yaml` for 90 %), 120 companies, 80 applications, profile and criteria, 60 search-run logs and 1,200 usage lines. 1,717 files, 5.1 MB read, 14 MB on disk.
- `open.mjs` runs steps 1, 4, 5 and 6 of "Validation on open" on one thread: walk (`readdir` recursive), read (`fs/promises`, parallel), parse, validate with strict Zod 4 schemas close to §5, reference checks, and a MiniSearch 7.2 index over title, company, location, summary, requirements and posting text.
- Each number below is the median of 10 fresh Electron processes, one open each (a first open after start-up, with the OS page cache warm). "One core" pins the process with `taskset` as a stand-in for a slower laptop.

**Numbers (ms).**

| YAML parser | Cores | Total | Parse | Validate | Index | Walk + read |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `yaml` 2.9.1 (eemeli) | all | 968 (max 1,051) | 590 | 40 | 110 | 212 |
| `yaml` 2.9.1 | one | 1,411 (max 1,471) | 812 | 64 | 144 | 393 |
| `js-yaml` 5.5.0 | all | 491 (max 535) | 108 | 44 | 113 | 218 |
| `js-yaml` 5.5.0 | one | 822 (max 842) | 194 | 70 | 153 | 399 |

Headroom, same set-up at **1,500 jobs** (5,014 files, 39 MB), three fresh processes each: `yaml` 2,414–2,528 ms (over the target), `js-yaml` 1,100–1,129 ms. Time grows linearly with the folder.

**Findings.**
1. **YAML parsing is the cost, not Zod or MiniSearch.** With `yaml` it is about 60 % of the open time: 3.4 MB of YAML at roughly 6 MB/s. Zod validation of 1,151 documents takes 15–70 ms, and the MiniSearch index over 500 postings about 110 ms.
2. **js-yaml's `load` is 6–8× faster** on the same files and returned identical data for all 1,151 documents. Spot checks of YAML 1.1 traps (`2026-12-10`, `no`, `0o17`, `012`, `1_000`, timestamps) gave the same values in both: js-yaml 5 uses the YAML 1.2 core schema and keeps dates as strings.
3. **The main process is fast enough at 500 jobs** with either parser, even on one core. The utility process is not needed for opening (decisions 0001, 0005, 0011), and no cache is needed.
4. **An Electron ESM main entry must not `await app.whenReady()` at top level**: the ready event never fires and the process hangs. Use `app.whenReady().then(…)`. (The app's main entry is bundled by electron-vite and isn't affected; this hit the spike's bare ESM script.)
5. **Cold disk** wasn't measured: dropping the page cache needs root. Walk and read take about 210 ms warm on NVMe, so a cold read on a slower SSD is the remaining risk, mostly for the 1,500-job case.

**E2E in CI.** The `e2e` job (Playwright `_electron` on the E2E-fused build, `xvfb-run`, private D-Bus session; M0.7, decision 0021) runs on every push and PR. On `main` run 48530608232 (ubuntu-26.04, image 20261207.23.1) it passed 21 tests in 47 s, with the job taking 92 s. Since the flaky theme test was fixed (M0.14a, PR #39, proved by 10 consecutive green runs), every non-cancelled `e2e` job has passed: 8 of 8 on `main`, step branches and Dependabot up to 2026-12-10.

**What it changes.**
- **M1.2 / M1.5 (decided 2026-12-10, decision 0026):** parse data files on open with `js-yaml` 5 `load` (MIT, core schema), and keep `yaml`'s Document API for writing and comment-preserving edits. That keeps the open time under 1 s at 500 jobs and under the target up to about 1,500 jobs. The cost is two YAML libraries, so the YAML round-trip property tests (M1.2) must parse each file with both and compare the results. If the owner prefers one library, `yaml` alone passes at 500 jobs, with less headroom.
- **M1.8:** the scale test "500 jobs < 2 s" holds with these schemas. Run it on the generated folder in CI as a regression check with a generous budget (CI runners are slower and noisy), not as a strict 2 s assert.
- **M1.9:** validation on open stays in the main process. Read files in parallel, but parse and validate on one thread; moving parsing to the utility process is the fallback if real folders grow past about 1,500 jobs.

### S7 — Local model quality (M0.18)

2026-12-10 to 2026-12-11 · PR #46 · **Result: pass.** The recommended local model is **`gemma4:e4b`** (Apache-2.0). The M2.13 accuracy floor for PDF import with it is **95 %** (decided with the owner on 2026-12-11). `gemma4:26b` is better on every task but doesn't fit safely next to a desktop on this 30 GB laptop. Code: [`spikes/s7/`](../spikes/s7/).

**Set-up.**
- **Machine:** the owner's laptop (Ryzen 7 PRO 5850U, 30 GB RAM), Ollama **0.40.21**, CPU only. Ollama 0.21.1 from P.4 couldn't pull the current Gemma 4 and Qwen 3.5 builds (HTTP 412); the owner updated it from the official release, checksum verified.
- **Models** (licences checked on the Hugging Face model cards and Ollama's licence layers):

  | Model | Size | Licence |
  | --- | --- | --- |
  | `gemma4:e2b` (S2's smoke model) | 7.2 GB | Apache-2.0 |
  | `gemma4:e4b` | 6.6 GB | Apache-2.0 |
  | `qwen3.5:9b` | 6.6 GB | Apache-2.0 |
  | `gemma4:26b` (mixture of experts, about 4B parameters active) | 18 GB | Apache-2.0 |

  Not tested: `gpt-oss:20b` (no image input), `qwen3.5:35b-a3b` (22 GB, too tight here) and `gemma4:31b` (dense, too slow on a CPU).
- **Calls:** Ollama's native `/api/chat` with `think: false`, a JSON-schema `format` for the structured skills, one `num_ctx` per model: 16,384, or 8,192 for 26b (see below).
- **Prompts:** throwaway, written to spec §5, §8 and §11.
- **Runs:** each task ran 3 times per model. Temperature was 0, except 0.7 for letters.
- **Inputs, all fictional** (`spikes/s7/data.mjs`):
  - Jane Doe's profile and criteria;
  - the two D.8 CV PDFs (classic EN, sidebar DE), whose text unpdf 3.0.0 extracts;
  - four invented postings: German and English, one good fit per language, one that fails workload, commute and seniority, and one pasted with menus, cookie banner and share buttons that fails commute and language.

**What was scored.**
- **`profile-extract`:** 63 fields per CV against the render models the PDFs were built from.
- **`job-extract`:** 17–20 stated fields and key words per posting, with null where the posting says nothing.
- **`job-evaluate`:**
  - the 4 hard filters (workload, commute, language, seniority) against the truth;
  - the fit score computed as in spec §8, and whether the two good fits rank above the two poor ones;
  - evidence that points to a real profile id or a verbatim posting quote;
  - requirements wrongly marked "covered".
- **`letter-write`:**
  - automatic checks: language, length, "ß", informal "du", clichés, numbers and organisations not in the sources;
  - then every letter read by hand for invented or misattributed facts.

**Quality** (every one of the 168 calls returned valid JSON on the first try):

| | `gemma4:e2b` | **`gemma4:e4b`** | `qwen3.5:9b` | `gemma4:26b` |
| --- | --- | --- | --- | --- |
| `profile-extract`, fields right (worst run) | 96.8 % (95.2 %) | 99.2 % (98.4 %) | 99.2 % (98.4 %) | 99.2 % (98.4 %) |
| `job-extract`, fields right | 92.1 % | 97.4 % | 100 % | 100 % |
| `job-evaluate`, hard filters right | 42 / 48 | 31 / 48 as a list, **45 / 48 as required keys** | 45 / 48 | 48 / 48 |
| `job-evaluate`, good fits ranked above poor ones | 3 / 3 runs | 3 / 3 | 3 / 3 | 3 / 3 |
| `job-evaluate`, evidence that checks out | 72 % | 87–88 % | 99 % | 74 % |
| `job-evaluate`, requirements wrongly "covered" | 0 | 0 | 0 | 0 |
| `letter-write`, letters with invented or misattributed facts | 6 / 6 | 1 / 6 (mild) | 6 / 6 (about 10 errors) | 1 / 6 (mild) |
| Vision check, 110 ppi, 30 fields per CV (classic EN / sidebar DE) | 3 / 2 (S2) | 21 / 24 | 25 / 23 | not run |

**Speed and memory** (median seconds per call; memory is the resident size of Ollama's model process):

| | `gemma4:e2b` | `gemma4:e4b` | `qwen3.5:9b` | `gemma4:26b` |
| --- | --- | --- | --- | --- |
| `profile-extract` | 59 | 62 | 152 | 46 |
| `job-extract` | 20 | 28 | 85 | 52 |
| `job-evaluate` | 83 | 139–146 | 387 | 145 |
| `letter-write` | 23 | 46 | 73 | 60 |
| Output tokens/s | 16 | 10–13 | 5.5 | 8–10 |
| Load time | 5 s | 10 s | 11 s | 25 s |
| Memory | 2.6 GB | 6.7 GB | 6.9 GB | 19.7 GB, growing to 23 GB |

**Findings.**
1. **Every model returns valid JSON**, thanks to Ollama's schema grammar (as in S5). What sets the models apart is content, not format.
2. **`profile-extract` from PDF text is easy for every model but e2b.** The other three all reach 98.4–100 %. Their only miss is a borderline one: the English CV prints the address with "Luzern" but every place line as "Lucerne", and all three answered "Lucerne". Real CVs with columns and odd layouts will be harder, so the 95 % floor leaves room.
3. **Page images are a weak second source.** e4b and Qwen read 70–83 % of fields from page images, against 98–100 % from the PDF text and 7–17 % for e2b in S2. Qwen spends about 1,165 prompt tokens per image, e4b about 555 and e2b about 290. Page images can support the PDF text (spec §6), not replace it.
4. **The schema shape decides whether a model lists every hard filter.** As a list, e4b stops after the first failing filter, even when the prompt asks for all six. With one required key per filter, the grammar forces all six, and e4b goes from 31 to 45 of 48. The remaining 3 misses (all models but 26b) are the Lausanne posting's "60 %" workload read as a fail, because of its "CHF 4,000 per month (at 100%)" salary line.
5. **Evidence needs its kind made explicit.** Most evidence that failed the check isn't invented. The models quote the user's own criteria or profile text, or write the string `"null"`, where the schema expects a quote from the posting.
6. **Letters are where small models invent things.** The automatic checks passed almost every letter. Reading them found:
   - **e2b:** turns the bachelor's thesis into a master's thesis and claims Node.js and Docker "in previous roles";
   - **Qwen:** makes up a Swiss address and phone number, calls the thesis a master's thesis three times, writes "native-level English", and once puts a Chinese character in a German word;
   - **e4b:** one mild slip (Git attributed to a project that doesn't list it);
   - **26b:** one mild slip ("two days on site", where the posting says two days remote).

   Dates are left out of these counts: the harness gave no date, so 26b invented one, and in the app the letter layout fills it in. Grounding (M5.6) has to cover misattribution ("thesis" vs "master's thesis"), not just unknown numbers and names.
7. **Memory decides the recommendation, not quality.**
   - At 16k context, loading `gemma4:26b` (18 GB) next to the desktop and Docker froze the laptop, and the owner had to restart it.
   - With an 8k context and Ollama capped at 22 GB through a temporary systemd override, it ran `profile-extract`, `job-extract` and `job-evaluate`. Its memory grew from about 20 GB to 23 GB over 50 minutes, and the kernel then stopped it (cgroup OOM kill) during the letters; a fresh load finished them.
   - Ollama's `/api/ps` reported 9.3 GB for it and 2.1 GB for e4b, so it can't be used to judge fit.
8. **`qwen3.5:9b` is accurate but slow and makes things up.** It is a dense 9B model at about 5.5 tokens/s on this CPU, so an evaluation takes 6.5 minutes. Its letters had the most invented facts.

**Decision (owner, 2026-12-11).**
- **The recommended model is `gemma4:e4b`.** `gemma4:26b` is offered for machines with at least 48 GB RAM. Qwen 3.5 9B and `gemma4:e2b` are not recommended.
- **The M2.13 import floor is 95 %:** e4b's worst `profile-extract` run, 98.4 %, rounded down to the next 5 %.

**What it changes.**
- **M2.9:**
  - the one-click download offers `gemma4:e4b`, and `gemma4:26b` only from 48 GB RAM;
  - the suggestion compares the model's size plus its context cache with the memory that is actually free, not total RAM and not `/api/ps`;
  - Ollama 0.21 can't pull current models, so the install guide names a minimum Ollama version and the app shows the runtime's version.
- **M2.13:** the floor with `gemma4:e4b` is 95 % on `evals/profile-extract`. Page images are sent only as a supplement to the pdf.js text.
- **M4.8:**
  - hard filters in the `job-evaluate` schema are an object with one required key per filter, not a list;
  - evidence states its kind (profile item id, posting quote or criteria), and the runner checks each one: the id exists, the quote occurs in the posting;
  - local evaluation takes 2–2.5 minutes per job with e4b on this laptop, so the UI shows progress and keeps it cancellable.
- **M5.6 and M5.8:** the grounding check also has to catch facts attributed to the wrong item (degree, project, employer), and the letter layout, not the model, writes place and date.
- **M2.10 (skill runner):** calls to a local model run one at a time (spec §14) and must survive the model process being stopped. 26b was stopped mid-run, and Ollama answered with a dropped connection, not an error message.

---

## Demo notes

One note per milestone gate: release candidate demoed, what was built, what was measured, the demo checklist result, known gaps.

### M0 — v0.1.0

Released 2026-12-12: [v0.1.0](https://github.com/Thoma-git/career-aid/releases/tag/v0.1.0), on the code of the demoed candidate [v0.1.0-rc.1](https://github.com/Thoma-git/career-aid/releases/tag/v0.1.0-rc.1) (only the version and the CHANGELOG differ).

**What was built:** guards (privacy guard, gitleaks, licence check, OSV-Scanner), the pnpm monorepo, a secure Electron shell (sandbox, `app://` with a strict CSP, typed IPC with Zod input checks, fuses), CI on Linux, macOS and Windows with Playwright E2E, the design system in code, the app shell with every navigation area as an empty state, a command palette, English and German, light, dark and system themes, and a Linux release pipeline (AppImage, deb with AppArmor profile, rpm). Spikes S1–S7 are above. The gate review (`/security-review` and the `pr-review-toolkit` agents) was M0.gate-a, PR #47.

**What was measured:**

| | v0.1.0-rc.1 | v0.1.0 |
| --- | --- | --- |
| AppImage | 142.2 MB | 142.2 MB |
| deb | 121.4 MB | 121.5 MB |
| rpm | 108.1 MB | 108.1 MB |

Both releases were checked after publishing: `SHA256SUMS` matches all three installers; the deb and the rpm carry the right version (`0.1.0~rc.1` for the candidate) and the bundled Typst 0.15.1 with its licence; the deb holds the AppArmor profile; the AppImage's desktop entry has no `--no-sandbox` and its fuses match the release configuration.

**Demo** (owner, 2026-12-12, v0.1.0-rc.1 AppImage on the Ubuntu 26.04 laptop): all 10 steps passed. Download and checksum; the window opens with the sidebar and empty Home; every area shows its empty state; About shows the version; German and back; dark, light and system theme; both choices kept after a restart; Ctrl+K palette navigation; the kitchen sink in the dev build and "This page doesn't exist" for it in the release build.

Two corrections to the checklist for future demos:

- Outside the repository, `gh release download` needs `-R Thoma-git/career-aid`.
- Run the AppImage from `~/Applications`. Started from `~/Downloads`, it showed the "can't start without its sandbox" dialog and quit: correct behaviour, because the README's AppArmor profile only covers `~/Applications/career-aid-*.AppImage` and Ubuntu blocks user namespaces otherwise.

**Known gaps:**

- In light mode the secondary button looks like the ghost button: the secondary fill (`#f4f4f5`) is almost the page background (`#f6f6f7`). Buttons have no visible pressed state, only a 1 px shift. Both go to M1.0a.
- Deferred from the gate review to M1.0: renderer error reporting, stricter IPC schemas and output schemas, an i18n-lint proof test, a Typst download timeout, a warning when the theme or language can't be saved, and the Claude hook for commits in another repository.
- Cloud AI streaming (S5) waits for the owner's yes under Pending owner approvals in the roadmap.

### M1 — v0.2.0 (demo pending)

Candidate published 2026-12-24: [v0.2.0-rc.1](https://github.com/Thoma-git/career-aid/releases/tag/v0.2.0-rc.1), commit `c0aaaa7`. The owner deferred the demo, the final tag and the retro (roadmap M1.gate); the agent part of the gate is M1.gate-a.

**What was built:** the data folder (spec §4, §5, §15): every §5 schema with generated JSON Schemas; atomic writes and the lock with stale-lock handling; zip backups and git version history, both with restore; the migration framework with a sample v1 → v2 migration and a backup first; the in-memory index; validation on open with quarantine and reference checks; the file watcher; the app config with sync-folder detection; locale presets `de-CH` and `en-international`; the ten corruption fixtures; the first-run welcome screen and demo mode; the Repair Center; workspaces (switcher, Settings → Workspaces, accent colours); Jane Doe's profile and criteria.

**Gate review (M1.gate-a):** every spec §17 M1 criterion has its test or E2E flow; 43/43 E2E tests pass; `/security-review` over `v0.1.0..main` found nothing to fix (path safety, zip restore, git isolation, opening files, IPC inputs, YAML, logs checked). CI on `main` had been red since #82 on a race in the known-workspaces list; fixed in #84.

**What was measured:**

| | v0.1.0 | v0.2.0-rc.1 |
| --- | --- | --- |
| AppImage | 142.2 MB | 142.4 MB |
| deb | 121.5 MB | 122.0 MB |
| rpm | 108.1 MB | 108.3 MB |

The candidate was checked after publishing: `SHA256SUMS` matches all three installers; the deb and the rpm carry `0.2.0~rc.1` and the bundled Typst 0.15.1 with its licence; the deb holds the AppArmor profile; the AppImage's desktop entry has no `--no-sandbox` and its fuses match the release configuration. 500 jobs load and index in 0.8 s (budget 2 s; see M2.0 for the local timing under load).

**Demo checklist** (to run on v0.2.0-rc.1; no step needs sudo, the AppArmor profile from the M0 demo covers `~/Applications`):

1. Download: `mkdir -p ~/Applications && cd ~/Applications && gh release download v0.2.0-rc.1 -R Thoma-git/career-aid -p '*.AppImage' -p SHA256SUMS && sha256sum --check --ignore-missing SHA256SUMS && chmod +x career-aid-0.2.0-rc.1-x86_64.AppImage` → `career-aid-0.2.0-rc.1-x86_64.AppImage: OK`.
2. Prepare and start: `mkdir -p ~/career-aid-demo/first && cp -r ~/Documents/Workspace/career-aid/tests/fixtures/corruption/wrong-field-type ~/career-aid-demo/broken && ~/Applications/career-aid-0.2.0-rc.1-x86_64.AppImage &` → the welcome screen "Your job search, in one place", footer "version 0.2.0-rc.1".
3. **Try with example data (Jane Doe)** → Home with the banner "Example data. Changes are thrown away when you close the app."; **Create your own workspace** → back on the welcome screen.
4. `ls -d /tmp/.mount_career*` in a terminal; in the app **Choose folder…** under "Create a new data folder", Ctrl+L, paste that path → "This folder belongs to career-aid itself." under the choice.
5. **Choose folder…** → `~/career-aid-demo/first` → Home; the workspace card at the top of the sidebar, an accent stripe along the window's top edge, the window title ends in "— career-aid"; `ls -a ~/career-aid-demo/first` shows `career-aid.json`, `.lock`, `.backups` and the data folders.
6. Workspace card → **Open another folder…** → `~/career-aid-demo/broken` → the Repair Center with "A file is invalid and was set aside", naming «niceToHave» and the `.quarantine/…` copy; **Repair Center** in the sidebar with the count 1.
7. **Open in system editor**, change `niceToHave: none` to `niceToHave: []`, save; **Revalidate** → "The file is valid again and back in place. No issues left."; the count leaves the sidebar.
8. Workspace card → the "first" workspace ("Last opened …") → Home; `ls -a ~/career-aid-demo/broken` shows no `.lock`.
9. Workspace card → **Manage workspaces** → **Forget** on "broken" → one workspace listed; `ls ~/career-aid-demo/broken` still lists its files.
10. Close the app and start it again → it reopens "first" directly. Clean up: `rm -rf ~/career-aid-demo`.

**Demo result:** pending.

**Known gaps:**

- `pnpm test` fails locally on the 500-job time budget when all test files run in parallel (2.6–3.3 s against 2 s; 0.8 s alone; CI passes): M2.0.
- The macOS CI job sometimes gets no runner and is cancelled after 15 minutes in the queue (0 steps); a rerun passes. A GitHub queue issue, not the code.
- Cloud AI streaming (S5) still waits for the owner's yes under Pending owner approvals in the roadmap.
