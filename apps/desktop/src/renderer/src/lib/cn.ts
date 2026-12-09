// The class merger every component uses (decision 0022). The shadcn components import the bare `cn`
// package; Vite, Vitest and tsconfig.web.json alias that import to this file, so the generated
// files stay untouched and still get our theme names.
import { createCn } from 'cn/config';

import themeNames from '../styles/theme-names.json';

// Without these, a merge mistakes `text-body` for a colour and keeps `shadow-sm` next to `shadow-raised`.
export const cn = createCn({
  extend: {
    classGroups: {
      'font-size': [{ text: themeNames.textStyles }],
      shadow: [{ shadow: themeNames.shadows }],
    },
  },
});
