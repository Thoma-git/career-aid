import { describe, expect, it } from 'vitest';

import { errorTag } from './error-tag';
import { FileError } from './platform/platform';

describe('errorTag', () => {
  it('gives the class and the code, never the message', () => {
    expect(errorTag(Object.assign(new Error('/home/jane/cv.yaml'), { code: 'ENOENT' }))).toBe(
      'Error ENOENT',
    );
    expect(errorTag(new FileError('io', 'profile/profile.yaml'))).toBe('FileError io');
    expect(errorTag(new TypeError('secret'))).toBe('TypeError');
  });

  it('calls anything but an Error unknown', () => {
    expect(errorTag('boom')).toBe('unknown error');
  });
});
