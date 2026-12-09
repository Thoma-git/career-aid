import { resolve } from 'node:path';

const src = resolve(import.meta.dirname, 'src/renderer/src');

/**
 * Renderer import aliases, shared by electron-vite and Vitest; tsconfig.web.json mirrors them.
 * `cn` (exactly; `cn/config` is the real package) is our configured merger (decision 0022).
 */
export const rendererAlias = [
  { find: /^cn$/, replacement: resolve(src, 'lib/cn.ts') },
  { find: '@', replacement: src },
];
