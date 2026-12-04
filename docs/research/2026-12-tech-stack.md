# Build career-aid on Electron, not Tauri

*Research report, 4 December 2026. It is the basis for decisions 0001–0008 in `docs/decisions/`. Where the decision notes differ from this report (for example, llama.cpp replacing LM Studio, the openness labels, the company watchlist in 0009, and the personal-use changes in 0010 such as the lean release process), the decision notes win. Prices, versions and terms were checked on that date and will drift.*

career-aid should switch its desktop shell from Tauri 2 to **Electron 45** and keep all code in TypeScript. On the owner's priority order, Electron wins the first three priorities: reliable on Linux first, easy for coding agents and one maintainer, and few languages. It loses only the fourth. The price is an installer of roughly **130–180 MB per download against 20–40 MB** for Tauri. Both figures are estimates, not measurements. Four pieces of evidence decide it. Tauri's Linux engine (WebKitGTK) still has open bugs with blank windows, NVIDIA GPUs and fractional scaling. Its only real fix, a bundled Chromium, exists only in the Tauri 3 alpha. In Tauri, four spec features need custom Rust: the tray scheduler, silent page-to-PDF archiving, key injection with streaming, and the SQLite index. In Electron they are built-ins or plain Node. So the "thin Rust shell" would not stay thin.

Most of the baseline stays. That means React 19, Vite 8, TanStack Router and Query, Tailwind 4, shadcn/ui (now on Base UI primitives), i18next, Zod 4 and Typst 0.15.1. Typst moves from an embedded Rust crate to the bundled Typst command-line tool. The AI layer is Vercel's AI SDK 7, running in Electron's Node-based main process. Each provider's key sits in the OS keychain, read through `@napi-rs/keyring` and injected per request, so the UI never holds a key after you enter it.

The plan has four more effects. It drops SQLite in favour of an in-memory index, removes the headless CLI and OS tasks, and removes Rust from the repository. It also shows AI and search options with no default and with explicit cost and privacy labels. Six short spikes in M0 confirm the switch before feature work starts.

## Electron wins three priorities; Tauri wins only on size

Both frameworks are healthy in December 2026, so the choice comes down to fit.

| | Tauri | Electron |
|---|---|---|
| Current stable | **2.13.0 (28 November 2026)** ([GitHub](https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.0)) | **45.6.1 (3 December 2026)** ([releases.json](https://releases.electronjs.org/releases.json)) |
| Engine | System webview: WebKitGTK on Linux | Bundled Chromium 156 and Node 24.23 |
| Next major | Tauri 3 alpha since 13 September 2026; no stable date announced | New major every 8 weeks |

Neither project is fading. The real question is which one makes this spec cheapest to build reliably, with Linux as the main platform.

### Priority 1: Tauri's Linux engine is the main risk

On Linux, Tauri 2 draws its window with WebKitGTK. For a Linux-first app, its bug tracker is the main concern:

- **NVIDIA:** "App window fails under Linux with Nvidia gpu" is still open. It has been traced to WebKitGTK 2.54.1 failing to create GPU buffers ([tauri#9304](https://github.com/tauri-apps/tauri/issues/9304)).
- **Display scaling:** a November 2026 benchmark found the GTK3 webview Tauri uses capped at 60 fps at 125 % scaling, because "GTK3 can't do fractional scaling" ([tauri#7335](https://github.com/tauri-apps/tauri/issues/7335)).
- **CI:** windows render blank under Xvfb, the virtual display used in CI, until compositing is turned off ([tauri#15936](https://github.com/tauri-apps/tauri/issues/15936)).
- **PDF:** WebKitGTK cannot show a PDF inline ([wry#555](https://github.com/tauri-apps/wry/issues/555)).

Other apps have already moved away from it:

- **Readest:** its maintainer wrote in October 2026 that on WebKitGTK the app "was barely usable on most Linux machines" and that "almost all of our Linux bug reports came from the webview". Readest then moved every Linux build to Tauri's Chromium (CEF) runtime ([tauri#14963](https://github.com/tauri-apps/tauri/issues/14963)).
- **OpenCode:** moved its desktop app to Electron, citing WebKit's weaker performance and style inconsistencies ([dev.to](https://dev.to/brendonovich/moving-opencode-desktop-to-electron-4hip)).

The CEF runtime is the real fix, but it doesn't help Tauri 2:

- The docs say it is "not available in Tauri 2.0".
- The first build downloads about 1 GB of CEF, and Windows and macOS builds need CMake and Ninja.
- It makes bundles "hundreds of megabytes larger" ([Tauri CEF docs](https://v3.tauri.app/develop/cef/)). One app that made the move ships a ~207 MB Linux AppImage ([Lupyd](https://blogs.lupyd.com/blog/tauri-webrtc-video-calls-linux-cef/)).

Electron ships one Chromium on all three OSes. The owner's Linux machine, CI and Windows users all run the same engine.

### Four spec features need native code in Tauri

| Spec feature | Tauri 2 | Electron |
|---|---|---|
| Tray scheduler | Hidden or minimised webviews have timers throttled and can be suspended after about five minutes. The opt-out works only on macOS 14+ ([Tauri config](https://v2.tauri.app/reference/config/#backgroundthrottling)). A TypeScript scheduler therefore needs a Rust alarm clock plus an acknowledgement protocol. | The Node main process is not throttled. |
| Required `page.pdf` archive | **No print-to-PDF API on any OS**. The request has been open since 2022 ([tauri#4917](https://github.com/tauri-apps/tauri/issues/4917)). The options are 150–250 lines of native code per OS, or a lower-fidelity Typst re-render. | `webContents.printToPDF()` returns a PDF Buffer ([Electron docs](https://www.electronjs.org/docs/latest/api/web-contents)). |
| Keys kept out of the UI | Needs a custom streaming HTTP proxy in Rust. The official HTTP plugin has no hook to rewrite request headers, and no published example of the pattern was found. | Node's own `fetch` in the main process. |
| SQLite index | `tauri-plugin-sql` sends BEGIN and COMMIT to different pooled connections, so its transactions are "silently broken" ([plugins-workspace#886](https://github.com/tauri-apps/plugins-workspace/issues/886)). | Plain Node file and database access. |

Add these to the file commands, keychain commands and Typst renderer the Tauri plan already needs. The Rust shell grows to several hundred lines across about a dozen command groups. That breaks the owner's rule that Rust stays a thin shell.

### Priorities 2 and 3: one language, larger corpus, but a faster upgrade cycle

Electron means one language for coding agents and the maintainer. It has **55.3 million npm downloads a month against 20.1 million for the Tauri CLI** ([npm](https://api.npmjs.org/downloads/point/last-month/electron), [npm](https://api.npmjs.org/downloads/point/last-month/@tauri-apps/cli)). The plan also removes:

- Rust toolchains and `cargo test`.
- Tauri's capability (permission) JSON files.
- The mix of Tauri v1, v2 and v3 APIs online, which agents often confuse.

Electron brings its own hazards for agents:

- **Old insecure tutorials** teach settings such as `nodeIntegration: true` and `contextIsolation: false`.
- **Process confusion:** agents mix up main, preload and renderer code.
- **Upgrade treadmill:** a new major ships every 8 weeks and only the latest three are supported ([Electron timelines](https://www.electronjs.org/docs/latest/tutorial/electron-timelines)), so the app must move at least every six months.
- **Breaking changes** hit this app about once per major. Version 46 removes the synchronous `safeStorage` API, 45 removes `Buffer` from sandboxed preloads, and 44 removes `openAsHidden` ([breaking changes](https://github.com/electron/electron/blob/main/docs/breaking-changes.md)).

An AGENTS.md rule list, a Dependabot group for Electron, and an end-to-end test run on every bump keep this manageable.

### Priority 4: Tauri wins on size; memory is close

- **Installer size:** the Electron runtime alone is **121–159 MB zipped per platform** ([v45.6.1 assets](https://github.com/electron/electron/releases/tag/v45.6.1)). With Typst and fonts, the career-aid installer comes to an estimated 130–180 MB. Tauri comes to roughly 20–40 MB once Typst and fonts are included. So the gap is about five times, not the hundred times of hello-world comparisons.
- **Idle memory** is closer than Electron's reputation suggests. The only 2026 figure is second-hand and low-confidence: 149 MB for Electron against 142 MB for Tauri ([tech-insider](https://tech-insider.org/tauri-vs-electron-2026/)).

### Electron's real costs

**macOS without paid signing is Electron's weak spot:**

- Notifications require "an application to be code-signed", and unsigned builds receive a `failed` event ([Electron notifications](https://www.electronjs.org/docs/latest/api/notification)).
- Login items "may silently fail" without signing and notarisation ([app docs](https://www.electronjs.org/docs/latest/api/app)).
- Auto-update needs a signed app ([electron-builder auto-update](https://github.com/electron-userland/electron-builder/blob/master/website/docs/features/auto-update.md)).

The plan answers each of these:

- Notifications fall back to in-app reminders, which the spec already has.
- Autostart on macOS falls back to a LaunchAgent file.
- On macOS, auto-install becomes a "new version available" link.

**Two Linux and licence risks:**

- **AppImage sandbox:** the legacy FUSE2 AppImage runtime has electron-builder inject `--no-sandbox` by default ([v27 docs](https://github.com/electron-userland/electron-builder/blob/master/website/docs/appimage.md)). It also fails outright on Ubuntu 24.04+, Fedora and Arch when libfuse2 is missing. `--no-sandbox` removes Chromium's OS sandbox from the window that loads untrusted job pages. The static runtime passes `--no-sandbox` only where unprivileged user namespaces are unavailable ([v26 docs](https://github.com/electron-userland/electron-builder/blob/release/v26/website/docs/appimage.md)), so it reduces the risk but doesn't remove it.
- **Keychain licence:** the recommended keychain binding statically links libdbus, licensed "AFL-2.1 OR GPL-2.0-or-later" ([keyring-node README](https://github.com/Brooooooklyn/keyring-node)). AFL-2.1 is permissive but not on the owner's list, so it needs an owner decision.

### Side-by-side comparison

Estimates and second-hand figures are marked as such.

| Capability | Tauri 2.13 plan | Electron 45 plan | Edge |
|---|---|---|---|
| Linux rendering | WebKitGTK; open NVIDIA, fractional-scaling and Xvfb blank-window bugs; CEF fix only in the Tauri 3 alpha | Bundled Chromium 156, identical on all OSes | Electron |
| Languages in repo | TypeScript + Rust | TypeScript only (Typst runs as a bundled binary) | Electron |
| Installer size (est.) | ~20–40 MB with Typst and fonts | ~130–180 MB | Tauri |
| Idle RAM | ~142 MB (second-hand) | ~149 MB (second-hand) | Even, unmeasured |
| Upgrade cadence | v2 stable; v3 migration later, no date | New major every 8 weeks; ~24 weeks support each | Tauri |
| UI ↔ native calls | Rust commands + capability JSON | One typed electron-trpc router with Zod inputs and sender checks | Electron |
| Background scheduler | Webview throttled, no opt-out on Linux/Windows; needs Rust alarm clock + acknowledgement | croner in the unthrottled main process; `powerMonitor` resume hook | Electron |
| AI HTTP and keys | Custom Rust streaming proxy (~150 lines) with placeholder keys | AI SDK in main; key injected into Node `fetch` | Electron |
| Keychain | `keyring` crate, pure-Rust D-Bus | `@napi-rs/keyring` 2.1.2; Linux binary links libdbus (AFL-2.1/GPL-2.0 dual) | Tauri (licence) |
| Typst | `typst` 0.15.1 crates in process, incremental | Typst 0.15.1 CLI, cold start per compile | Tauri |
| Atomic write, lock, watcher | Rust std, atomic-write-file, `notify` (CC0) | Node `fs` + ~30 own lines; chokidar 6 (MIT) | Even |
| Search index | plugin-sql transactions broken; custom rusqlite commands needed | In-memory index; no database driver needed | Electron |
| Capture window and `page.pdf` | Isolated webview; no print-to-PDF | Separate in-memory session, no preload; `printToPDF` and MHTML save | Electron |
| Tray on Linux | StatusNotifierItem backend; no click events | Built-in StatusNotifierItem; click behaviour varies | Even |
| Autostart minimised | Official plugin with `--minimized` | Own ~60-line module; macOS needs signing or a LaunchAgent fallback | Tauri |
| Notifications | Windows: installed builds only; macOS may land in Notification Center only | Linux libnotify; Windows AppUserModelID; **unsigned macOS fails** | Tauri (macOS) |
| Auto-update at zero cost | Signed-manifest updater works on ad-hoc-signed macOS; AppImage only on Linux | AppImage, deb/rpm, NSIS; **macOS needs paid signing** | Tauri (macOS) |
| E2E on Linux CI | WebdriverIO + tauri-driver; compositing workaround under Xvfb | Playwright `_electron` with a test-only fuse; same Chromium users run | Electron |
| Agent familiarity | 20.1 M CLI downloads/month; v1/v2/v3 docs mixed online | 55.3 M/month; insecure old tutorials | Electron |

### What would flip the choice back to Tauri

The recommendation rests on the owner's priority order and on the evidence above. Any of these would reopen it:

| If this happens | Then |
|---|---|
| The owner makes size or RAM a hard limit (for example a download under 50 MB), or spike S1 shows Electron's idle memory well above a Tauri skeleton on the same machine | Priority 4 outweighs the rest; return to Tauri 2 with the guards below |
| A Tauri 2 skeleton passes the same Linux smoke test cleanly on the owner's GPU, compositor and display scale | Tauri becomes viable again. It still needs the Rust scheduler clock, key proxy and a print-to-PDF answer, so flip only if size also matters |
| Spike S2 shows the Typst CLI misses the preview budget and neither a long-running `typst watch` nor typst-ts-node-compiler 0.8 fixes it | Tauri's in-process Typst becomes its strongest argument; weigh it against S1 |
| The owner rejects AFL-2.1 (libdbus) and also rejects a small prebuilt Rust addon for the keychain | Tauri's pure-Rust `keyring` crate is the clean route |
| Free macOS notifications, login items and auto-update become must-haves, and ad-hoc signing doesn't fix them | Tauri does these better without paying Apple $99 a year |
| Electron's 8-week major cadence proves too costly in practice | Tauri 2's slower cadence wins on maintenance |
| Tauri 3 with CEF ships stable | Not a flip by itself: it fixes Linux rendering but keeps Rust and brings ~200 MB Linux bundles |

If the choice flips, use the Tauri 2 plan from the research, not the spec's original stack:

- **Pin** `tauri ~2.13` and enable `linux-ksni` for the tray.
- **Scheduler:** run the scheduler clock in Rust and keep cron maths in TypeScript.
- **Keys:** inject them through a custom `ai_http_send/read/cancel` command set, never `@tauri-apps/plugin-http`. Use the `keyring` 4.2 crate, not the deprecated Stronghold plugin ([plugins-workspace#3494](https://github.com/tauri-apps/plugins-workspace/issues/3494)).
- **Files and index:** use about eight custom file commands instead of `plugin-fs`, and no `plugin-sql`.
- **PDF preview:** use Typst SVG pages and pdf.js, never inline PDF.
- **Fallback launcher:** offer a documented launch that sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` for the blank-window problem.

## One TypeScript stack, layer by layer

Every pick below is MIT, Apache-2.0, BSD, ISC or MPL-2.0, unless a licence flag says otherwise. Versions are the latest on 4 December 2026. Pin them exactly through pnpm catalogs.

### Shell and process model: the main process runs the domain, the renderer only draws

Electron has three kinds of process, and each gets one job:

- **Main process** (Node 24.23) hosts `packages/core` and `packages/ai`: repositories, state machines, the skill runner, the scheduler, all file I/O and all HTTP.
- **One `utilityProcess`** takes CPU-heavy work so the window and tray stay responsive: PDF text extraction and full revalidation of a large folder. Its API is "equivalent of `child_process.fork`" ([utility-process docs](https://www.electronjs.org/docs/latest/api/utility-process)). Typst already runs as a separate process.
- **Renderer** is a sandboxed React app that reaches core only through typed IPC. `sandbox` "is `true` since Electron 20" ([web-preferences](https://www.electronjs.org/docs/latest/api/structures/web-preferences)). The spec's rule "UI MUST NOT read or write files" is then enforced by the sandbox itself, not just by convention.

The `Platform` interface stays, with two implementations:

- `NodePlatform` for the app.
- `InMemoryPlatform` for tests.

A shared contract test suite runs against both, so the fake cannot drift from the real thing. Because main is plain Node, Vitest can test the real platform code against temporary folders, with no native build. That is a testing gain over the Rust `cargo test` layer.

**IPC (calls between UI and main)** goes through **electron-trpc 1.0**:

- It gives queries, mutations and subscriptions. Subscriptions carry AI token streams, watcher events and search progress.
- Inputs are validated with Zod.
- It plugs into TanStack Query.
- Its preload is registered on the default session and "exposes electron-trpc to every page in its sessions". So the capture window must use its own session, and the `allow` hook must reject any sender that isn't the app's own `app://` page ([electron-trpc README](https://github.com/jsonnull/electron-trpc)).

**Security baseline**, which agents must not weaken:

- `contextIsolation` on, `nodeIntegration` off.
- A preload that exposes only the IPC link.
- A custom `app://` protocol instead of `file://`, plus a strict CSP (content security policy).
- Handlers that deny permission requests, navigation and new windows.
- Fuses that lock down Node features (`RunAsNode` and similar) in release builds.

These come straight from Electron's 20-item checklist ([Electron security](https://www.electronjs.org/docs/latest/tutorial/security)).

**Scheduler:**

- croner computes next and missed runs.
- A 30-second wall-clock check fires due jobs directly in main.
- `powerMonitor`'s `resume` event triggers the missed-run check after sleep ([powerMonitor](https://www.electronjs.org/docs/latest/api/power-monitor)).
- At launch the app offers to catch up, as the spec says.

**Autostart (opt-in), minimised to tray:**

- Windows uses `setLoginItemSettings` with `--minimized`.
- macOS uses `setLoginItemSettings`, with a LaunchAgent plist fallback when the read-back status shows it failed.
- Linux uses a hand-written XDG autostart `.desktop` file, because `setLoginItemSettings` is macOS and Windows only ([app docs](https://www.electronjs.org/docs/latest/api/app)).

**Tray and close-to-tray:**

- Electron's tray uses StatusNotifierItem by default on Linux ([tray docs](https://www.electronjs.org/docs/latest/api/tray)).
- Vanilla GNOME still needs the AppIndicator extension. The app should hide to tray only when a tray host is present, and otherwise minimise.
- "Open career-aid" comes first in the tray menu, because click behaviour varies between desktops.
- `requestSingleInstanceLock()` makes a second launch focus the first window instead of fighting over `.lock`.

| Need | Pick | Licence | Version (date) | Why | Main alternative |
|---|---|---|---|---|---|
| Shell | Electron, major pinned | MIT | 45.6.1 (3 Dec 2026) | One Chromium everywhere; Node main process | Tauri 2.13.0 |
| Where domain logic runs | Electron main process (Node 24.23) + one `utilityProcess` | MIT | Electron 45 | Unthrottled; direct fs, keychain, HTTP; sandboxed UI | Core in the renderer behind IPC (Tauri-style), rejected |
| Dev/build | electron-vite | MIT | 6.0.0 (14 Oct 2026) | One Vite config for main, preload, renderer; supports Vite 8 ([npm](https://www.npmjs.com/package/electron-vite)) | Electron Forge 8.0.1, Vite plugin stable since Sep 2026 |
| Packaging + update | electron-builder + electron-updater | MIT | 26.18.x / 6.8.x; pin `~26.18` | AppImage, deb, rpm, NSIS, dmg; GitHub Releases updater works unsigned on Linux/Windows ([npm](https://www.npmjs.com/package/electron-builder)) | Forge makers + update-electron-app (needs macOS signing) |
| Typed IPC | electron-trpc + `@trpc/tanstack-react-query` | MIT | 1.0.0 (30 Oct 2026) | Subscriptions for streams; Zod inputs; sender `allow` hook | Hand-written Zod `invoke` contract (~150 lines) |
| Keychain | `@napi-rs/keyring`, Linux store pinned to Secret Service | MIT; Linux binary links libdbus (AFL-2.1 OR GPL-2.0+) | 2.1.2 (19 Oct 2026) | Each key stored as a real keychain item; prebuilt for all OSes; throws instead of falling back ([npm](https://www.npmjs.com/package/@napi-rs/keyring)) | Small napi addon on keyring-core + zbus store (adds Rust); `safeStorage` rejected |
| Scheduler | croner + `powerMonitor` | MIT | 11.0.1 (14 Nov 2026) | Cron maths and missed-run enumeration ([npm](https://www.npmjs.com/package/croner)) | cron-parser |
| File watcher | chokidar | MIT | 6.0.0 (19 Oct 2026) | Pure JS; merges an atomic unlink-and-add into one change ([GitHub](https://github.com/paulmillr/chokidar)) | @parcel/watcher 2.6.0 |
| Atomic write + lock | Own modules on `fs/promises` (~30 lines each) | n/a | n/a | fsync file and parent dir; Windows rename retry; `.lock` via `open('wx')` + pid/hostname JSON | write-file-atomic 8.0.0 (ISC), which has no dir fsync ([source](https://github.com/npm/write-file-atomic/blob/main/lib/index.js)); proper-lockfile rejected (last release 2021, mtime-based) |
| Tray, notifications, single instance, capture window | Electron built-ins; own ~60-line autostart module | MIT | Electron 45 | No extra dependencies | auto-launch (stale since 2023/24) |

Atomic writes need care on two points:

- The npm `write-file-atomic` package fsyncs the temp file but never the parent directory, and never retries the rename. The spec asks for both, so a small own module is safer.
- The temp name should be `<file>.tmp-<ulid>`, so the watcher and validator can ignore temp files.

**Rejected keychain options:**

- **safeStorage** is an encryption helper. It keeps only a master key in the keychain and leaves ciphertext in a file. On unrecognised Linux desktops it silently encrypts with a hard-coded password (`basic_text`) ([safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)). Both break the owner's "keys only in the OS keychain" rule.
- **keytar** is archived ([GitHub](https://github.com/atom/node-keytar)).

### UI: the baseline holds, with Base UI and a hand-built rounds chain

The spec's UI stack is confirmed, with three corrections:

- **shadcn/ui on Base UI primitives.** shadcn made Base UI "the default component library" on 2 July 2026. Radix stays supported but now gets maintenance releases only ([shadcn changelog](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default)).
- **A small custom `RoundsChain` component instead of React Flow.** A left-to-right chain with six node states, plus a dot-only mini version on every tracker card, needs no pan, zoom or edge routing. A React Flow instance per card would be heavy.
- **i18next-cli** for key extraction, typed keys and a lint that catches hard-coded strings ([i18next-cli](https://github.com/i18next/i18next-cli)).

TanStack Query needs `networkMode: 'always'` for local calls. The default pauses queries when the OS reports offline, which would freeze local data on a laptop without Wi-Fi ([TanStack Query](https://tanstack.com/query/latest/docs/framework/react/guides/network-mode)).

Electron also removes three webview workarounds the Tauri plan needed:

- Chromium 156 has native Temporal (Chrome 144+), so the renderer needs no polyfill.
- pdf.js runs on its tested engine.
- HTML5 drag-and-drop no longer clashes with Tauri's Windows file-drop handler.

dnd-kit stays the pick anyway, for its keyboard and screen-reader support.

| Need | Pick | Licence | Version (date) | Why | Main alternative |
|---|---|---|---|---|---|
| Runtime | react + react-dom | MIT | 19.3.1 (14 Oct 2026) | Owner decision | — |
| Build | vite + @vitejs/plugin-react | MIT | 8.4.1 / 6.3.1 (2 Dec 2026) | Rolldown is the bundler; via electron-vite | — |
| Routing | @tanstack/react-router | MIT | 1.170.46 | Type-safe search params for inbox filters | react-router 8.5.3 |
| Async data | @tanstack/react-query | MIT | 5.108.4 | Cache and invalidation over IPC | Plain hooks |
| Styling | tailwindcss | MIT | 4.3.5 | Spec baseline | — |
| Components | shadcn CLI + @base-ui/react | MIT | 4.24.1 / 1.9.0 | New default; new components land here first | radix-ui 1.8.1 (`shadcn init -b radix`) |
| Icons | lucide-react | ISC | 1.87.0 | Part of shadcn | — |
| Rounds graph | Custom `RoundsChain` (`<ol>` of buttons, SVG connectors) | — | — | ~100–150 lines, accessible, cheap in cards | @xyflow/react 13.0.3 |
| Forms | react-hook-form + @hookform/resolvers + zod | MIT | 7.92.0 / 7.0.10 / 4.6.7 | Most-used; per-item forms; v8 still beta | @tanstack/react-form 1.33.6 |
| Client state | none at first; zustand if needed | MIT | 5.1.0 | Router, Query and forms cover most state | jotai 3.1.0 |
| Tables | @tanstack/react-table v9 | MIT | 9.3.1 | Stable since Aug 2026; shadcn data-table targets v9 ([TanStack blog](https://tanstack.com/blog/announcing-tanstack-table-v9)) | v8 8.21.3 |
| Charts | recharts via shadcn chart | MIT | 3.11.3 | Accessibility layer on by default in v3 | visx |
| Drag and drop | @dnd-kit/react, exact pin | MIT | 0.5.3 | Pointer and keyboard sensors; maintained line | @dnd-kit/core 6.3.1 (frozen since Dec 2024) |
| Command palette | cmdk via shadcn Command | MIT | 1.1.1 | Ubiquitous, finished | Base UI Autocomplete in a Dialog |
| Shortcuts | react-hotkeys-hook | MIT | 5.4.0 | Scopes; off inside form fields | tinykeys 4.0.1 |
| Markdown editor | CodeMirror 6 (`@codemirror/view`, `lang-markdown`) | MIT | 6.44.2 | Edits source, no lossy WYSIWYG | Plain `<textarea>` |
| Markdown render | react-markdown + remark-gfm | MIT | 10.1.0 / 4.0.1 | Raw HTML off by default | marked + DOMPurify |
| Sanitising | dompurify | MPL-2.0 OR Apache-2.0 | 3.5.1 (2 Dec 2026) | Before any display of fetched HTML | rehype-sanitize |
| Diff | Custom structured diff + `diff` (jsdiff) | BSD-3-Clause | 9.0.0 | Per-change accept/reject over CV data | microdiff 1.6.0 |
| Imported-PDF viewer | react-pdf + pdfjs-dist | MIT / Apache-2.0 | 11.1.0 / 6.5.438 | Text layer for span highlights | EmbedPDF 3.6.0 (Apache-2.0) |
| i18n | i18next + react-i18next + i18next-cli | MIT | 27.2.11 / 18.0.3 / 1.97.0 | Typed keys; `lint` bans hard-coded text | Lingui 6.12 |
| Virtual lists | @tanstack/react-virtual | MIT | 3.14.32 | Only past ~500–1,000 rows | — |

These versions come from the npm registry on 4 December 2026, for example [react](https://registry.npmjs.org/react), [@base-ui/react](https://registry.npmjs.org/@base-ui/react), [react-hook-form](https://registry.npmjs.org/react-hook-form), [@dnd-kit/react](https://registry.npmjs.org/@dnd-kit/react) and [dompurify](https://registry.npmjs.org/dompurify).

**Agent hazards to name in AGENTS.md:**

- Base UI uses a `render` prop where Radix uses `asChild`, and most training data is Radix-flavoured.
- TanStack Table v9 replaces `useReactTable` with `useTable`.

### AI layer: AI SDK 7 in the main process, keys injected per request

**Vercel AI SDK 7** (`ai` 7.1.0, Apache-2.0, 3 December 2026) is the only candidate that combines all of the following:

- Every provider on the owner's list, through first-party packages for Anthropic, OpenAI, Gemini and Mistral, plus `@ai-sdk/openai-compatible` for Ollama, LM Studio and any custom endpoint, plus OpenRouter's own provider.
- A custom `fetch` per provider.
- Native web-search tools for five of them.
- Normalised token usage for the cost log.
- Mock models for tests ([npm](https://www.npmjs.com/package/ai), [AI SDK 7 blog](https://vercel.com/blog/ai-sdk-7)).

Version 7 "requires Node.js 22 or later" and is ESM-only ([migration guide](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0)). Electron's main process meets that with Node 24.23.

**Two risks:**

- **Yearly breaking majors:** v5 in July 2025, v6 in December 2025, v7 in June 2026.
- **Vercel defaults:** a plain model-id string resolves through Vercel's AI Gateway ([provider docs](https://app.unpkg.com/ai@7.1.0/files/docs/03-ai-sdk-core/45-provider-management.mdx)).

Keep the SDK behind the spec's own `AiProvider` interface, and add a lint rule or test that model ids are always passed as provider instances, never as bare strings. The best alternative, TanStack AI 1.x (MIT), only reached 1.0 on 22 October 2026. It has no generic OpenAI-compatible adapter, its adapters pull in the full vendor SDKs, and its docs don't cover provider-native web search or mock models ([npm](https://www.npmjs.com/package/@tanstack/ai)).

**Key handling.** It combines the "placeholder key" design from the Tauri research with Electron's Node main process:

1. **Construction.** Each configured provider is built once with a placeholder key, `apiKey: "{{KEY:<providerId>}}"`, and `fetch: keyInjectingFetch(providerId)`.
2. **Origin check.** The injecting fetch checks that the request URL matches the provider's configured base-URL origin. It requires HTTPS, except `http://127.0.0.1` and `localhost` for Ollama and LM Studio.
3. **Key swap.** It reads the key from the keychain through `@napi-rs/keyring`'s `AsyncEntry` and swaps it into the provider's auth header (`x-api-key`, `Authorization: Bearer` or `x-goog-api-key`). It never substitutes into a URL or request body.
4. **Send.** It sends the request with Node's `fetch`.

Why this works:

- The SDK's `loadApiKey` returns a string key unchanged ([provider-utils source](https://app.unpkg.com/@ai-sdk/provider-utils@5.0.88/files/dist/index.js)). The placeholder therefore also stops the SDK from silently picking up `ANTHROPIC_API_KEY`-style environment variables in Node.
- The key never lives in a long-lived object, never reaches the renderer, never appears in any DevTools network panel, and can't be sent to a foreign host.

The renderer handles the key exactly once, in the entry field, sending it with a `secrets.set` mutation and clearing it at once. The Settings **Test** button runs a list-models call in main and returns only "ok" or the error.

**Keychain probe.** At startup and on the AI settings page, the app reads a sentinel entry:

- `NoEntry` means the keychain works.
- `NoStorageAccess` means "unlock your keyring".
- `PlatformFailure` means no provider is installed: "install GNOME Keyring, KWallet or KeePassXC's Secret Service".

Error codes are "stable … branch on `code`, not on the message" ([keyring-node README](https://github.com/Brooooooklyn/keyring-node)).

**No keychain.** AI stays disabled with that explanation. An **advanced** opt-in setting lets the injecting fetch read app-specific environment variables (for example `CAREER_AID_KEY_ANTHROPIC`) instead. That naming is a suggestion, not something the research verified.

**Settings and selection.** The keychain service is `career-aid`, and the account is `<provider-id>`, or `<profile-id>/<provider-id>` for per-profile keys. Settings shows "key stored" with Test and Remove. Showing a masked copy would mean reading the key back into the UI. Tier and per-skill overrides resolve through a plain map, `{tier or skill} → {providerId, modelId}`.

| Need | Pick | Licence | Version (date) | Why | Main alternative |
|---|---|---|---|---|---|
| Provider abstraction | `ai` + `@ai-sdk/anthropic`, `openai`, `google`, `mistral`, `openai-compatible` | Apache-2.0 | 7.1.0; providers 4.0.x/3.0.x (3 Dec 2026) | All providers, per-provider `fetch`, native search tools, mocks | TanStack AI 1.11 (MIT) |
| OpenRouter | `@openrouter/ai-sdk-provider` | Apache-2.0 | 3.1.0 (19 Sep 2026) | Maintained by OpenRouter ([npm](https://www.npmjs.com/package/@openrouter/ai-sdk-provider)) | `openai-compatible` pointed at OpenRouter |
| Local and custom endpoints | `@ai-sdk/openai-compatible` (`supportsStructuredOutputs`, `includeUsage`) | Apache-2.0 | 3.0.99 | One path for Ollama, LM Studio and custom endpoints | ai-sdk-ollama 4.6.5 (MIT) |
| Model list, prices, capabilities | `listModels` per provider + bundled models.dev snapshot + OpenRouter live pricing | MIT (data) | Rolling, 4 Dec 2026 | Prices per 1M tokens and capability flags; 327 providers ([GitHub](https://github.com/anomalyco/models.dev)) | LiteLLM price JSON (MIT outside `enterprise/`) |
| Skill files | `yaml` + ~10-line frontmatter splitter + strict `{{input}}` renderer | ISC | 2.9.1 (11 Sep 2026) | gray-matter needs `Buffer` and `fs` and hasn't changed since 2021 ([npm](https://www.npmjs.com/package/gray-matter)) | js-yaml 5.5.0 |
| Output schemas | Zod 4 + native `z.toJSONSchema()` | MIT | 4.6.7 (12 Oct 2026) | One contract for files and model output ([Zod docs](https://zod.dev/json-schema)) | Valibot 1.6.0 |
| Grounding check | Own regex + dictionaries + chrono-node (en/de) | MIT | 2.10.3 (12 Oct 2026) | No permissive NER (named-entity recognition) handles German and English organisations and technologies | compromise 14.21 (English only) |
| Tests | MockProvider over AI SDK `MockLanguageModelV4` | Apache-2.0 | `ai/test` | No network in unit or E2E tests ([testing docs](https://app.unpkg.com/ai@7.1.0/files/docs/03-ai-sdk-core/55-testing.mdx)) | Recorded fixtures only |
| Evals | vitest-evals | Apache-2.0 | 0.19.0 (1 Dec 2026) | Runs inside existing Vitest ([npm](https://www.npmjs.com/package/vitest-evals)) | promptfoo 0.127 (MIT); evalite is archived |

**Skill runner.** It calls `generateText` with `output: Output.object({ schema })`. The "validate, retry once with the errors, then report" loop lives in our own code, so it behaves the same across providers.

**Placeholder clash in the spec.** It uses `{{…}}` both for skill inputs and for redaction markers such as `{{PERSON_NAME}}`. Give redaction its own syntax, such as `[[PERSON_NAME]]`, and render inputs once, never re-rendering model output. Then prompt-injected `{{…}}` in a job posting can never expand.

**Local models.** Ollama (`http://localhost:11434/v1`) and LM Studio (`http://localhost:1234/v1`) both enforce JSON schemas with grammar-constrained decoding. Neither accepts PDF input, so CV import on local models sends pdf.js text plus page images ([Ollama docs](https://docs.ollama.com/api/openai-compatibility), [LM Studio docs](https://lmstudio.ai/docs/developer/openai-compat/structured-output)). On a 16 GB laptop the realistic strong-tier model is in the Gemma 4 12B class, about 8 GB at 4-bit ([guide](https://manishklach.github.io/writings/gemma-4-16gb-local-ai-guide.html)). The evals should decide which local models the app marks as recommended.

### Search, job sources, fetching and archiving: free first, feeds first

**Web search** sits behind a `SearchSource` interface with four optional adapters and no default:

- **SearXNG** (self-hosted).
- **Tavily:** 1,000 free credits a month, no card.
- **Exa:** $10 of credit that resets monthly, no payment method.
- **Brave:** $5 of credit a month, card required.

Provider-native search is offered separately, labelled paid.

How much search a user needs: one weekday saved search issues 6–15 queries per run, which is about **130–330 queries a month**. One free tier covers one or two saved searches.

**Calling SearXNG doesn't make career-aid AGPL.** It is AGPL-licensed, but the app only sends HTTP requests to a separate process the user runs. The GNU FAQ treats "pipes, sockets and command-line arguments" as communication between separate programs ([GPL FAQ](https://www.gnu.org/licenses/gpl-faq.html#MereAggregation)). Two cautions: JSON output is off by default in SearXNG, so the app should ship a ready `settings.yml`, and public instances are not a sound default ([SearXNG docs](https://docs.searxng.org/dev/search_api.html)).

**Job data comes from structured sources before page text:**

1. **JSON-LD `JobPosting` first.** Parse any `<script type="application/ld+json">` `JobPosting` objects first. Adoption grew from 7,000 to 63,000 websites in the 2024 crawl ([Web Data Commons](https://www.uni-mannheim.de/dws/news/wdc-json-ld-microdata-rdfa-data-corpus-2024-published)). These give real posting dates and cut tokens.
2. **ATS feeds.** When a URL matches a hiring-system board, fetch its public JSON or XML feed instead of the HTML. That covers Greenhouse, Lever, Ashby, Personio and Recruitee ([Greenhouse](https://docs.greenhouse.io/job-board.html), [Lever](https://github.com/lever/postings-api), [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api)).
3. **German public jobs.** The Bundesagentur für Arbeit Jobsuche API is free, needs no signup, and answered live on 4 December 2026. Its terms are undocumented, so ship it as an optional, disabled-by-default adapter labelled "unofficial client of an official service" ([bundesAPI](https://github.com/bundesAPI/jobsuche-api)).
4. **Not job-room.ch.** Its robots.txt says "Do not crawl Job Adverts" ([robots.txt](https://www.job-room.ch/robots.txt)). A user-pasted link still works through the capture window.

**Commute:**

- **Switzerland:** transport.opendata.ch, which accepts addresses directly, asks for caching and the attribution "Timetable data: opentransportdata.swiss" ([docs](https://transport.opendata.ch/docs.html)).
- **Elsewhere:** Transitous, which is free for open-source, non-commercial projects. It requires a contact User-Agent and attribution ([Transitous](https://transitous.org/api/)).

**Salary:** Salarium has no documented API or terms for automated use, so the app shows a "Check in Salarium" link and lets the user enter the result ([Salarium](https://www.salarium.bfs.admin.ch/)).

**Fetching** runs in main with Node's built-in `fetch`, behind a per-host `p-queue` at one request per second and `robots-parser` for automated channels only.

**Extraction:**

- Parse the HTML with linkedom.
- Run Readability on the result. Defuddle is the alternative: it returns Markdown and schema.org data in one pass, but calls itself "very much a work in progress" ([GitHub](https://github.com/kepano/defuddle)).
- Convert to Markdown with turndown and the maintained Joplin GFM plugin.

**Archiving** — the spec's `page.html` — uses the **capture window**:

- A `BrowserWindow` with its own in-memory session partition, no preload, and handlers that deny permissions, downloads, new windows and non-http navigation.
- From main, `executeJavaScriptInIsolatedWorld` reads `document.documentElement.outerHTML`.
- `printToPDF()` writes `page.pdf`.
- `savePage(path, 'MHTML')` can add a faithful single-file copy ([Electron docs](https://www.electronjs.org/docs/latest/api/web-contents)).
- The HTML is stripped of scripts and saved with images into `images/`.

SingleFile is excluded because it is AGPL ([npm](https://www.npmjs.com/package/single-file-cli)). The Rust archiver monolith is no longer needed.

| Need | Pick | Licence | Version (date) | Why | Main alternative |
|---|---|---|---|---|---|
| Web search | SearXNG, Tavily, Exa, Brave adapters; provider-native search as a paid option; no default | Each service's terms; SearXNG AGPL as a separate process | — | Free first, bring-your-own key | Serper / SerpApi (Google results via a scraper) |
| Job feeds | JSON-LD first; Greenhouse, Lever, Ashby, Personio, Recruitee feeds; optional BA Jobsuche | Public APIs | Live 4 Dec 2026 | Clean fields, real dates, pay ranges | LLM extraction from page text |
| HTTP + fair use | Node `fetch` + `p-queue` per host + `robots-parser` | MIT | 10.0.0 / 3.1.2 | One choke point in main | bottleneck, rejected (last release 2019) |
| DOM in Node | linkedom | ISC | 0.18.15 (1 Nov 2026) | Light and fast | jsdom 31.0.1 |
| Readable text | @mozilla/readability | Apache-2.0 | 0.6.0 (repo active 2026) | Spec choice, stable | defuddle 0.19.13 (MIT) |
| JSON-LD types | schema-dts + Zod | Apache-2.0 | 2.1.0 | Typed `JobPosting` | jsonld 9.0.0 (overkill) |
| Markdown | turndown + @joplin/turndown-plugin-gfm | MIT | 7.2.5 / 1.0.71 | Tables survive; the original GFM plugin dates from 2018 | html-to-text 10.0.1 |
| Archive | Capture window: outerHTML + `printToPDF` + optional MHTML | MIT | Electron 45 | Silent, faithful PDF on all OSes | monolith (Rust, 0BSD); SingleFile excluded |
| Commute | transport.opendata.ch; Transitous outside Switzerland; model estimate last | Service terms | Live 4 Dec 2026 | Free, cached, attributed | OJP 2.0 with a free token |

Versions in the table above come from the npm registry ([linkedom](https://www.npmjs.com/package/linkedom), [robots-parser](https://www.npmjs.com/package/robots-parser), [p-queue](https://www.npmjs.com/package/p-queue), [turndown](https://www.npmjs.com/package/turndown), [@joplin/turndown-plugin-gfm](https://www.npmjs.com/package/@joplin/turndown-plugin-gfm), [@mozilla/readability](https://www.npmjs.com/package/@mozilla/readability)).

### Documents, PDF and data storage: Typst CLI, YAML files and an in-memory index

**Typst 0.15.1 ships as the official command-line binary**, downloaded per platform in CI, checksum-verified, bundled as an electron-builder `extraResource`, and run with `execFile`:

- **Determinism flags:** it has every one the spec needs: `--ignore-system-fonts`, `--font-path`, `--creation-timestamp`/`SOURCE_DATE_EPOCH`, `--pdf-standard`, and PNG/SVG output ([args.rs](https://github.com/typst/typst/blob/v0.15.1/crates/typst-cli/src/args.rs)).
- **Size:** 14–23 MB compressed per platform ([release](https://github.com/typst/typst/releases/tag/v0.15.1)).
- **Reproducibility:** Typst 0.15 fixed timezone and floating-point non-determinism ([changelog](https://typst.app/docs/changelog/0.15.0/)), and a user can reproduce any render with the same CLI and a `model.json`.
- **The cost:** `typst compile` "always starts from scratch" ([Typst forum](https://forum.typst.app/t/how-to-interpret-benchmark-timing-information-from-web-app/3369)), so live-preview latency must be measured.

The in-process alternative, `@myriaddreamin/typst-ts-node-compiler`, is stable only on Typst 0.14.2. Its 0.15.1 build is still a release candidate, and the binary is about 50 MB per platform ([npm](https://www.npmjs.com/package/@myriaddreamin/typst-ts-node-compiler)).

**Templates** (classic, sidebar, compact, letter) are written from scratch against one render model. Universe packages under MIT or Unlicense serve as references only, since several CV packages are AGPL or GPL ([package index](https://packages.typst.org/preview/index.json)).

**The dossier is also Typst:** a cover page and outline, then each document placed with `image("doc.pdf", page: n)`. One limit applies: PDF images are not allowed under PDF/A or PDF/UA, so the dossier exports without those standards ([Typst image docs](https://typst.app/docs/reference/visualize/image/)).

**SQLite is not needed in v1.** At open, main reads all the small YAML and Markdown files in one pass, which validation-on-open must do anyway. It then builds typed in-memory maps plus a MiniSearch index, and keeps a disposable `.cache/index.json` keyed by path, mtime, size and hash. This also fixes a contradiction in the spec, which logs AI costs in `app.db` while promising that deleting `app.db` loses nothing. The cost log belongs in data-folder files.

| Need | Pick | Licence | Version (date) | Why | Main alternative |
|---|---|---|---|---|---|
| PDF engine | Typst CLI, bundled, via `execFile` | Apache-2.0 | 0.15.1 (17 Jul 2026) | Same-day upstream; full determinism flags; PDF/SVG/PNG | typst-ts-node-compiler 0.8 (RC) for preview only |
| Templates | Own classic/sidebar/compact/letter | — | — | One render-model contract | MIT/Unlicense Universe packages as references |
| Fonts | 6–8 static OFL families + Typst's embedded fonts | OFL-1.1 (flag) | — | Deterministic output ([google/fonts](https://github.com/google/fonts/tree/main/ofl/inter)) | — |
| PDF text, page count, thumbnails | pdfjs-dist via unpdf (main or utility process) | Apache-2.0 / MIT | 6.5.438 / 2.2.3 | Already needed for CV import ([npm](https://www.npmjs.com/package/unpdf)) | @hyzyla/pdfium (WASM, ~14 MB) |
| Dossier merge | Typst `image(page:)` + outline | Apache-2.0 | 0.15.1 | One engine, one theme | @cantoo/pdf-lib 2.11.1 (original pdf-lib unmaintained since 2021) |
| ICS export | ical-generator | MIT | 11.1.4 (18 Nov 2026) | Zero dependencies | ics 3.12.1 (pulls in yup) |
| Data files | `yaml` Document API + Markdown | ISC | 2.9.1 | Keeps comments and key order on round-trip ([docs](https://eemeli.org/yaml/)) | js-yaml 5.5.0 |
| Schemas | zod | MIT | 4.6.7 | Native JSON Schema export for `docs/schema/` | Valibot 1.6.0 |
| IDs | ulid | MIT | 3.0.2 | Crypto random, monotonic factory | ulidx (stale) |
| Index + search | In-memory maps + minisearch + `.cache/index.json` | MIT | 7.2.0 | No second store to keep in sync ([npm](https://www.npmjs.com/package/minisearch)) | @orama/orama 3.1.18; SQLite only if S6 demands it |
| State machines | Hand-written typed transition table | — | — | Flat 10-state machine; exhaustive tests by construction | xstate 5.33.4 (v6 in beta) |
| Dates | Temporal: native in renderer, temporal-polyfill in main and tests | MIT | 1.0.9 | Keeps offsets; working-day maths | date-fns 4.4.0 + @date-fns/tz |
| History + backups | System `git` via `execFile` (not bundled); fflate zips in main | GPL binary not linked / MIT | fflate 0.8.3 | No linking; no IPC copying | isomorphic-git 1.45.1 (MIT) on Node `fs`: would drop the "git installed" requirement (often missing on Windows), but is kept by two volunteers ([README](https://github.com/isomorphic-git/isomorphic-git)); git2 excluded (libgit2 is GPL with a linking exception) |
| Hashing | `node:crypto` SHA-256 | — | Built in | — | — |

### Tooling, testing, CI and release: one command, Linux-first E2E, zero-cost releases

Removing Rust deletes a whole column of tooling: `cargo test`, clippy, rustfmt, cargo-deny, tauri-driver and the Rust cache action.

**Node version.** Match dev and CI to **Node 24 LTS**, the same major as Electron 45's embedded Node 24.23. Unit tests then run on the same Node major as production main-process code. For example, plain Node 26 has native Temporal and Node 24 does not, so tests on 26 could hide a missing polyfill. Move to Node 26 when Electron does.

**TypeScript stays on 6.0.x.** typescript-eslint's peer range is `typescript >=4.8.4 <6.1.0`, because TS 7.0 shipped without the programmatic API that lint tools need ([npm](https://www.npmjs.com/package/typescript-eslint), [InfoQ](https://www.infoq.com/news/2026/08/typescript-7-released/)).

**E2E testing:**

- It uses **Playwright's `_electron`**. Playwright still calls this "experimental" support, and it requires that the `EnableNodeCliInspectArguments` fuse "is not set to false" ([Playwright docs](https://playwright.dev/docs/api/class-electron)). So CI builds a test-only package with that fuse on, while release builds keep it off.
- It runs on Linux only, under `xvfb-run` and `dbus-run-session`, with an in-memory secret store.
- `@axe-core/playwright` (MPL-2.0) adds the accessibility checks.

**Releases** are cut by release-please with `release-type: node`. Without Tauri there is no `tauri.conf.json` or `Cargo.toml` version to keep in sync.

**Packaging** is done by electron-builder, with these settings:

- `toolsets.appimage: "1.0.3"` (static runtime). The default FUSE2 runtime fails on Ubuntu 24.04+, Fedora and Arch without libfuse2.
- A deb with an AppArmor profile.
- rpm, NSIS (Windows) and dmg+zip (macOS).
- `SHA256SUMS`, build-provenance attestations and an SBOM (software bill of materials) on every release.

Standard GitHub-hosted runners, macOS included, are free for public repositories ([GitHub billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)).

**Signing roadmap:**

- **Now:** unsigned installers with README steps. On macOS: System Settings → Privacy & Security → Open Anyway ([Apple](https://support.apple.com/en-us/102445)). On Windows: SmartScreen → More info → Run anyway.
- **After the first public release:** apply to SignPath Foundation for free Windows signing, if the project qualifies ([SignPath terms](https://signpath.org/terms)).
- **Paid options, for reference:** Apple's $99 a year and Certum's €49 a year.

| Need | Pick | Licence | Version (date) | Why | Main alternative |
|---|---|---|---|---|---|
| Package manager | pnpm (workspaces, catalogs, `allowBuilds`) | MIT | 12.26.0 (2 Dec 2026) | One-day minimum release age, install scripts blocked by default ([pnpm 11 blog](https://pnpm.io/blog/releases/11.0)) | pnpm 11.29 |
| Task runner | None (`pnpm -r`, `tsc -b`) | — | — | Four packages | Turborepo 2.11 |
| Node (dev/CI) | 24 LTS, matching Electron's Node | MIT | 24.23.0 ([dist index](https://nodejs.org/dist/index.json)) | Same runtime as production main | 26 LTS once Electron moves |
| TypeScript | 6.0.x | Apache-2.0 | 6.0.3 | Lint compatibility | TS 7.0.2 for `typecheck` only |
| Lint + format | ESLint 10 + typescript-eslint 8 + Prettier 3 + react-hooks, i18next, jsx-a11y-x | MIT/ISC | 10.16.0 / 8.74.0 / 3.10.2 | Type-aware rules catch async bugs | Biome 2.6.10 |
| Dead code | knip | ISC | 6.51.1 | Agents leave unused exports ([GitHub](https://github.com/webpro-nl/knip)) | — |
| Unit + property tests | Vitest + coverage-v8 + Testing Library + fast-check | MIT | 5.1.2 / 16.3.3 / 4.11.0 | Vite-native; real NodePlatform on temp dirs | — |
| E2E + accessibility | Playwright `_electron` + @axe-core/playwright | Apache-2.0 / MPL-2.0 | 1.65.2 / 4.14.1 | Same Chromium as users; traces | @wdio/electron-service 10.4.1 |
| Visual regression | Typst CLI `--format png` + pixelmatch | Apache-2.0 / ISC | 8.0.0 | No rasteriser drift ([npm](https://www.npmjs.com/package/pixelmatch)) | pdfjs-dist + @napi-rs/canvas (dossier checks) |
| Hooks + privacy guard | lefthook + `scripts/privacy-guard.ts` + Claude Code PreToolUse hook | MIT | 2.2.4 | Cross-OS; enforced, not just advised ([lefthook](https://github.com/evilmartians/lefthook)) | husky 9.1.7 (no release since Nov 2024) |
| Secrets | gitleaks binary (always in CI, locally if installed) | MIT | 8.30.1 | gitleaks-action is no longer MIT ([GitHub](https://github.com/gitleaks/gitleaks-action)) | secretlint 14.1.0 |
| Licences + vulnerabilities | `pnpm licenses list --json` + allowlist script; OSV-Scanner | MIT / Apache-2.0 | Built in / 2.7.1 | No extra dependency for licences ([OSV-Scanner](https://github.com/google/osv-scanner)) | license-checker-rseidelsohn |
| Update bot | Dependabot with groups and cooldown | Service | — | Built into GitHub; an `electron` group | Renovate (AGPL, service only) |
| Commits + versions | commitlint + release-please | MIT / Apache-2.0 | 21.3.0 / 17.12.0 | Release PR you review before shipping ([GitHub](https://github.com/googleapis/release-please)) | changesets 3.1 |
| Release | electron-builder on tag + attest-build-provenance + anchore/sbom-action | MIT / Apache-2.0 | 26.18 / 4.2.2 / 0.24.4 | Zero cost on public runners | Manual builds + `gh release` |

One known friction point: Dependabot pull requests can fail CI when they pull in a dependency younger than pnpm's one-day minimum release age. Set a Dependabot cooldown, or use `minimumReleaseAgeExclude` ([Classmethod](https://dev.classmethod.jp/articles/pnpm-11-minimum-release-age-dependabot-ci-failure/)).

**AGENTS.md** should pin, in under 200 lines:

- Electron 45 and the security rules above.
- TS 6.0, ESLint flat config only, and pnpm 11+ settings in `pnpm-workspace.yaml`.
- Base UI's `render` prop and TanStack Table v9.
- That provider instances are never bare model strings.

Make CLAUDE.md just import it. Claude Code's docs also say a PreToolUse hook is the only way to block an action "regardless of what Claude decides" ([Claude Code docs](https://code.claude.com/docs/en/memory)).

### Licence flags that need an owner decision

| Item | Licence | Status |
|---|---|---|
| libdbus, statically linked inside `@napi-rs/keyring`'s Linux binaries | AFL-2.1 OR GPL-2.0-or-later | Permissive but not on the list; record a decision note to accept the AFL-2.1 option |
| Bundled fonts | OFL-1.1 | Permissive for fonts but not on the list; same treatment |
| Electron runtime | Includes LGPL components dynamically linked, as Tauri's WebKitGTK does | Not verified for 2026 |
| Excluded | AGPL: SingleFile, MuPDF, TruffleHog. EPL/GPL: elkjs | Never used |
| SearXNG, Renovate | AGPL | Only ever separate processes or services; nothing ships |

## Cost and privacy labels put free options first

The AI setup screen should list providers **without a preselection**, free options first. Each option carries a cost label and a privacy label, plus the date the label was checked. Prices and terms below were retrieved on 4 December 2026.

Gemini needs special handling. Its free tier normally lets Google use your content to improve its products, with human review. But **in the EEA, Switzerland and the UK the paid-tier data terms apply to unpaid quota** ([Gemini terms](https://aistudio.google.com/docs/terms)). So the app should ask for the user's region, or show the stricter label when it can't tell. The same terms restrict API clients offered to users in those regions to paid services, which needs a legal read for a bring-your-own-key app.

GitHub Models was retired on 30 July 2026 and should not appear ([GitHub Docs](https://docs.github.com/en/github-models/use-github-models/prototyping-with-ai-models)).

| AI provider | Cost label | Privacy label | Source |
|---|---|---|---|
| Ollama / LM Studio (local) | Free; runs on your computer (16 GB RAM: ~12B models) | Nothing leaves your machine | [Ollama](https://docs.ollama.com/api/openai-compatibility) |
| Gemini API, free tier | Free with limits; Google account, 18+, no card | EEA/CH/UK: not used to improve Google products (paid terms apply). Elsewhere: may be used to improve Google products; humans may read it | [Gemini pricing](https://aistudio.google.com/docs/pricing), [terms](https://aistudio.google.com/docs/terms) |
| Mistral, Experiment plan | Free with limits; phone verification, no card | May be used to train Mistral models; opt out under Admin → Privacy | [Mistral help](https://help.mistral.ai/en/articles/347617-do-you-use-my-user-data-to-train-your-artificial-intelligence-models) |
| OpenRouter `:free` models | Free: 50 requests/day; 1,000/day only after a one-time $10 credit purchase (paid) | OpenRouter does no logging unless you opt in; the model's host may log or train | [limits](https://openrouter.ai/docs/api/reference/limits), [FAQ](https://openrouter.ai/docs/faq) |
| Groq, free plan | Free with limits | Not retained by default; zero data retention available; training stance not stated | [Groq](https://console.groq.com/docs/your-data) |
| OpenAI | Paid (e.g. gpt-6-luna $0.10 in / $0.50 out per 1M tokens); free daily tokens only if you share data | Not used for training by default; abuse logs up to 30 days. Data-sharing programme: shared with OpenAI | [pricing](https://developers.openai.com/api/docs/pricing), [data](https://developers.openai.com/api/docs/guides/your-data) |
| Anthropic | Paid; no free tier, $5 minimum (Haiku 5.5 $0.10 / $0.50 per 1M) | Not used for training (API) | [pricing](https://platform.claude.com/docs/en/about-claude/pricing), [privacy](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training) |
| Gemini API, paid | Paid (e.g. 3.1 Flash-Lite $0.25 / $1.50 per 1M) | Not used to improve products; logged for a limited time for abuse checks | [terms](https://aistudio.google.com/docs/terms) |
| Mistral, pay-as-you-go | Paid | You can opt out of training; the default is not stated on official pages | [Mistral help](https://help.mistral.ai/en/articles/347617-do-you-use-my-user-data-to-train-your-artificial-intelligence-models) |
| OpenRouter, paid models | Paid; live per-model prices | OpenRouter does no logging unless you opt in; host policy varies by model | [FAQ](https://openrouter.ai/docs/faq) |
| Custom OpenAI-compatible endpoint | Unknown: depends on the endpoint | Depends on who runs it; local endpoints stay on your machine | — |

**Search sources** follow the same pattern. The owner's rule counts a free-quota API as zero-cost only if the app stops before the quota. So the app keeps a local counter per source and per calendar month:

- It stops at 90 % of the free quota and records why in the run log.
- It defaults Tavily to basic search, which costs one credit instead of two.
- It counts Brave and Exa usage as requests × list price, because they spend dollar credits.

Brave's terms forbid storing search results "in whole or in part" ([Brave terms](https://api-dashboard.search.brave.com/documentation/resources/terms-of-service)), so run logs keep only the URLs actually fetched, not Brave's titles and snippets. This is a reading of the terms, not legal advice.

**Every provider-native search is paid** and gets that label. A 15-query scheduled run through Anthropic or OpenAI costs about $0.15 in search fees before tokens, or roughly $3–5 a month on weekdays.

| Search or data source | Cost label | Privacy label | Source |
|---|---|---|---|
| SearXNG, self-hosted | Free, no quota; needs Docker and JSON enabled in `settings.yml` | Queries go to your own server, which forwards them to public search engines | [SearXNG](https://docs.searxng.org/admin/settings/settings_search.html) |
| Tavily | Free: 1,000 credits/month, no card (basic search = 1 credit); then $0.008/credit | Queries, built from your criteria, go to Tavily; retention terms not reviewed | [Tavily](https://www.tavily.com/pricing) |
| Exa | Free: $10 credit/month, resets on the 1st, no payment method (~1,400 `auto` searches); then $7/1k | Queries go to Exa; retention terms not reviewed | [Exa](https://exa.ai/pricing) |
| Brave Search API | Free: $5 credit/month (~1,000 searches), card required; then $5/1k | Queries go to Brave; results may not be stored | [Brave](https://brave.com/search/api/) |
| Serper | 2,500 free queries (one-time or monthly unclear), no card; then paid | Google results through a third-party scraper | [Serper](https://serper.dev/) |
| SerpApi | Free: 250/month; then from $25/month | Google results through a third-party scraper | [SerpApi](https://serpapi.com/pricing) |
| Anthropic web search | Paid: $10 per 1,000 searches + result tokens | Same as the Anthropic provider | [Anthropic](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) |
| OpenAI web search | Paid: $10 per 1,000 calls + content tokens | Same as the OpenAI provider | [OpenAI](https://developers.openai.com/api/docs/pricing) |
| Gemini grounding (Gemini 3+) | Paid: needs billing; 5,000 requests/month included, then $14/1k; not available on the free tier | Same as Gemini paid | [Gemini pricing](https://aistudio.google.com/docs/pricing) |
| OpenRouter web search (Exa) | Paid: $0.007 per request | OpenRouter plus Exa | [OpenRouter](https://openrouter.ai/docs/guides/features/web-search) |
| Perplexity Search API | Paid: $5/1k, or $1/1k in fast mode | Queries go to Perplexity | [Perplexity](https://docs.perplexity.ai/getting-started/pricing) |
| Mistral web search | Paid: price not published where checked | Same as Mistral | [@ai-sdk/mistral docs](https://app.unpkg.com/@ai-sdk/mistral@4.0.94/files/docs/20-mistral.mdx) |
| ATS feeds (Greenhouse, Lever, Ashby, Personio, Recruitee) | Free, public | Request goes to the employer's hiring system | [Greenhouse](https://docs.greenhouse.io/job-board.html) |
| BA Jobsuche (Germany) | Free, no signup; terms undocumented | Queries go to the Bundesagentur für Arbeit | [bundesAPI](https://github.com/bundesAPI/jobsuche-api) |
| Adzuna | Free key; "personal job search" use; logo attribution | Queries go to Adzuna | [Adzuna terms](https://developer.adzuna.com/docs/terms_of_service) |
| transport.opendata.ch / Transitous | Free; attribution; cache | Origin and job location go to the service | [opendata.ch](https://transport.opendata.ch/docs.html), [Transitous](https://transitous.org/api/) |

These sources are excluded:

- **Google Custom Search JSON API:** closed to new customers; existing customers must move off it by 1 January 2027 ([Google](https://developers.google.com/custom-search/v1/overview)).
- **Bing Search APIs:** retired 11 August 2025 ([Microsoft](https://learn.microsoft.com/en-us/lifecycle/announcements/bing-search-api-retirement)).
- **DuckDuckGo:** no web-results API.
- **Kagi:** $12 per 1,000 searches, no free tier.
- **Jina Search:** a one-time token grant.
- **Scraping:** of job-room.ch, Glassdoor or Salarium's internal API.

## The switch rewrites spec sections 3, 4, 14 and 16 and needs six spikes

Record the shell change as decision note `0001-electron-shell.md`, with this report's comparison as its context. The spec then changes as follows.

| Spec section | Change |
|---|---|
| §3 opening | Replace "a Tauri 2 desktop app … thin Rust layer" with: an Electron desktop app; UI, domain logic and native glue are TypeScript; the main process does files, keychain, HTTP and scheduling; a bundled Typst CLI renders PDFs |
| §3 architecture | Core and AI run in the Electron main process behind `Platform` (`NodePlatform` in the app, `InMemoryPlatform` in tests). The renderer is sandboxed UI that reaches core only through typed IPC. CPU-heavy work goes to one `utilityProcess` |
| §3 stack table | Desktop shell → Electron 45 + electron-vite 6 + electron-builder 26 |
| | UI → shadcn/ui on Base UI |
| | Graph views → custom `RoundsChain`, not React Flow |
| | Document rendering → Typst 0.15.1 CLI |
| | PDF reading → pdf.js via unpdf in main |
| | Web pages → Node `fetch` + linkedom + Readability, with JSON-LD and ATS feeds first |
| | Storage → files + in-memory index + MiniSearch; no SQLite or `tauri-plugin-sql` |
| | Secrets → `@napi-rs/keyring` |
| | i18n → add i18next-cli |
| | Package manager → pnpm 12 |
| | Tests → Vitest + Playwright `_electron`; no `cargo test` or tauri-driver |
| §3 module boundaries | Shell becomes `apps/desktop/src/main` + `src/preload`. Delete "headless CLI entry point for OS-scheduled runs". Add the capture window and the utility process. Every IPC procedure validates input with Zod and checks the sender |
| §3 repo layout | `apps/desktop/src/{main,preload,renderer}`; no `src-tauri`. Typst binaries are fetched and checksummed in CI into `resources/`, never committed |
| §3 background work | Replace OS tasks and the headless CLI with: scheduler in main (croner, 30 s wall-clock check, `resume` hook); tray; opt-in autostart minimised to tray; close-to-tray only when a tray host exists; single-instance lock; catch-up offer at launch |
| §3 new subsection | **Electron security baseline (MUST):** sandbox, context isolation, no Node integration, preload exposes only the IPC link, `app://` protocol, CSP, deny permissions, navigation and new windows, fuses in release builds |
| | **Upgrade policy:** stay within Electron's three supported majors |
| §4 intro and layout | `app.db` → `.cache/` (rebuildable index; "deleting `.cache/` MUST lose nothing"). Add `usage/<yyyy-mm>.jsonl` for the AI cost log. Add optional `jobs/<id>/posting/page.mhtml` |
| §4 writing safely | Temp name `<file>.tmp-<ulid>`; fsync file and parent directory on POSIX; retry the rename on Windows `EPERM`/`EBUSY`. `.lock` is created exclusively and is stale if on the same host with a dead pid. The watcher (chokidar) ignores the app's own writes by hash, plus `.lock`, `.cache/`, `.backups/`, `.quarantine/` and temp files |
| §4 validation and fixtures | Step 6: index cache missing, unreadable or stale → rebuild (drop `PRAGMA integrity_check`). Fixture "corrupt `app.db`" → "corrupt index cache" |
| §4 backups | Zips written with fflate in main; history via system `git` with fixed argument arrays (open question 7's default stays) |
| §14 providers | Built-in adapters: Anthropic, OpenAI, Gemini, Mistral, OpenRouter and OpenAI-compatible (Ollama, LM Studio, custom) on AI SDK 7. Delete "Anthropic (default)". Several providers at once; provider + model per tier with an optional per-skill override; Azure, Bedrock and Vertex out of v1. Capabilities and prices come from a bundled models.dev snapshot with `retrievedAt` |
| §14 web search | Provider-native search labelled paid. External sources: SearXNG, Tavily, Exa, Brave, each labelled, with no default. Quota guard stops at 90 %. Replace "e.g. Brave Search" |
| §14 HTTP | "Through the shell" → "from the main process". A key-injecting `fetch` bound to each provider's base-URL origin; plain http only for localhost |
| §14 keys and secrets | `@napi-rs/keyring` with Linux pinned to Secret Service; never a plaintext or `safeStorage` fallback. No keychain → AI disabled with an explanation; environment variables as an opt-in advanced fallback. Settings shows "key stored" (not a masked key) with Test and Remove |
| §14 skills | Parse frontmatter with `yaml`; strict renderer. Redaction markers use `[[PERSON_NAME]]`, distinct from skill inputs `{{input}}`; never re-render model output |
| §14 cost and limits | Cost log in `usage/*.jsonl`, not `app.db`. Price table records `retrievedAt` |
| §14 untrusted input | Capture window: separate in-memory session partition, no preload, deny handlers; the page is read in an isolated world |
| §14 testing AI | MockProvider at the `AiProvider` boundary (AI SDK mock models inside); evals via vitest-evals |
| §16 repository and licences | Licence policy lists allowed SPDX ids; decision notes for AFL-2.1 (libdbus) and OFL-1.1 (fonts); list of excluded copyleft tools |
| §16 privacy guards | `.gitignore`: `.cache/` replaces `*.db`. gitleaks binary in CI instead of gitleaks-action. Add a Claude Code PreToolUse hook |
| §16 testing table | Shell row → "main-process platform: atomic write, lock, keychain mock, Typst CLI, HTTP fetch against a local server, in Vitest on temp dirs". Render row → Typst PNG + pixelmatch. E2E row → Playwright `_electron` + axe on Linux. Delete `cargo test`, WebdriverIO and tauri-driver |
| §16 CI and release | Lint without clippy/rustfmt; add knip, the licence check and OSV-Scanner. Releases via electron-builder: AppImage (static runtime), deb with AppArmor profile, rpm, NSIS, dmg+zip, with SHA256SUMS, provenance and SBOM. Auto-update via electron-updater, opt-in, for Linux and Windows; macOS shows a download link. README covers unsigned-app steps; SignPath Foundation after the first release if eligible |
| §17 M0 | "The Tauri app starts" → "the Electron app starts with a sandboxed renderer and typed IPC". Add a security-baseline test and spikes S1–S6 below |
| §17 M2 | Provider setup with several providers, no default, cost and privacy labels, keychain probe and refusal message |
| §17 M3 | Render through the Typst CLI with `SOURCE_DATE_EPOCH`; record preview latency against the 300 ms debounce |
| §17 M4–M5 | Capture window with `printToPDF`; archive = HTML + PDF + images (+ optional MHTML); JSON-LD and ATS-feed intake |
| §17 M6 | Delete "OS task registration on all three OSes; headless CLI". Add tray, autostart minimised, launch catch-up, resume check and the search quota guard |
| §17 M8 | electron-builder installers; opt-in auto-update on Linux and Windows; update notice on macOS |
| §18 decided | Q3: React. Q4: no default provider; labelled list. Q5: no default search source; free-first list including SearXNG; native search labelled paid |
| §18 changed | Q6: Transitous outside Switzerland. Q10: moot without a CLI; revisit after v1. Q11: generic ATS-feed adapters plus optional BA Jobsuche |
| §18 new | Accept AFL-2.1 and OFL-1.1? Legal read of Gemini's EEA/CH/UK "API Clients" clause. Brave's storage clause. Ask BFS before any automated Salarium use. Apply to SignPath? |

Smaller knock-on edits follow in other sections:

- **§6:** onboarding step 2 shows the labelled, unpreselected provider list.
- **§7:** automated fetches use a stable `career-aid` user-agent token for robots matching, and the "built-in webview window" becomes the Electron capture window.
- **§8:** Salarium becomes a link plus user-entered figures.
- **§9:** the archive's PDF comes from `printToPDF`.
- **§12:** on unsigned macOS, notifications fall back to the home screen and tray.

The spikes below take roughly four to five days in total; that is an estimate. Each turns an open number in this report into a measurement before M1 starts.

| Spike | What to do | Pass criterion | If it fails |
|---|---|---|---|
| S1 Linux smoke and footprint (~1 day) | Electron skeleton on the owner's machine (Wayland, GPU, display scale): Base UI dialogs, a 3,000-row virtual list, CodeMirror with German dead keys, a react-pdf page, a Recharts chart. Measure idle memory after 10 minutes with `smem`. Record installer sizes for AppImage, deb, NSIS and dmg | Starts without env-var hacks; smooth scrolling; memory and sizes recorded | Check GPU flags. If memory is unacceptable, apply the flip table |
| S2 Typst CLI (~0.5 day) | Compile the Jane Doe 2-page CV 20 times cold to PDF and per-page SVG on all three OSes. Compile twice and compare bytes. Launch the bundled binary from an unsigned macOS app | Export under 1 s (M3); preview near the 300 ms budget; identical bytes; no Gatekeeper block | Try a long-running `typst watch` fed by rewriting `model.json` (untested idea), or typst-ts-node-compiler 0.8 for preview only |
| S3 Keychain (~0.5 day) | `@napi-rs/keyring` pinned to Secret Service on GNOME, KDE and a window manager with no Secret Service. macOS unsigned across one update. Windows | Clear messages for each error code; no silent fallback; macOS re-prompt behaviour known | Small prebuilt addon on keyring-core + zbus store |
| S4 OS integration and packaging (~1 day) | AppImage (static runtime) on Ubuntu 24.04 and Fedora; deb with AppArmor profile. Tray on GNOME with and without AppIndicator, and on KDE. Autostart minimised. Notifications, including ad-hoc-signed macOS. electron-updater on AppImage and NSIS | Chromium sandbox stays on; tray menu works; fallbacks behave as designed | Make deb/rpm the primary download on Ubuntu; document the GNOME extension |
| S5 AI streaming and capture (~1 day) | `streamText` through an electron-trpc subscription with cancel for Anthropic, Gemini free tier and Ollama JSON-schema output. Capture three real postings (jobs.ch, a Greenhouse board, a canton page) with `outerHTML` and `printToPDF`. Run Readability vs Defuddle on linkedom over ~30 saved postings; measure the JSON-LD hit rate | Streams and cancels cleanly; archives readable; extraction acceptable | Switch extractor; use jsdom instead of linkedom; fall back to the hand-written IPC contract |
| S6 Data scale and CI (~0.5 day) | Open a Jane Doe folder scaled to 500 jobs: parse, validate and build MiniSearch in main. Run Playwright `_electron` E2E on GitHub Actions under `xvfb-run` and `dbus-run-session` with the test-fused build | Open time acceptable (owner sets the target); E2E green | Move parsing to the utility process; add SQLite later; try @wdio/electron-service |

## Conclusion

The decisive finding is that the spec's distinctive features are exactly where Tauri runs out of built-ins:

- A tray scheduler that must survive a hidden window.
- A silent PDF archive of untrusted pages.
- Keys that never touch the UI.
- A durable index.

Each forces native code into what the owner wanted as a thin Rust shell. The same features are first-class in Electron, so the app's reliability-critical paths land on mainstream, well-documented APIs instead of bespoke Rust that agents must write and the owner must maintain. Electron's costs are concrete and bounded: a fivefold download size, a major upgrade every two to four months, and weaker free macOS integration. No code exists yet, so this is the cheapest moment to switch. Keeping every native call behind the `Platform` interface keeps the door open: a future Tauri 3 with a stable Chromium runtime, or a measured RAM problem, can be revisited without touching domain logic.

The second lesson is that "zero cost" constrains one platform far more than the others. On Linux and Windows, free tiers, free runners, unsigned updaters and SignPath cover almost everything. On macOS, notifications, login items and auto-update all degrade without Apple's $99-a-year signing, whichever shell is chosen. The free plan therefore leans on in-app fallbacks, which the spec already requires. Those fallbacks should be designed as the primary experience on macOS, not as an afterthought.
