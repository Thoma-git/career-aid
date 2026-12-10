# 0025 — Linux releases: static AppImage, the sandbox always on, tag-driven publishing

Status: accepted · 2026-12-09, rpm added 2026-12-10 (M0.15) · Roadmap: M0.11, M0.15 · Spec: §3 (security baseline), §16 (CI and release); decisions 0004, 0006, 0012, 0018

## Context

Spec §16 asks for an AppImage with the static runtime, a deb with an AppArmor profile, and a GitHub Release with `SHA256SUMS` for every version tag. Decision 0006 bundles the Typst CLI, downloaded in CI and checksum-verified. Building them with electron-builder 26 showed three things the spec doesn't settle:

- The legacy AppImage toolset writes `--no-sandbox` into the launcher. The static runtime (`toolsets.appimage: "1.0.3"`) doesn't, but its generated `AppRun` adds `--no-sandbox` by itself when `unshare -Ur` fails, i.e. where the system blocks unprivileged user namespaces (Ubuntu 24.04+ without a profile). electron-builder offers no option to change that script.
- A pre-release is invisible to GitHub's "latest release", which the opt-in update notice reads (decision 0004).
- Spec §16 lists rpm too; the M0.11 step names only AppImage and deb.

The owner settled these on 2026-12-09.

## Decision

1. **The sandbox is never off.** The main process checks first for `--no-sandbox`, the other switches that turn the sandbox or part of it off, and `ELECTRON_DISABLE_SANDBOX` (`src/main/sandbox-guard.ts`, covered by `security-baseline.test.ts`). If any is set, it opens no window, shows an error in the system language saying how to fix it, and quits. This holds for every build, development and E2E included:
   - The deb installs electron-builder's AppArmor profile (`userns`) for `/opt/career-aid/career-aid`.
   - The README gives a profile for the AppImage file in `~/Applications`. It attaches to the AppImage itself, so the launcher's `unshare -Ur` probe runs under it too.
   - E2E launches with Playwright's `chromiumSandbox: true`. CI lifts the user-namespace restriction on its throwaway runner (`sysctl kernel.apparmor_restrict_unprivileged_userns=0`); a developer adds the one-time profile in `CONTRIBUTING.md`.
   - The AppImage uses the static runtime (no FUSE 2 needed) with no launcher arguments.
2. **Typst** comes from `scripts/fetch-typst`: the official release archive at a pinned version, checked against a pinned SHA-256 (GitHub's asset digest) before extracting, into `apps/desktop/resources/typst/` (gitignored). `dist` runs it and fails on a platform without a pinned sum; `package` runs it with `--optional` and builds without Typst there. The E2E build leaves Typst out until a test renders with it. It does nothing when the stamp shows the pinned release and the files are there. Its `LICENSE` and `NOTICE` ship beside the binary.
3. **Publishing.** `.github/workflows/release.yml` runs on a `v*` tag. It checks the tag against `apps/desktop/package.json`, builds with `pnpm --filter @career-aid/desktop dist`, fails unless the release fuses are set and Typst is in the build, writes `SHA256SUMS`, and a separate job with `contents: write` (and no project code) publishes the files. `vX.Y.Z-rc.N` becomes a pre-release, `vX.Y.Z` a normal release. Tags are pushed only through the `release` skill, after the owner's yes.
4. **Scope until M9.** Linux x64 only (decision 0012): AppImage, deb and, since S4 (M0.15), rpm. The release runner installs `rpm` for electron-builder's rpm target, and the maintainer is set for every Linux package, since rpm needs one too. arm64, macOS and Windows join in M9 with their Typst sums.

## Consequences

- On a system that blocks user namespaces, the AppImage doesn't start until the profile is added; it says so instead of running unprotected. Spike S4 confirmed this on the owner's Ubuntu 26.04 (restriction on): without a profile the launcher adds `--no-sandbox` and the app refuses with its dialog; with the README profile it starts sandboxed; the deb installs and removes its own profile. On Fedora 45 nothing is restricted and the AppImage and rpm start sandboxed without a profile.
- An agent shell inside a snap in complain mode (VS Code) is not restricted, so a local run there proves nothing about the restriction.
- An rpm `-rc.N` version is written `X.Y.Z~rc.N`, so it sorts before `X.Y.Z`. rpm packages are unsigned like the rest; dnf says so when installing.
- Anyone passing `--no-sandbox` on purpose gets the same refusal. There is no override.
- Bumping Typst means changing its version and every sum in `scripts/fetch-typst/pin.ts` together, by hand; Dependabot doesn't see it.
