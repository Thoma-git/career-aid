// Spike S5: streamText through an electron-trpc subscription, cancelled from a sandboxed page.
// Same shape as the app: app:// protocol, sandbox + contextIsolation, the electron-trpc preload,
// strict Zod inputs. The page (renderer/) drives the runs and reports back; main measures what
// happens on its side of the cancel and whether Ollama really stopped generating.
//
//   pnpm build:renderer && pnpm stream [model]
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { initTRPC } from '@trpc/server';
import { streamText } from 'ai';
import { ollama } from 'ai-sdk-ollama';
import { app, BrowserWindow, net, protocol, session } from 'electron';
import { createIPCHandler } from 'electron-trpc/main';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
const model = process.argv.find((a) => a.startsWith('--model='))?.slice(8) ?? 'gemma4:e2b';
const OLLAMA = 'http://127.0.0.1:11434';
const t0 = performance.timeOrigin;
const now = () => t0 + performance.now(); // epoch ms with sub-ms precision, comparable to the page's

const mainLog = []; // per stream: what main saw
const t = initTRPC.create({ isServer: true });

// Ollama runs one request at a time here (Parallel:1). A tiny request right after a cancel
// waits for the cancelled one if Ollama kept generating, so its latency shows whether it stopped.
async function probeLatency() {
  const started = performance.now();
  await fetch(`${OLLAMA}/api/generate`, {
    method: 'POST',
    body: JSON.stringify({ model, prompt: 'ok', stream: false, think: false, options: { num_predict: 1, num_ctx: 4096 } }),
  });
  return Math.round(performance.now() - started);
}

const router = t.router({
  stream: t.procedure
    .input(
      z.strictObject({
        id: z.string().max(40),
        prompt: z.string().min(1).max(4000),
        maxOutputTokens: z.int().min(1).max(2000),
      }),
    )
    .subscription(async function* ({ input, signal }) {
      const entry = { id: input.id, startedAt: now(), chunks: 0 };
      mainLog.push(entry);
      signal?.addEventListener('abort', () => (entry.abortSeenAt = now()), { once: true });
      const result = streamText({
        model: ollama(model, { think: false, options: { num_ctx: 4096 } }),
        prompt: input.prompt,
        maxOutputTokens: input.maxOutputTokens,
        abortSignal: signal,
      });
      try {
        for await (const text of result.textStream) {
          entry.firstTokenAt ??= now();
          entry.chunks++;
          yield { kind: 'text', text };
        }
        const usage = await result.usage;
        entry.finishedAt = now();
        yield { kind: 'done', outputTokens: usage.outputTokens ?? 0 };
      } catch (error) {
        entry.error = error?.name;
      } finally {
        entry.loopEndedAt = now();
        if (entry.abortSeenAt) entry.probeMsAfterCancel = await probeLatency();
      }
    }),

  probe: t.procedure.input(z.strictObject({})).mutation(() => probeLatency()),

  report: t.procedure.input(z.strictObject({ page: z.array(z.record(z.string(), z.unknown())).max(50) })).mutation(({ input }) => {
    const out = { model, at: new Date().toISOString(), electron: process.versions.electron, page: input.page, main: mainLog };
    mkdirSync(path.join(here, 'results'), { recursive: true });
    writeFileSync(path.join(here, 'results', 'stream.json'), JSON.stringify(out, null, 2));
    setTimeout(() => app.quit(), 200);
    return 'saved';
  }),
});

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

app.whenReady().then(() => {
  const dist = path.join(here, 'renderer', 'dist');
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const file = path.normalize(path.join(dist, decodeURIComponent(pathname)));
    if (!file.startsWith(dist + path.sep)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString()).then(
      (res) =>
        new Response(res.body, {
          headers: {
            'content-type': res.headers.get('content-type') ?? 'text/html',
            'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'",
          },
        }),
    );
  });
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));

  const win = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      // Self-contained (requires only `electron`), so it runs in a sandboxed preload unbundled.
      preload: path.join(here, 'node_modules', 'electron-trpc', 'dist', 'preload-auto.cjs'),
    },
  });
  // As in the app: our own preload exposes the link; electron-trpc registers no session preload.
  createIPCHandler({ router, windows: [win], preload: false });
  win.webContents.on('console-message', (e) => appendFileSync(path.join(here, 'results', 'console.log'), `${e.message}\n`));
  mkdirSync(path.join(here, 'results'), { recursive: true });
  win.loadURL('app://spike/index.html');
});
