// app.css repeats layout.sidebar-collapse-below in its `collapsed` variant, because media queries
// can't read CSS variables (decision 0023). This keeps the two in step.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8');

it('collapses the sidebar at layout.sidebar-collapse-below from tokens.json', () => {
  const tokens = JSON.parse(read('../../docs/design/tokens.json')) as {
    layout: { 'sidebar-collapse-below': { $value: { value: number; unit: string } } };
  };
  const { value, unit } = tokens.layout['sidebar-collapse-below'].$value;
  expect(read('src/renderer/src/styles/app.css')).toContain(
    `@custom-variant collapsed (@media (width < ${String(value)}${unit}));`,
  );
});
