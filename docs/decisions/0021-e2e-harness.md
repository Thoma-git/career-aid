# 0021 — E2E harness: the fused build, isolated runs, headless locally

Status: accepted · 2026-12-09 · Roadmap: M0.7 · Spec: §16 (tests); decisions 0008, 0018, 0020

## Context

Spec §16 and decision 0008 choose Playwright for Electron with axe, on Linux under Xvfb. They don't say which build the tests drive, how a test run stays away from the owner's real profile, or how an agent without Xvfb runs them. The owner settled these on 2026-12-09.

## Decision

1. **What runs.** `pnpm e2e` builds the E2E-fused package (`package:e2e`, decision 0018) and runs Playwright on `release/e2e/linux-unpacked/career-aid`. The release build can't be driven: its inspect fuse is off. Tests are `apps/desktop/e2e/*.e2e.ts` with their own `playwright.config.ts`, outside Vitest, one app at a time. `pnpm --filter @career-aid/desktop e2e:run` reruns them without packaging again.
2. **Isolation.** The fixture in `e2e/fixtures.ts` launches every test's app with a temporary `HOME`, and `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME` and `XDG_CACHE_HOME` inside it, and deletes them afterwards. `pnpm e2e` runs Playwright inside `dbus-run-session`, so the app gets a private D-Bus session and never reaches the desktop's keyring. The app's data and its single-instance lock never meet a real profile or a running career-aid, and the app code needs no test-only switch.
3. **Display.** Locally, tests run with Chromium's `--ozone-platform=headless`: no window, nothing to install. `E2E_HEADED=1` shows the window. CI runs `xvfb-run -a pnpm e2e` with `E2E_HEADED=1`, so the X11 path users get is the one tested.
4. **Checks every E2E test gets.** The fixture collects console errors and uncaught exceptions from the whole browser context, from launch on, and fails the test if there are any. A test that expects one sets `test.use({ allowPageErrors: true })`. `accessibilityViolations(page)` runs axe with the WCAG 2.2 AA tags in legacy mode: Electron can't open the helper page that axe's default mode needs, and the CSP allows no frames, which is all that mode adds.
5. **Failures.** A failed test keeps a Playwright trace (screenshots and DOM snapshots). CI uploads `apps/desktop/test-results/` for 7 days.
6. **Secret store.** CI provides a D-Bus session now. The in-memory GNOME Keyring arrives with the keychain service in M2.6, where a test uses it.

## Consequences

- Each run packages the app first (about 20 s locally), so E2E tests check what ships, fuses and asar included.
- E2E tests run on Linux only. macOS and Windows get unit tests in CI (decision 0020) and their builds in M9.
- An agent can run the whole suite on a machine with no display server.
