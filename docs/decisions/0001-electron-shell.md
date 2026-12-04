# 0001 — Electron as the desktop shell

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md) · Amended by: [0011](0011-local-models-search-path-quotas.md)

## Context

The spec chose Tauri 2 with a thin Rust layer. The owner's priorities, in order:

1. Reliable on Linux, macOS and Windows, with Linux as the main development and test platform.
2. Easy for AI coding agents to build and for one person to maintain.
3. Few languages and moving parts.
4. Small installer and low memory use.

Research in December 2026 found:

- On Linux, Tauri 2 renders with WebKitGTK, which has open bugs: blank windows on NVIDIA GPUs, a 60 fps cap at fractional display scaling, blank windows under Xvfb in CI, and no inline PDF display. Tauri's fix, a Chromium runtime, exists only in the Tauri 3 alpha.
- Four spec features have no built-in support in Tauri and would need custom Rust: a scheduler that survives a hidden window (hidden webviews are throttled), silent print-to-PDF of job pages, streaming AI calls with keys kept out of the webview, and a working SQLite index (`tauri-plugin-sql` transactions are broken).
- Electron ships one Chromium on all three OSes, has an unthrottled Node main process and has `printToPDF` built in.

## Decision

Build career-aid on Electron, pinned to a supported major (45 at the time of writing). All code is TypeScript; the repository contains no Rust.

**Process model**

- The **main process** runs `packages/core`, `packages/ai` and `packages/render` and implements `Platform` as `NodePlatform`: files, keychain, HTTP, Typst CLI, scheduler, tray, notifications, autostart and the capture window.
- One **`utilityProcess`** takes CPU-heavy work: PDF text extraction and revalidation from the Repair Center. Validation on open runs in the main process unless spike S6 shows it is too slow (decision 0005).
- The **renderer** is a sandboxed React app. It reaches core only through typed IPC (electron-trpc with Zod-validated inputs).
- Build with electron-vite; package with electron-builder.

**Security baseline (MUST)**

- `sandbox` and `contextIsolation` on, `nodeIntegration` off.
- The preload exposes only the IPC link.
- App pages load from an `app://` protocol, never `file://`, with a strict Content Security Policy.
- Handlers deny permission requests, navigation away from the app, and new windows.
- The IPC router rejects senders other than the app's own pages.
- Release builds set Electron fuses that disable Node features such as `RunAsNode`.

**Upgrade policy:** stay within Electron's three supported majors (a new major ships every 8 weeks). Every upgrade runs the full E2E suite.

## Consequences

- One language and one rendering engine. E2E tests run on the same Chromium that users get.
- Installers are larger: an estimated 130–180 MB against 20–40 MB for Tauri (not yet measured).
- The app must move to a new Electron major at least every six months. Breaking changes land about once per major.
- On unsigned macOS, OS notifications and login items degrade. The app falls back to in-app reminders, and the README explains how to add the login item by hand. No OS gets auto-update; all three get an opt-in update notice (decision 0011).
- Spike S1 (M0) checks rendering, memory and installer size on the owner's Linux machine. The research report lists the conditions that would reopen this decision, such as a hard size limit or Electron memory use far above a Tauri skeleton.
- Every native call stays behind `Platform`, so a later move (for example to Tauri 3 with Chromium) doesn't touch domain logic.
