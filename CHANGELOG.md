# Changelog

All notable changes to career-aid are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the app uses [Semantic Versioning](https://semver.org/). The data folder's `schemaVersion` is versioned separately; a release that changes it says so here.

## [Unreleased]

### Added

- Repository basics: agent rules, README, contributing guide, security policy, code of conduct, third-party notices and milestone log.
- pnpm monorepo with `packages/core`, `packages/ai` and `packages/render`: TypeScript 6 project references, ESLint 10, Prettier, knip, Vitest 5 with coverage and fast-check.
- Privacy guard: blocks data-folder manifests, documents and images outside allowed folders, non-reserved emails and phone numbers, and keys; runs as a git pre-commit hook and a Claude Code hook. Commit messages are checked with commitlint.
- Electron shell (`apps/desktop`): sandboxed renderer on an `app://` protocol with a strict Content Security Policy, all permissions and new windows denied, single instance, and locked-down fuses in packaged builds.
- Typed IPC between the window and the main process (electron-trpc): only the app's own page may call it, and every input is checked.
- CI on GitHub Actions: checks on Linux, macOS and Windows; privacy guard, gitleaks, licence check, OSV-Scanner and design check; Dependabot updates.
- End-to-end tests with Playwright and axe on the packaged app (`pnpm e2e`), also in CI.
- Design system in code: Tailwind theme generated from the design tokens, shadcn/ui components on Base UI, bundled Inter font, Lucide icons, and a light, dark or system theme that follows the OS by default.
- Linux release pipeline: pushing a version tag builds an AppImage and a deb (with an AppArmor profile) and publishes them with `SHA256SUMS` as a GitHub Release. The bundled Typst CLI is downloaded from its official release and checked against a pinned checksum. The app refuses to run without the Chromium sandbox.
- When the app can't finish starting, it explains in English or German and quits, instead of running on without a window.
