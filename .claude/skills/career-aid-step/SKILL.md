---
name: career-aid-step
description: "Run one step of the career-aid roadmap (docs/roadmap.md) end to end: pick the ▶ Current step, branch, build it to the Definition of Done, open the PR, tick the step and ask the owner before merging. Use whenever the owner says to continue the roadmap, do the next step, work on a step id such as P.4, D.2, M1.3 or M0.gate, or resumes after a merge, even if they don't name the skill."
---

# Run one career-aid roadmap step

`docs/roadmap.md` is the source of truth: it names the current step, the Definition of Done (DoD), the milestone gate and the spike rules. This skill is the procedure around it. When the two disagree, the roadmap wins; tell the owner about the mismatch so the skill can be fixed.

One step per session. Steps are small on purpose, because the owner reviews every merge. Sizes: S < 2 h, M ≈ half a day, L ≈ 1–2 days of agent work.

## 1. Orient

1. Read `AGENTS.md` (`CLAUDE.md` imports it), then `docs/roadmap.md` section 1 ("How to use this file": legend, how a step runs, DoD, gate, test policy, tooling).
2. Find the step: the id the owner named, otherwise the `▶ Current step` line. Read its line in full, the spec sections it names (§n in `docs/spec.md`), and the decision notes in `docs/decisions/` that touch it. `docs/agents/domain.md` says how the glossary and decisions work.
3. Check the repository state:
   ```bash
   git status && git fetch --prune
   gh pr list --state open --search "head:step/"
   ```
   - An open step PR → stop and tell the owner; don't stack a second step on top.
   - Otherwise → `git checkout main && git pull --ff-only`, and delete local `step/*` branches whose PRs are merged (`git branch -d`).
   - Uncommitted changes you didn't make → ask before touching them.
4. Note the step's markers, because they change what you may do alone:
   - **🔑** needs a cloud or paid AI API. Development uses Ollama only. Before any cloud call, state what you will call, why, and a rough cost, then wait for an explicit yes for that call. Without a yes, close the step on its local criteria and add a row to `## Pending owner approvals` in the roadmap. Tests always use the `MockProvider`.
   - **👤** needs the owner's hands. See "Setup and owner-only steps" below.
   - **🔒** touches IPC, network, keys or files, or runs a binary. Be strict about the Electron security baseline (spec §3), and never put real personal data or keys in the repository (it is public). Treat any step that downloads and runs third-party binaries as 🔒 even if it isn't marked: official releases only, checksum verified, no `curl | sh`.

## 2. Branch and plan

Create `step/<id>-<slug>` from an up-to-date `main`: lowercase id, short kebab slug (`step/m1.3-atomic-writes`, `step/p.4-local-tools`, `step/m0.gate-v0.1.0`).

Plan briefly in the chat before building, and check the plan against the step's size. If it clearly won't fit, propose a split (new steps `M1.3a`, `M1.3b`, per `docs/agents/issue-tracker.md`) instead of starting. Check again whenever the build runs well past the size.

- **Spec silent** → choose the simplest option that keeps spec §2's principles. Write a decision note (`docs/decisions/NNNN-title.md`, format per `docs/agents/domain.md`) only when the choice is about the product, its architecture, its data or the way we work, and later steps will rely on it. Choices about the dev machine or a single file's details go in the PR body instead.
- **Spec ambiguous, conflicting, or a MUST in the way** → stop and ask. Never weaken a MUST to make a step pass.
- **Open decisions** → ask them as one numbered round, each with your recommendation worded so that "yes" accepts it. The owner answers tersely by number ("1 yes 2 no, because …"). Do your research before asking, not after.

Current library and tool facts: use `context7`. If it isn't available (it may need authorisation), say so once and read the official docs or release pages with web-fetch instead; agent training data is out of date for this stack (decision 0008 lists the traps).

## 3. Build

Match the work to the kind of step.

**Code steps (M0.2 onwards).** Vertical slice, core first: Zod schema and pure logic (test-first: red → green → refactor, with the `tdd` skill) → service on `InMemoryPlatform` → `NodePlatform` part → tRPC procedure → UI → E2E where the milestone needs it. For bugs, use `diagnosing-bugs` and reproduce with Jane Doe data (`examples/jane-doe/`), never with a real data folder unless the owner says so.

**UI steps.** Follow the approved design in `docs/design/` and use `frontend-design`. Launch the app with the `run` skill and take screenshots in light and dark mode; check keyboard focus.

**Document steps (most P and D steps).** Only the docs and approval checks of the DoD apply. Write the change, summarise what changed and why, and ask before committing it: doc and spec changes are shown to the owner first.
When the step produces files to look at (HTML, PDF, images), end the summary with a one-line command the owner can paste to open them, such as `xdg-open docs/design/wireframes/index.html`.

**Previewing design files.** Serve the folder with `python3 -m http.server <port> --bind 127.0.0.1` as a background task and stop that task when done; `pkill -f "http.server"` matches the agent's own shell and kills it (exit 144). Take screenshots with `google-chrome --headless=new --window-size=W,H --screenshot=<scratchpad>/x.png <url>`: the Playwright MCP browser profile is often locked by another session, blocks `file:` URLs and only writes inside the repo. From M0.7 on, the Playwright E2E harness replaces this.

**Setup and owner-only steps (👤: P.4, S1, S3, S4, demos).**
1. Check the current state read-only first (`which`, `--version`, package and model lists). The roadmap's "already installed" notes go stale, and asking the owner to download something they already have wastes their time.
2. The owner runs anything that needs sudo or that the step calls owner-run. The agent runs nothing that installs or changes the machine unless the owner said yes to that in the plan round.
3. Give one numbered checklist in the chat: each step is a copy-paste block plus "→ you should see Y", what to do if it fails, and whether it needs sudo. Keep it plain; the `wizard` skill is only worth it for long, multi-account setups.
4. Wait for the owner's result before going on to §4. If a step fails, diagnose it with them and adjust the checklist; don't skip ahead.
5. Verify the result with read-only commands and record the evidence: versions and numbers go to `docs/milestones.md` once M0.1 has created it, and to the PR body until then.

**Spikes (S1–S7).** Use the lighter DoD under "Spikes" in the roadmap: code under `spikes/<id>/`, results and numbers in `docs/milestones.md`, third-party content kept outside the repository.

**Gate steps (`<milestone>.gate`).** Follow "Milestone gate" in the roadmap, item by item, in this order: candidate version PR → candidate tag → owner demo → final version PR → final tag → the step PR (demo note, new steps for demo findings, tick) → retro. The step PR comes last because the final tag may differ from the demoed candidate only in the version and the CHANGELOG. Tags are pushed and the demo checklist is written through the `release` skill, which asks the owner before every tag. The last item is the retro: ask the owner to type `/mattpocock-skills:retro`, which only the owner can start, then apply the changes they pick and log them in the roadmap's Process log.

Commit freely on the step branch with Conventional Commit messages.

## 4. Check against the Definition of Done

Go through the DoD list in `docs/roadmap.md` and apply each check whose tool already exists (pnpm and Vitest from M0.2, the privacy guard from M0.3, CI from M0.6). For code steps this means: typecheck, lint, knip and test clean; built-in `/code-review` (medium) with real findings fixed; then `/simplify` and the checks again. Use the built-in `/code-review`, not `mattpocock-skills:code-review`.

Report honestly: a check that failed, was skipped or doesn't apply yet is named as such in the PR body and to the owner.

## 5. Open the PR, then tick the step

1. Push the branch and open the PR against `main` with `gh pr create`. Title: Conventional Commit with the step id, e.g. `feat(core): atomic writes (M1.3)`. Body: what the step delivers, the changes, the evidence, which DoD checks ran (and which don't apply yet), anything left open (🔑 pending, follow-ups). End it with the attribution line the session asks for.
2. As the **last commit**, now that the PR number is known, update `docs/roadmap.md`:
   - `- [ ]` → `- [x]` on the step, and append ` — YYYY-MM-DD, PR #n` (today's date).
   - Move `> **▶ Current step:**` to the next open step, as `<id> — <short title>`: the step's opening phrase, shortened to a few words (e.g. `M1.3 — Atomic writes`).
   - Last step of a phase or milestone: check the phase's `**Exit:**` line and say in the PR body whether it holds; in the Overview table set that phase to `✓ done` and the next one to `◐ in progress`.
   - If the way we work changed, add a row to `## Process log`.
   Commit as `docs: tick <id> with PR #n` and push. This tick is mechanical and doesn't need the owner's approval before committing; they see it in the PR.

**A step with no file changes** (a pure setup step, for example) has nothing to open a PR with. Make the tick the only commit: write it with `PR #?`, commit, push, open the PR, then replace `#?` with the real number, `git commit --amend --no-edit` and `git push --force-with-lease`. Force-pushing is fine only here, on your own step branch before review.

## 6. Ask before merging

Show the owner the PR link, `git diff --stat main...HEAD` and the key changes; show the full diff if they ask or if it is short. Then end with the merge question in a paragraph of its own, naming the action and the target, for example:

> Shall I squash-merge PR #7 into main with the title "feat(core): atomic writes (M1.3)"?

Never merge without that yes. The owner may merge it themselves. Once it is merged, switch to `main`, pull, and delete the local step branch. The next step starts in a fresh session.
