import { resolve } from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

import { DEV_CSP } from './src/main/app-protocol';
import { rendererAlias } from './renderer-alias.ts';

/**
 * The dev server's CSP, as a meta tag in index.html so it applies however the page is loaded.
 * Dev only (`apply: 'serve'`): release pages get RELEASE_CSP as a header from the app:// protocol.
 */
function devCsp(): Plugin {
  return {
    name: 'career-aid:dev-csp',
    apply: 'serve',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: DEV_CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  main: {},
  preload: {
    // Sandboxed preloads can't be ES modules: build one self-contained CommonJS file.
    build: {
      externalizeDeps: false,
      rolldownOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } },
    },
  },
  renderer: {
    resolve: { alias: rendererAlias },
    plugins: [
      // File-based routes (decision 0023); the router plugin must come before React's.
      tanstackRouter({
        target: 'react',
        autoCodeSplitting: true,
        routesDirectory: resolve(import.meta.dirname, 'src/renderer/src/routes'),
        generatedRouteTree: resolve(import.meta.dirname, 'src/renderer/src/routeTree.gen.ts'),
      }),
      react(),
      tailwindcss(),
      devCsp(),
    ],
    build: { minify: true },
  },
});
