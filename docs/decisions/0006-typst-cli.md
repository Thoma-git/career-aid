# 0006 — Render with the bundled Typst CLI

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md) · Amended by: [0011](0011-local-models-search-path-quotas.md)

## Context

The spec embedded Typst through the `typst` Rust crate. With Electron (0001) there is no Rust.

- The in-process Node option, `@myriaddreamin/typst-ts-node-compiler`, is stable only on Typst 0.14 and is about 50 MB per platform.
- Typst 0.15 fixed known sources of non-deterministic output.

## Decision

- **Bundling.** Ship the official Typst CLI, at a pinned version (0.15.1 at the time of writing), as an electron-builder `extraResource`. CI downloads it per platform and verifies its checksum. It is never committed.
- **Running it.** The main process runs it with `execFile`, using:
  - `--ignore-system-fonts`;
  - the bundled fonts via `--font-path`;
  - `SOURCE_DATE_EPOCH` set from the variant's `updatedAt`;
  - PDF, SVG or PNG output.
- **Reproducibility.** The render model is passed as a `model.json` file, so anyone can reproduce a render with the same CLI.
- **Templates.** Classic, sidebar, compact and the letter are written from scratch. Typst Universe packages under MIT or Unlicense serve as references only.
- **Dossier.** It is built in Typst too: a cover page, an outline, and each document placed with `image(..., page: n)`. It is exported without PDF/A, because PDF/A doesn't allow embedded PDF pages.
- **Previews.** They use Typst's SVG or PNG output. Imported PDFs are shown with pdf.js.
- **PDF page images.** CV import on a local model that reads images sends page images (decision 0011). The Typst CLI makes them: a one-line document places the page with `image(..., page: n)` and exports it as PNG. No other rasteriser is added.

## Consequences

- Each compile starts from scratch. Spike S2 measures export time (under 1 s is required) and preview latency against the 300 ms debounce. It also checks that PDF page images are sharp enough for a model to read.
- If the preview is too slow, the fallbacks are a long-running `typst watch`, or the in-process compiler for the preview only.
- Visual regression tests compare Typst PNG output with pixelmatch.
