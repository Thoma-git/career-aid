import { expect, it } from 'vitest';

const sources = import.meta.glob<string>('../components/ui/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});

// app.css (M1.0b) draws the dark ghost hover at full strength by matching the generated class
// `dark:hover:bg-muted/50` literally. A shadcn update that halves the fill with another class would
// slip past that rule, so every halved muted hover in the generated components must be that class.
// (The E2E test in design-system.e2e.ts proves the rule itself applies.)
it('every halved dark muted hover in components/ui is the class app.css overrides', () => {
  const found = Object.values(sources).flatMap(
    (source) => source.match(/dark:hover:bg-muted\/\d+/g) ?? [],
  );

  expect(found.length).toBeGreaterThan(0);
  expect(new Set(found)).toEqual(new Set(['dark:hover:bg-muted/50']));
});
