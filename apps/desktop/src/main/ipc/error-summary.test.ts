import { TRPCError } from '@trpc/server';
import { describe, expect, it } from 'vitest';

import { errorSummary } from './error-summary';

describe('errorSummary', () => {
  it('gives the code alone for errors the caller caused', () => {
    expect(errorSummary(new TRPCError({ code: 'BAD_REQUEST', cause: new Error('x') }))).toBe(
      'BAD_REQUEST',
    );
  });

  it('adds the class and errno code of an internal error, never its message', () => {
    const cause = Object.assign(new Error('/home/jane/notes.md'), { code: 'ENOENT' });
    expect(errorSummary(new TRPCError({ code: 'INTERNAL_SERVER_ERROR', cause }))).toBe(
      'INTERNAL_SERVER_ERROR (Error ENOENT)',
    );
    expect(
      errorSummary(new TRPCError({ code: 'INTERNAL_SERVER_ERROR', cause: new TypeError('a') })),
    ).toBe('INTERNAL_SERVER_ERROR (TypeError)');
  });
});
