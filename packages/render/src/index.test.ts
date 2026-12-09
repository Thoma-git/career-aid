import { describe, expect, it } from 'vitest';

import { PACKAGE_NAME } from './index';

describe('@career-aid/render', () => {
  it('is wired into the workspace', () => {
    expect(PACKAGE_NAME).toBe('@career-aid/render');
  });
});
