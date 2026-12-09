// The class merger every component uses (decision 0022). The shadcn components import the bare `cn`
// package; Vite, Vitest and tsconfig.web.json alias that import to this file, so the generated
// files stay untouched and still get our theme names.
import { createCn } from 'cn/config';

/** Type styles from the generated theme (`text-body`); without them a merge mistakes them for colours. */
export const TEXT_STYLES = [
  'caption',
  'badge',
  'table',
  'body',
  'body-strong',
  'card-title',
  'section-title',
  'dialog-title',
  'page-title',
];

/** Elevations from the generated theme (`shadow-raised`). */
export const SHADOWS = ['raised', 'overlay'];

export const cn = createCn({
  extend: {
    classGroups: {
      'font-size': [{ text: TEXT_STYLES }],
      shadow: [{ shadow: SHADOWS }],
    },
  },
});
