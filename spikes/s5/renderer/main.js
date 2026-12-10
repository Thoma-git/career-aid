// Drives the streaming runs from the sandboxed page and reports the page-side numbers to main.
import { createTRPCClient } from '@trpc/client';
import { ipcLink } from 'electron-trpc/renderer';

const trpc = createTRPCClient({ links: [ipcLink()] });
const status = document.getElementById('status');
const out = document.getElementById('out');
const now = () => performance.timeOrigin + performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = [];

const SHORT = 'In three short sentences, describe Lake Lucerne.';
const LONG = 'Write a detailed 800-word essay about the history of Swiss railways.';

// One stream. cancel: 'never' | { afterFirstTokenMs } | { afterSubscribeMs }
function run(id, prompt, maxOutputTokens, cancel) {
  return new Promise((resolve) => {
    const row = { id, subscribedAt: now(), chunks: 0, chunksAfterCancel: 0, chars: 0 };
    let sub;
    const finish = () => {
      row.endedAt ??= now();
      resolve(row);
    };
    const doCancel = () => {
      row.cancelledAt = now();
      sub.unsubscribe();
      setTimeout(finish, 1500); // watch for stray chunks after the cancel
    };
    sub = trpc.stream.subscribe(
      { id, prompt, maxOutputTokens },
      {
        onData(msg) {
          if (row.cancelledAt) {
            row.chunksAfterCancel++;
            return;
          }
          if (msg.kind === 'text') {
            if (!row.firstTokenAt) {
              row.firstTokenAt = now();
              if (cancel.afterFirstTokenMs) setTimeout(doCancel, cancel.afterFirstTokenMs);
            }
            row.chunks++;
            row.chars += msg.text.length;
            out.textContent += msg.text;
          } else {
            row.outputTokens = msg.outputTokens;
          }
        },
        onError(err) {
          row.error = String(err?.message ?? err);
          finish();
        },
        onComplete: finish,
      },
    );
    if (cancel.afterSubscribeMs) setTimeout(doCancel, cancel.afterSubscribeMs);
  });
}

async function main() {
  status.textContent = 'warming up the model…';
  page.push({ id: 'warm-probe', ms: await trpc.probe.mutate({}) });
  page.push({ id: 'idle-probe-1', ms: await trpc.probe.mutate({}) });
  page.push({ id: 'idle-probe-2', ms: await trpc.probe.mutate({}) });

  for (let i = 1; i <= 3; i++) {
    status.textContent = `full stream ${i}/3`;
    out.textContent = '';
    page.push(await run(`full-${i}`, SHORT, 120, {}));
  }
  for (let i = 1; i <= 3; i++) {
    status.textContent = `cancel mid-stream ${i}/3`;
    out.textContent = '';
    page.push(await run(`cancel-mid-${i}`, LONG, 1500, { afterFirstTokenMs: 2000 }));
    await sleep(500);
  }
  for (let i = 1; i <= 2; i++) {
    status.textContent = `cancel before first token ${i}/2`;
    out.textContent = '';
    page.push(await run(`cancel-early-${i}`, LONG, 1500, { afterSubscribeMs: 50 }));
    await sleep(500);
  }
  await sleep(3000); // let main finish its probes after the last cancel
  status.textContent = 'saving…';
  await trpc.report.mutate({ page });
  status.textContent = 'done';
}

main().catch((e) => (status.textContent = `failed: ${e}`));
