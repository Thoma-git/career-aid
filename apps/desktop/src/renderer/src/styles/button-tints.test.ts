import { expect, it } from 'vitest';

const sources = import.meta.glob<string>('../components/ui/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const source = (name: string) => sources[`../components/ui/${name}.tsx`] ?? '';
const classesOf = (name: string) => new Set(source(name).split(/\s|"/));

// `pnpm design-check` (TINTS in docs/design/build-design-sheet.mjs) measures the destructive and
// outline tints at the opacities button.tsx sets today, and app.css (M1.0c) overrides the dark
// destructive tint and the dialog footer band by matching the generated classes literally.
// A shadcn update that changes them would slip past both, so they are pinned here. (The E2E tests in
// design-system.e2e.ts prove the overrides apply.)
it.each([
  [
    'button',
    [
      'bg-destructive/10',
      'hover:bg-destructive/20',
      'dark:bg-destructive/20',
      'dark:hover:bg-destructive/30',
      'dark:bg-input/30',
      'dark:hover:bg-input/50',
    ],
  ],
  ['badge', ['dark:bg-destructive/20', '[a]:hover:bg-destructive/20']],
])('%s.tsx keeps the tint classes the design check and app.css rely on', (name, expected) => {
  const classes = classesOf(name);
  for (const cls of expected) expect(classes.has(cls), cls).toBe(true);
});

it('dialog.tsx still gives the footer the band app.css drops', () => {
  expect(source('dialog')).toMatch(/data-slot="dialog-footer"[\s\S]{0,120}bg-muted\/50/);
});
