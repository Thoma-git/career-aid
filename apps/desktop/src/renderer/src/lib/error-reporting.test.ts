import { describe, expect, it, vi } from 'vitest';

vi.mock('../trpc', () => ({ trpc: {} }));

import { errorReport } from './error-reporting';

describe('errorReport', () => {
  it('keeps the class and drops the message', () => {
    const report = errorReport('window', new TypeError('cannot read /home/jane/cv.yaml'));
    expect(report).toEqual({ source: 'window', name: 'TypeError' });
  });

  it("takes a tRPC error's code", () => {
    const error = Object.assign(new Error('x'), {
      name: 'TRPCClientError',
      data: { code: 'NOT_FOUND' },
    });
    expect(errorReport('route', error)).toEqual({
      source: 'route',
      name: 'TRPCClientError',
      code: 'NOT_FOUND',
    });
  });

  it('takes a plain code such as a DOMException-style one', () => {
    const error = Object.assign(new Error('x'), { code: 'ERR_ABORTED' });
    expect(errorReport('rejection', error)).toMatchObject({ code: 'ERR_ABORTED' });
  });

  it.each([
    ['a thrown string', 'secret text'],
    ['undefined', undefined],
    ['a plain object', { message: 'x' }],
  ])('reports %s as NonError', (_name, thrown) => {
    expect(errorReport('rejection', thrown)).toEqual({ source: 'rejection', name: 'NonError' });
  });

  it('replaces a name or code that is free text', () => {
    const error = Object.assign(new Error('x'), { code: 'not a word' });
    error.name = 'Jane Doe at Example AG';
    expect(errorReport('window', error)).toEqual({ source: 'window', name: 'Error' });
  });
});
