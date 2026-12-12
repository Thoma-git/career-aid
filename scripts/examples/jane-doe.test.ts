import { readFileSync } from 'node:fs';

import { Manifest } from '@career-aid/core';
import { describe, expect, it } from 'vitest';

// The fictional example folder must stay valid as the schemas grow (roadmap: milestone gate 4).
const root = new URL('../../examples/jane-doe/', import.meta.url);
const readJson = (file: string): unknown => JSON.parse(readFileSync(new URL(file, root), 'utf8'));

describe('examples/jane-doe', () => {
  it('has a valid manifest', () => {
    const result = Manifest.safeParse(readJson('career-aid.json'));
    expect(result.error?.issues ?? []).toEqual([]);
  });
});
