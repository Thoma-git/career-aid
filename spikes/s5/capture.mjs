// Spike S5: capture public job postings as `outerHTML` + `printToPDF` from a hidden, sandboxed
// window in its own in-memory session (spec §7 page capture). Third-party pages are untrusted:
// no preload, no Node, permissions/downloads/new windows denied, the DOM read from an isolated world.
// Everything it saves goes to a folder outside the repository; only counts and timings are reported.
//
//   electron capture.mjs discover <listingUrl> <hrefRegex>    → prints matching links (rendered DOM)
//   electron capture.mjs capture <urls.tsv> <outDir>           → <n>.html, <n>.pdf, <n>.json per line
//   urls.tsv: one "<category>\t<url>" per line.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { app, BrowserWindow, session } from 'electron';

const [mode, arg1, arg2] = process.argv.slice(2);
const ISOLATED_WORLD = 1001;
const LOAD_TIMEOUT_MS = 30_000;

function captureSession() {
  // No "persist:" prefix: cookies and storage live in memory only and vanish on quit.
  const ses = session.fromPartition('s5-capture');
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', (event) => event.preventDefault());
  return ses;
}

function newWindow(ses) {
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 1600,
    webPreferences: {
      session: ses,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: true, // most boards render the posting with JavaScript
      backgroundThrottling: false,
      webgl: false,
      spellcheck: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.setAudioMuted(true);
  return win;
}

const inPage = (win, code) => win.webContents.executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [{ code }]);

// Wait until the visible text stops growing for 1 s (JS-rendered boards), at most 10 s.
async function settle(win) {
  const started = performance.now();
  let last = -1;
  let stableSince = performance.now();
  while (performance.now() - started < 10_000) {
    const len = await inPage(win, 'document.body ? document.body.innerText.length : 0');
    if (len !== last) {
      last = len;
      stableSince = performance.now();
    } else if (performance.now() - stableSince >= 1000) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  return { settleMs: Math.round(performance.now() - started), textLength: last };
}

async function load(win, url) {
  let httpStatus;
  win.webContents.on('did-navigate', (_e, _url, code) => (httpStatus = code));
  const started = performance.now();
  await Promise.race([
    win.loadURL(url),
    new Promise((_, reject) => setTimeout(() => reject(new Error('load timeout')), LOAD_TIMEOUT_MS)),
  ]);
  return { httpStatus, loadMs: Math.round(performance.now() - started) };
}

async function discover(url, pattern) {
  const win = newWindow(captureSession());
  await load(win, url);
  await settle(win);
  // Listings are often in an iframe (canton portals): read every frame. Discovery only, so the
  // frames' main world is fine here; captures read the top frame from an isolated world.
  const hrefs = [];
  for (const frame of win.webContents.mainFrame.framesInSubtree) {
    hrefs.push(...(await frame.executeJavaScript('[...document.querySelectorAll("a[href]")].map((a) => a.href)').catch(() => [])));
  }
  const re = new RegExp(pattern);
  for (const href of [...new Set(hrefs)].filter((h) => re.test(h))) console.log(href);
}

async function captureAll(listFile, outDir) {
  mkdirSync(outDir, { recursive: true });
  const ses = captureSession();
  const lines = readFileSync(listFile, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  for (const [i, line] of lines.entries()) {
    const [category, url] = line.split('\t');
    const n = String(i + 1).padStart(2, '0');
    const meta = { n, category };
    const win = newWindow(ses);
    try {
      Object.assign(meta, await load(win, url));
      Object.assign(meta, await settle(win));
      meta.sameHostAfterLoad = new URL(win.webContents.getURL()).host === new URL(url).host;

      let started = performance.now();
      const html = await inPage(win, '"<!DOCTYPE html>\\n" + document.documentElement.outerHTML');
      meta.outerHtmlMs = Math.round(performance.now() - started);
      meta.htmlBytes = Buffer.byteLength(html);
      writeFileSync(path.join(outDir, `${n}.html`), html);

      if (process.env.S5_PRINT_CSS) {
        // Some boards lock scrolling (body `position: fixed` at viewport height, e.g. while a consent
        // dialog is open) or use fixed-height scroll boxes; print then cuts after page 1. Release
        // both in print so the whole posting reaches the PDF.
        await win.webContents.insertCSS(
          '@media print { *, *::before, *::after { overflow: visible !important; max-height: none !important; } html, body { position: static !important; height: auto !important; } }',
          { cssOrigin: 'user' },
        );
      }
      if (process.env.S5_SCREEN_MEDIA) {
        // Print with the screen styles instead of the site's print stylesheet.
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { media: 'screen' });
      }
      started = performance.now();
      const pdf = await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' });
      meta.pdfMs = Math.round(performance.now() - started);
      meta.pdfBytes = pdf.length;
      meta.pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
      writeFileSync(path.join(outDir, `${n}.pdf`), pdf);
      // The URL is kept beside the capture (outside the repository) for extract.mjs's base URL.
      writeFileSync(path.join(outDir, `${n}.url`), url);
    } catch (error) {
      meta.error = String(error.message ?? error);
    } finally {
      win.destroy();
    }
    writeFileSync(path.join(outDir, `${n}.json`), JSON.stringify(meta, null, 2));
    console.log(JSON.stringify(meta));
  }
}

app.whenReady().then(async () => {
  try {
    if (mode === 'discover') await discover(arg1, arg2);
    else if (mode === 'capture') await captureAll(arg1, arg2);
    else console.error('usage: capture.mjs discover <url> <regex> | capture <urls.tsv> <outDir>');
  } catch (error) {
    console.error('failed:', error.message);
  }
  app.quit();
});
app.on('window-all-closed', () => {});
