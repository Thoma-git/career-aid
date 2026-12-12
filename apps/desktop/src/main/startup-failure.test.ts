import { describe, expect, it } from 'vitest';

import { startupFailure } from './startup-failure';

describe('startupFailure', () => {
  it('explains in the system language and quits', () => {
    expect(startupFailure(new TypeError('boom'), ['de-CH']).title).toBe(
      'career-aid konnte nicht starten',
    );
    expect(startupFailure(new TypeError('boom'), ['en-GB']).title).toBe(
      'career-aid couldn’t start',
    );
    expect(startupFailure(new TypeError('boom'), []).title).toBe('career-aid couldn’t start');
  });

  it('logs the error class and message', () => {
    expect(startupFailure(new TypeError('boom'), []).logLine).toBe(
      'startup failed: TypeError: boom',
    );
    expect(startupFailure('odd', []).logLine).toBe('startup failed: odd');
  });

  it('uses Swiss German spelling', () => {
    const { title, message } = startupFailure(new Error('x'), ['de']);
    expect(title + message).not.toContain('ß');
  });
});
