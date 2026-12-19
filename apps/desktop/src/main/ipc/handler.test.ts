// Drives electron-trpc's real IPC handler through a fake `electron` module: a message goes in
// as the renderer would send it, and the replies come out of the sending frame.
import { EventEmitter } from 'node:events';

import { ipcMain } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_ORIGIN, isSameOrigin } from '../app-protocol';
import { startIpcHandler } from './handler';
import { testWorkspace } from './test-workspace';

vi.mock('electron', async () => {
  const events = await import('node:events');
  return { ipcMain: new events.EventEmitter(), session: {}, webFrameMain: { fromId: () => null } };
});

interface Reply {
  clientId: string;
  message: {
    id: number;
    result?: { type: string; data?: unknown };
    error?: { data: { code: string } };
  };
}

let nextFrameId = 1;
function fakeFrame(url: string, parent: unknown = null) {
  const replies: Reply['message'][] = [];
  const contents = Object.assign(new EventEmitter(), { id: nextFrameId, isDestroyed: () => false });
  const frame = {
    url,
    parent,
    frameTreeNodeId: nextFrameId++,
    detached: false,
    isDestroyed: () => false,
    send: (_channel: string, reply: Reply) => replies.push(reply.message),
  };
  const send = (message: unknown) => {
    ipcMain.emit('electron-trpc', { sender: contents, senderFrame: frame }, message);
  };
  const request = (id: number, type: string, path: string, input?: unknown) => {
    send({ method: 'request', clientId: 'c1', operation: { id, type, path, input } });
  };
  const stop = (id: number) => {
    send({ method: 'stop', clientId: 'c1', id });
  };
  return { frame, replies, request, stop };
}

const appPage = `${APP_ORIGIN}/index.html`;
const log = vi.fn<(line: string) => void>();
let handler: Disposable;
const { session: workspace } = await testWorkspace();

beforeEach(() => {
  log.mockClear();
  handler = startIpcHandler({
    isAppUrl: (url) => isSameOrigin(APP_ORIGIN, url),
    isDev: false,
    appInfo: { version: '1.2.3', platform: 'linux' },
    log,
    workspace,
  });
});
afterEach(() => {
  handler[Symbol.dispose]();
});

/** Waits until the page has received `count` replies. */
const settled = (page: { replies: unknown[] }, count: number) =>
  vi.waitFor(() => {
    expect(page.replies).toHaveLength(count);
  });
const errorCodes = (replies: Reply['message'][]) => replies.map((reply) => reply.error?.data.code);

describe('IPC handler', () => {
  it("answers the app's own page", async () => {
    const page = fakeFrame(appPage);
    page.request(1, 'query', 'system.info');
    await settled(page, 1);
    expect(page.replies).toEqual([
      { id: 1, result: { type: 'data', data: { version: '1.2.3', platform: 'linux' } } },
    ]);
  });

  it.each([
    ['another origin', () => fakeFrame('https://example.com/')],
    ['a sub-frame of the app', () => fakeFrame(appPage, fakeFrame(appPage).frame)],
  ])('refuses %s with FORBIDDEN', async (_name, makeFrame) => {
    const page = makeFrame();
    page.request(1, 'query', 'system.info');
    page.request(2, 'mutation', 'example.increment', { amount: 1 });
    await settled(page, 2);
    expect(errorCodes(page.replies)).toEqual(['FORBIDDEN', 'FORBIDDEN']);
  });

  it('refuses bad input and logs only the path and the code, never the input', async () => {
    const page = fakeFrame(appPage);
    page.request(1, 'mutation', 'example.increment', { amount: 1, secret: 'jane@example.com' });
    await settled(page, 1);
    expect(errorCodes(page.replies)).toEqual(['BAD_REQUEST']);
    expect(log.mock.calls).toEqual([['IPC "example.increment" failed: BAD_REQUEST']]);
  });

  it('logs a path the router does not know as unknown, so renderer text never reaches the log', async () => {
    const page = fakeFrame(appPage);
    page.request(1, 'query', 'jane.doe.notes '.repeat(100));
    await settled(page, 1);
    expect(errorCodes(page.replies)).toEqual(['NOT_FOUND']);
    expect(log.mock.calls).toEqual([['IPC (unknown procedure) failed: NOT_FOUND']]);
  });

  it('streams a subscription until the page stops it', async () => {
    const page = fakeFrame(appPage);
    page.request(1, 'subscription', 'example.ticks', { intervalMs: 50, count: 1000 });
    await vi.waitFor(() => {
      expect(page.replies.length).toBeGreaterThanOrEqual(3);
    });
    // A stop is handled synchronously: nothing may arrive after it, even over three intervals.
    page.stop(1);
    const count = page.replies.length;
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(page.replies.length).toBe(count);
    expect(page.replies[0]).toEqual({ id: 1, result: { type: 'started' } });
    expect(page.replies[1]).toEqual({ id: 1, result: { type: 'data', data: { n: 1 } } });
  });
});
