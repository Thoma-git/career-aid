# Spike S1 — Linux smoke test and footprint (M0.12)

Throwaway. Its own pnpm root (not a workspace package), outside the app's build, lint, knip and
coverage. It reuses the app's Electron binary and copies its renderer settings and release CSP
(`apps/desktop/src/main/`), so the libraries are tried under the same rules.

```sh
pnpm install && pnpm build   # needs typst on PATH for the sample PDF
pnpm start                   # the window: Machine, Dialogs, List, Editor, PDF, Chart
S1_TOUR=1 pnpm start         # visits every tab and saves screenshots to results/screenshots/
./measure.sh <label> <minutes> <command> [args…]   # idle memory with smem → results/
```

Results are recorded in [`docs/milestones.md`](../../docs/milestones.md) (S1).
