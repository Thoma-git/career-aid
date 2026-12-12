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

  it('logs the error class and code, never the message', () => {
    expect(startupFailure(new TypeError('/home/jane/notes'), []).logLine).toBe(
      'startup failed: TypeError',
    );
    const missing = Object.assign(new Error('/home/jane/notes'), { code: 'ENOENT' });
    expect(startupFailure(missing, []).logLine).toBe('startup failed: Error ENOENT');
    expect(startupFailure('odd', []).logLine).toBe('startup failed: unknown error');
  });

  it('uses Swiss German spelling', () => {
    const { title, message } = startupFailure(new Error('x'), ['de']);
    expect(title + message).not.toContain('ß');
  });
});
