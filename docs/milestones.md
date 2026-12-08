# career-aid — Milestone evidence

Evidence for [`roadmap.md`](roadmap.md): the development baseline, spike results with their numbers, and one demo note per milestone gate. The roadmap says what is done; this file says what was measured. This file is public: no real personal data, and no third-party posting text (only counts and rates).

---

## Development baseline

The dev machine as set up in P.4 (2026-12-08, PR #5): Ubuntu 26.04.1, x86_64, GNOME on Wayland, AMD iGPU, 30 GB RAM.

| Tool | Version | Installed how |
| --- | --- | --- |
| Node | 24.17.0 (corepack 0.35.0) | Already present |
| pnpm | 12.28.0 | `corepack install -g pnpm@12.28.0`; the repo pins its own version through `packageManager` from M0.2 |
| Typst CLI | 0.15.1 (9dfd3a08) | Official release `typst-x86_64-unknown-linux-musl.tar.xz` into `~/.local/bin` |
| gitleaks | 8.30.1 | Official release, checked against the official `checksums.txt`, into `~/.local/bin` |
| smem | 1.5-5 | apt |
| GNOME Boxes | 49.1 | apt; `/dev/kvm` available |
| Ollama | 0.21.1, smoke model `gemma4:e2b` | Already present |
| Docker | 29.9.2 | Already present (local SearXNG in M4/M6) |
| gh | 2.46.0 | Already present |
| typescript-language-server | 6.1.0 | npm global (P.1) |

Typst publishes no checksum file. SHA-256 of the archive downloaded in P.4, for CI to pin (decision 0006):

```
a6d077d0a95eed5a2eba715b2dae06be954f624ccbf85758a03f389ded33118c  typst-x86_64-unknown-linux-musl.tar.xz
```

---

## M0 spikes

Each spike records: date, PR, setup, numbers, verdict (pass / fail / pass with caveats), and what it changes in later steps. A failed spike is raised with the owner before M1.

### S1 — Linux smoke and footprint (M0.12)

Pending.

### S2 — Typst CLI (M0.13)

Pending.

### S3 — Keychain (M0.14)

Pending.

### S4 — OS integration (M0.15)

Pending.

### S5 — AI streaming and capture (M0.16)

Pending.

### S6 — Data scale and CI (M0.17)

Pending.

### S7 — Local model quality (M0.18)

Pending.

---

## Demo notes

One note per milestone gate: release candidate demoed, what was built, what was measured, the demo checklist result, known gaps.

### M0 — v0.1.0

Pending.
