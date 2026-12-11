# Spike S7 — Local model quality (M0.18)

Throwaway. Its own pnpm root (not a workspace package), outside the app's build, lint, knip and
coverage. Throwaway prompts for four skills, run against local Ollama models and scored against
fictional truth data. Results are recorded in [`docs/milestones.md`](../../docs/milestones.md) (S7).
Raw output, including the generated letters, goes to `results/` (ignored).

All inputs are fictional (`data.mjs`): Jane Doe's profile and criteria, the two D.8 CV PDFs in
`docs/design/templates/out/`, and four invented postings (DE and EN; one is pasted page text with
menus, cookie banner and share buttons).

```sh
pnpm install
node run.mjs --models gemma4:e4b,qwen3.5:9b --tasks profile,job,evaluate,letter --runs 3
node run.mjs --models gemma4:26b --tasks letter --runs 1 --only p1-fernhill   # a subset
S7_NUM_CTX=8192 node run.mjs --models gemma4:26b                             # a smaller context
S7_FILTERS=object node run.mjs --models gemma4:e4b --tasks evaluate          # hard filters as required keys
node summarize.mjs                                                           # one summary per model
```

Every call goes to Ollama's native `/api/chat` with `think: false`, `num_ctx` 16384 by default (one
context per model, see S5), a JSON-schema `format` for the structured skills, and the timings Ollama reports.

| Task | Input | Scored |
| --- | --- | --- |
| `profile` (`profile-extract`) | PDF text (unpdf) of the classic EN and sidebar DE CVs, temperature 0 | Field-level accuracy against the render models (63 fields per CV), extra entries, valid JSON on the first try |
| `job` (`job-extract`) | The four postings, temperature 0 | Stated fields (title, company, workload, dates, salary, apply email …), key words in requirements, nice-to-haves and documents; nulls where the posting says nothing |
| `evaluate` (`job-evaluate`) | Profile, criteria, the app-computed commute time, a posting; temperature 0 | Hard filters (workload, commute, language, seniority) against the truth; fit score computed as in spec §8; good fits ranked above poor ones; evidence that points to a real profile id or a verbatim posting quote; requirements marked covered that the profile can't cover |
| `letter` (`letter-write`) | Profile, a note, posting P1 (DE) or P2 (EN); temperature 0.7 | Length, language, Swiss spelling, formal "Sie", clichés, numbers and organisations not in the sources, technologies not in the profile. Then read by hand for invented or misattributed facts |

The vision check reuses S2: `S2_VISION_MODEL=<model> S2_PPI=110 S2_RUNS=1 node ../s2/run.mjs vision`.
