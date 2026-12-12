import { expect, it } from 'vitest';
import button from '../components/ui/button.tsx?raw';
import badge from '../components/ui/badge.tsx?raw';
import dialog from '../components/ui/dialog.tsx?raw';

// `pnpm design-check` (TINTS in docs/design/build-design-sheet.mjs) measures the destructive and
// outline tints at the opacities button.tsx sets today, and app.css (M1.0c) overrides the dark
// destructive tint and the dialog footer band by matching the generated classes literally.
// A shadcn update that changes them would slip past both, so they are pinned here. (The E2E tests in
// design-system.e2e.ts prove the overrides apply.)
it('button.tsx keeps the tint opacities the design check measures', () => {
  for (const cls of [
    'bg-destructive/10',
    'hover:bg-destructive/20',
    'dark:bg-destructive/20',
    'dark:hover:bg-destructive/30',
    'dark:bg-input/30',
    'dark:hover:bg-input/50',
  ]) {
    expect(button.split(/\s|"/), cls).toContain(cls);
  }
});

it('badge.tsx keeps the destructive classes app.css overrides', () => {
  for (const cls of ['dark:bg-destructive/20', '[a]:hover:bg-destructive/20']) {
    expect(badge.split(/\s|"/), cls).toContain(cls);
  }
});

it('dialog.tsx still gives the footer the band app.css drops', () => {
  expect(dialog).toMatch(/data-slot="dialog-footer"[\s\S]{0,120}bg-muted\/50/);
});
