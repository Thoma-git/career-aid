# 0012 — Roadmap and delivery process

Status: accepted · 2026-12-08 · Roadmap: [roadmap.md](../roadmap.md) · Amends: spec §1, §5, §7, §14, §16, §17, §18

## Context

The spec defines milestones M0–M8 with acceptance criteria. It doesn't say how the work is sequenced inside a milestone, how a step is checked, how the owner reviews, or when the design is done. It also assumes cloud models in a few places (spike S5, the M2 import criterion, the built-in-search cost in M6). The owner settled these in two grill rounds on 2026-12-08, then accepted every recommendation of a review of the roadmap before merging it.

## Decision

1. **One roadmap.** `docs/roadmap.md` tracks progress: phases → milestones → numbered steps (`M1.3`) with checkboxes, sizes (S/M/L), spec references and a target month per phase. `docs/milestones.md` keeps the evidence (spike results, demo notes). Nothing is mirrored to GitHub Issues.
2. **New phases around the spec's milestones.**
   - **P (Preparation)** and **D (Design)** come before M0. D produces a design sheet (direction B, "calm workspace", light and dark), the information architecture, wireframes, a component inventory, CV and letter template sketches and an app icon in `docs/design/`. The owner approves it before UI code.
   - **R1 (Real-use checkpoint)** follows M5: two weeks of the owner's real job search in the app; findings are triaged, and blockers are fixed before M6 and shipped as v0.6.x patch releases.
   - **M9 (Hardening and v1.0)** takes the release work out of M8: audits, performance, security review, macOS and Windows builds, docs, a cloud smoke pass, a second real-use round and the v1.0.0 release. M8 keeps its features.
3. **Vertical slices, core first.** Neither frontend nor backend comes first as a phase. Each step goes schema and logic (test-first) → service → main process → IPC → UI, and the app shell and design system exist from M0.
4. **Per-step workflow.** A fresh session per step, a branch per step, the Definition of Done in the roadmap (tests first, clean checks, `/code-review` and `/simplify`, a launched-app check for UI), a PR, and the owner's approval before merging to main. Each check applies once its tool exists; spikes follow a lighter list.
5. **Milestone gates.** §17 criteria in CI, E2E flows, `/security-review` at every gate, and Jane Doe extended with the milestone's data. Then a `v0.N.0-rc.1` pre-release, on which the owner runs a simple numbered click-through demo, a demo note, `v0.N.0` on the same commit (M0 → v0.1.0 … M8 → v0.9.0, M9 → v1.0.0) and a retro. The `release` skill asks the owner before pushing any tag.
6. **Early Linux releases.** The tag-triggered pipeline for AppImage and deb is built at the M0 gate, so every gate has an installable build. macOS and Windows join in M9.
7. **Local models only during development.** Spikes, evals and manual AI checks use Ollama. Any call to a cloud or paid AI API needs the owner's explicit yes first; such steps are marked 🔑. Without a yes, a milestone closes on its local criteria and the cloud check stays listed as pending. M9 asks once for a batched cloud smoke pass, so no cloud path reaches v1.0 without the owner having been asked. Unit and E2E tests always use the `MockProvider`.
8. **Tooling.** Project-scope plugins: Matt Pocock's skills, security-guidance, pr-review-toolkit (gates only), context7, typescript-lsp, frontend-design, Playwright MCP. *(Amended in P.1, 2026-12-08: Matt Pocock's skills at project scope only, the owner's local copies stay; `webapp-testing` dropped. See the roadmap Process log.)* Two own project skills: `career-aid-step` and `release`. No other community skills.
9. **Open questions in §18** keep their defaults as decisions (Q2, Q6, Q7, Q8, Q9, Q12, Q14, Q15, Q17). Q13 (Gemini terms) becomes roadmap step M9.7.
10. **Real data from R1 on.** The owner's real data folder lives outside the repository.
    - From v0.6.0, a step that changes a data schema so that existing files would fail validation bumps `schemaVersion` and adds a migration with a test. A copy of the v0.6.0 Jane Doe folder is the first migration fixture.
    - Agents reproduce bugs with Jane Doe data and never open a real data folder without asking.
    - Findings written to the public roadmap describe screens and behaviour only.

## Consequences

- Spec §17 gains the D, R1 and M9 phases and moves the release items from M8 to M9.
- Spec §16's privacy-guard allowlist gains `docs/design/`, `docs/images/` and `apps/desktop/build/`. Spec §14 shows a price-table estimate for built-in search until its cost is measured.
- The M2 criterion "≥ 90 % field accuracy with a cloud model" and the built-in-search cost measurement in M6 may stay open if the owner doesn't approve cloud calls. Spike S5 tests streaming with Ollama; Anthropic and Gemini streaming are tested only with approval.
- Development needs no API account. SearXNG in a local container is the search source during development.
- The owner approves every merge to main, so steps must stay small enough to review.
