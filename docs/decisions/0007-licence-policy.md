# 0007 — Licence policy for dependencies

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md)

## Context

career-aid is MIT-licensed and must stay freely redistributable.

## Decision

- Dependencies that ship with the app MUST use one of these licences: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, 0BSD, ISC or MPL-2.0.
- Not allowed: GPL, LGPL, AGPL, SSPL, BUSL and source-available licences.
- Accepted exceptions:
  - **AFL-2.1** for libdbus, which is statically linked in `@napi-rs/keyring`'s Linux binaries. libdbus is dual-licensed "AFL-2.1 OR GPL-2.0-or-later"; we use it under AFL-2.1.
  - **OFL-1.1** for bundled fonts.
  - The Electron runtime's own components, such as its LGPL media library, are accepted as part of the platform.
- External services called over HTTP don't affect the app's licence. An example is a user's own SearXNG instance, which is AGPL. Their code is never copied into this repository.
- Known exclusions:
  - SingleFile, MuPDF and TruffleHog (AGPL).
  - elkjs (EPL/GPL).
  - git2/libgit2 (GPL with a linking exception).
- CI checks `pnpm licenses list` against this allowlist. All bundled third-party licences are listed in `THIRD_PARTY_NOTICES.md`.

## Consequences

- Some convenient libraries are off-limits. The research report names a permissive alternative for each.
- Development-only tools that never ship are judged separately, but should also be permissive where possible.
