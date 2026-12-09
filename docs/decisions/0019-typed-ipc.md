# 0019 — Typed IPC: sender check, input rules and plain JSON

Status: accepted · 2026-12-09 · Roadmap: M0.5 · Spec: §3 (stack, module boundaries, Electron security baseline)

## Context

Spec §3 sets electron-trpc as the bridge between UI and core. It requires a Zod check on every input and a router that rejects senders other than the app's own pages. It doesn't say what counts as the app's own page or how "every input" is enforced. It also doesn't say what may cross IPC. The owner settled these on 2026-12-09.

## Decision

1. **Library.** `electron-trpc` 1.0.0 on tRPC 11. Our own preload calls `exposeElectronTRPC()`, so the handler runs with `preload: false` and registers no preload on any session. The preload exposes one global, `electronTRPC`, with `sendMessage` and `onMessage` only.
2. **Where it lives.** `apps/desktop/src/main/ipc/`:
   - `trpc.ts` holds the only procedure builder.
   - `router.ts` holds the procedures. The renderer imports its `AppRouter` type, never its code.
   - `sender.ts` holds the sender check.
   - `handler.ts` wires the router to electron-trpc.
3. **Sender check.** A call is served only when its sending frame:
   - still exists,
   - is the top frame of its window,
   - and has the app's origin: `app://career-aid`, or the Vite dev server when unpackaged.
   
   Anything else, sub-frames of the app's own page included, gets `FORBIDDEN`. `security-baseline.test.ts` covers this check.
4. **Inputs.** Procedures are built only with `procedure(schema)` from `ipc/trpc.ts`, and the schema must be `z.void()` or a `z.strictObject`, so unknown keys are rejected rather than dropped. A missing schema is a compile error. A loose `z.object` has the same type as a strict one, so the builder throws when the router is built. Numbers and strings have bounds. As a backstop, a test walks the router and fails on any procedure without an input schema.
5. **Errors and logs.** A failed call is logged as one line: the procedure path and the error code, never the input. Stack traces reach the renderer only in unpackaged builds (`isDev`).
6. **Plain JSON.** No transformer such as superjson: what crosses IPC is plain JSON, with dates as ISO strings. A later step that needs richer types revisits this.
7. **Renderer client.** One `createTRPCClient` with `ipcLink()` in `src/renderer/src/trpc.ts`. M0.8b wraps it in TanStack Query with `networkMode: 'always'`.

## Consequences

- A new procedure needs an input schema and a test before the router test passes, so no input reaches core unchecked.
- Content in a sub-frame can never reach core, even if a later screen embeds one, such as a PDF preview.
- Subscriptions receive an `AbortSignal`: when the page stops one or navigates away, the procedure must stop its work (see `example.ticks`).
- The `example` router (`example.increment` and `example.ticks`) shows the three procedure kinds. M1 removes it once the first real procedures exist; `system.info` stays.
- Electron-trpc is a single-maintainer package. If it falls behind Electron or tRPC, a replacement only needs to follow the same contract: one channel, the sender check and Zod inputs.
