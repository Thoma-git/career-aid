import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LAYOUT_DIRS, Manifest } from '@career-aid/core';
import { describe, expect, it } from 'vitest';

// The fictional example folder must stay valid as the schemas grow (roadmap: milestone gate 4).
const root = new URL('../../examples/jane-doe/', import.meta.url);
const readJson = (file: string): unknown => JSON.parse(readFileSync(new URL(file, root), 'utf8'));

describe('examples/jane-doe', () => {
  it('has a valid manifest', () => {
    const result = Manifest.safeParse(readJson('career-aid.json'));
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it('has exactly the folders a new data folder gets', () => {
    const base = fileURLToPath(root);
    const dirs = readdirSync(base, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => relative(base, join(entry.parentPath, entry.name)).replaceAll(sep, '/'));
    // Only leaves: a parent such as `cv` comes with its children.
    const leaves = dirs.filter((dir) => !dirs.some((other) => other.startsWith(`${dir}/`)));
    expect(leaves.sort()).toEqual([...LAYOUT_DIRS].sort());
  });
});
