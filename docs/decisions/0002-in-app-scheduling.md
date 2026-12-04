# 0002 — Schedules run in the app; no headless CLI

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md) · Amended by: [0011](0011-local-models-search-path-quotas.md)

## Context

The spec planned OS-scheduled tasks (launchd, Task Scheduler, systemd or cron) that start a headless CLI (`career-aid --headless run-schedule`), so searches could run while the app is closed. With all logic in TypeScript, a real headless run would need a second runtime or duplicated logic, plus task registration on three OSes.

## Decision

- No headless CLI and no OS-scheduled tasks in v1.
- The scheduler runs in the Electron main process while the app is open or in the tray:
  - croner computes due and missed runs;
  - a wall-clock check every 30 seconds fires due jobs;
  - `powerMonitor`'s `resume` event triggers a missed-run check after sleep.
- Runs missed while the app wasn't running are offered at the next start: "3 scheduled searches were missed. Run one now?"
- Opt-in setting, off by default: **Start career-aid when I log in (minimised to tray)**.
  - Windows and macOS use the login item. On unsigned macOS builds the login item may fail silently, so the README explains how to add it by hand (decision 0011).
  - Linux writes an XDG autostart `.desktop` file.
- Closing the window keeps the app in the tray while at least one schedule is active and a tray host exists, with a one-time note. Without a tray host (for example GNOME without the AppIndicator extension), the window minimises instead.
- A single-instance lock makes a second launch focus the running window.
- Schedules run only for the profile that is open. Runs missed for other profiles are offered when that profile is next opened. The spec was silent here; this is the simplest option.

## Consequences

- Searches don't run while the user is logged out or has quit the app. The catch-up offer covers that.
- Open question 10 (a Claude Code plugin calling the CLI) is moot for v1. Revisit after v1.
- Fewer moving parts: no OS task registration to build and test on three platforms.
