import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SHOW_FALLBACK_MS, showWhenReady } from './show-window';

function fakeWindow() {
  const window = Object.assign(new EventEmitter(), {
    visible: false,
    destroyed: false,
    show: vi.fn(() => {
      window.visible = true;
    }),
    isVisible: () => window.visible,
    isDestroyed: () => window.destroyed,
  });
  return window;
}

describe('showWhenReady', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the window at ready-to-show and logs nothing', () => {
    const window = fakeWindow();
    const log = vi.fn();
    showWhenReady(window, log);

    window.emit('ready-to-show');
    vi.advanceTimersByTime(SHOW_FALLBACK_MS * 2);

    expect(window.show).toHaveBeenCalledOnce();
    expect(log).not.toHaveBeenCalled();
  });

  it('shows the window after the fallback delay when no first frame arrives, and logs it', () => {
    const window = fakeWindow();
    const log = vi.fn();
    showWhenReady(window, log);

    vi.advanceTimersByTime(SHOW_FALLBACK_MS - 1);
    expect(window.show).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(window.show).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledExactlyOnceWith('window shown after 3000 ms without ready-to-show');
  });

  it('does not show the window twice when ready-to-show comes after the fallback', () => {
    const window = fakeWindow();
    showWhenReady(window, vi.fn());

    vi.advanceTimersByTime(SHOW_FALLBACK_MS);
    window.emit('ready-to-show');

    expect(window.show).toHaveBeenCalledOnce();
  });

  it('leaves a window alone that is already visible when the fallback fires', () => {
    const window = fakeWindow();
    const log = vi.fn();
    showWhenReady(window, log);

    window.visible = true;
    vi.advanceTimersByTime(SHOW_FALLBACK_MS);

    expect(window.show).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('leaves a destroyed window alone', () => {
    const window = fakeWindow();
    const log = vi.fn();
    showWhenReady(window, log);

    window.destroyed = true;
    vi.advanceTimersByTime(SHOW_FALLBACK_MS);
    window.emit('ready-to-show');

    expect(window.show).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
