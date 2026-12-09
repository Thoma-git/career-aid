# Spike S2 — Typst CLI (M0.13)

Throwaway. One dependency-free Node script, outside the app's build, lint, knip and coverage. It
copies the D.8 template sketches (`docs/design/templates/`) into `out/work/` and runs the Typst CLI
there the way decision 0006 describes: `--ignore-system-fonts`, the bundled fonts through
`--font-path`, a fixed `SOURCE_DATE_EPOCH`, and the render model passed as a file through `--input`.

```sh
node run.mjs                     # all four tests: export,preview,watch,vision
node run.mjs export,preview      # a subset
S2_RUNS=5 node run.mjs export    # fewer runs (default 20)
S2_PPI=96,150 node run.mjs vision
```

| Test | What it measures |
| --- | --- |
| `export` | The two 2-page CVs (classic EN, sidebar DE), each compiled `S2_RUNS` times cold (a new process each) to PDF, per-page SVG and per-page PNG at 144 ppi; timings and whether every run's output is byte-identical |
| `preview` | After an edit to the model: one cold compile of page 1 and of all pages, PNG and SVG; what the user waits for is the 300 ms debounce plus that compile |
| `watch` | The fallback in decision 0006: a running `typst watch`, time from writing the model to a new page-1 PNG |
| `vision` | PDF page images made by Typst (a one-line document with `image(…, page: n)`) at 72, 110 and 150 ppi, read by a local Ollama model (`S2_VISION_MODEL`, default `gemma4:e2b`) and scored field by field against the render model |

Needs `typst` 0.15.1 on `PATH` (or `TYPST=…`) and, for `vision`, Ollama with the model pulled.
Results go to `results/` (ignored) and are recorded in
[`docs/milestones.md`](../../docs/milestones.md) (S2).
