# Spike S6 — Data scale (M0.17)

Throwaway. Its own pnpm root (not a workspace package), outside the app's build, lint, knip and
coverage. It uses the app's Electron 45 binary from `apps/desktop`. Results are recorded in
[`docs/milestones.md`](../../docs/milestones.md) (S6). Raw output goes to `results/` (ignored).

The generated folders are synthetic and fictional (Jane Doe, fictional employers, `example.com`),
but large, so they live outside the repository in `~/.cache/career-aid-spikes/s6/`.

```sh
pnpm install

# A Jane Doe folder scaled to N jobs (default 500), shaped like spec §4/§5; deterministic
node generate.mjs [outDir] [jobs]

# The open path (walk → read → parse → validate → references → MiniSearch), timed per phase
node open.mjs [folder] [runs]
S6_YAML=js-yaml node open.mjs [folder] [runs]        # js-yaml instead of yaml (eemeli)
taskset -c 3 node open.mjs [folder] [runs]           # one core, as a slower-laptop stand-in

# The same inside Electron's main process (no window); one run per fresh process is what users feel
../../apps/desktop/node_modules/.bin/electron electron-main.mjs [folder] [runs]
```

`schemas.mjs` holds throwaway Zod schemas close to spec §5 (strict objects, enums, ULID and date
checks), so validation costs what the real ones (M1.2) will. They are not the contract.
