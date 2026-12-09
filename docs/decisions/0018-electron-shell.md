# 0018 — Electron shell: protocol, CSP, permissions, links and fuses

Status: accepted · 2026-12-09 · Roadmap: M0.4 · Spec: §3 (Electron security baseline)

## Context

Spec §3 makes the Electron security baseline a MUST but leaves the details open: the exact CSP, which permissions (if any) the renderer gets, what happens to links to job postings, which fuses are set, and how the E2E build differs. The owner settled six questions on 2026-12-09.

## Decision

1. **Where it lives.** `apps/desktop/src/main/`: `web-preferences.ts` (renderer settings), `app-protocol.ts` (the `app://career-aid` scheme, file resolution, CSP), `harden.ts` (session and web-contents handlers), `fuses.ts` (fuse sets). `security-baseline.test.ts` checks every item against fake Electron objects. `index.ts` only wires them together, with the single-instance lock.
2. **Protocol.** Release pages load from `app://career-aid/…`, a standard, secure scheme with fetch support and no CSP bypass. Files resolve only inside `out/renderer`; anything else answers 404. The unpackaged app under `electron-vite dev` loads the Vite dev server instead.
3. **CSP.** Every `app://` response carries `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'`. The dev server alone allows inline scripts and styles (React refresh) and `ws://localhost:*` (hot reload), and never `unsafe-eval`; a dev-only Vite plugin in `electron.vite.config.ts` injects it as a meta tag, because Vite's response headers don't reach every load.
4. **Permissions.** Every permission request and check, device permission and screen capture is denied, with no exceptions. A later feature that needs one asks the main process over IPC (for example, copying text uses Electron's `clipboard` in main).
5. **Links.** New windows are always denied. An `https:` or `mailto:` link is handed to the system browser or mail app (`shell.openExternal`); every other scheme is dropped. Navigation away from the app's origin and `<webview>` are blocked.
6. **Fuses.** Release builds: `RunAsNode`, `NODE_OPTIONS`, Node CLI/inspect arguments and extra `file://` privileges off; cookie encryption, embedded ASAR integrity validation and load-only-from-ASAR on. The E2E build (`pnpm --filter @career-aid/desktop package:e2e`, config `electron-builder.e2e.config.ts`) differs only in `EnableNodeCliInspectArguments`, which Playwright needs; it is never released. electron-builder applies them from `fuses.ts` (`electronFuses`).
7. **Builds.** Main is an ES module; the sandboxed preload is one bundled CommonJS file (`index.cjs`), because sandboxed preloads can't be ES modules. The renderer is minified. Electron's binary downloads on first run and is checked against the checksums shipped in the `electron` npm package; it needs no install script.

## Consequences

- A feature that wants a browser permission, a new window or another URL scheme changes `harden.ts` and its test in a reviewed change, usually by adding an IPC procedure instead.
- Inline styles set from JavaScript (`element.style`, React's `style` prop) still work under `style-src 'self'`; `<style>` tags and `style=""` attributes in HTML don't.
- M0.7 drives the E2E build with Playwright; M0.11 adds AppImage and deb targets to `electron-builder.config.ts`.
