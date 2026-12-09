# 0017 — Privacy guard: what it blocks, where it runs

Status: accepted · 2026-12-09 · Roadmap: M0.3 · Amends: spec §16 (privacy guards)

## Context

The repository is public from the first commit (spec §16), so a guard must stop personal data and secrets before they are committed, for people and coding agents alike. Spec §16 lists what to block but leaves open which paths may hold contact details, which file types count as images, and how the Claude Code hook works. The owner settled five questions on 2026-12-09.

## Decision

1. **Code.** The guard lives in `scripts/privacy-guard/`: pure rules in `rules.ts`, the git-facing CLI in `cli.ts`, the Claude Code hook in `claude-hook.ts`. Node 24 runs them directly (no build), so these scripts import with `.ts` extensions and use erasable syntax only, an exception to decision 0016's extensionless imports. Vitest runs `scripts` as its own test project.
2. **What it blocks** in a staged file:
   - a `career-aid.json` outside `examples/` and `tests/fixtures/`;
   - PDF, DOCX and raster images (`png`, `jpg`, `jpeg`, `gif`, `webp`, `heic`, `bmp`, `tiff`, `ico`, `icns`) outside `examples/`, `templates/`, `tests/fixtures/`, `apps/desktop/public/`, `apps/desktop/build/`, `docs/design/` and `docs/images/`. SVG is text and goes through the content checks instead;
   - email addresses outside the reserved domains (`example.com`, `.org`, `.net` and their subdomains; the `.example`, `.test`, `.invalid` and `.localhost` endings) and a short reviewed allowlist of public addresses (`git@github.com`);
   - phone numbers (`+` international, or Swiss `0xx xxx xx xx`) outside the UK drama range `+44 7700 900000–900999`;
   - API keys and private keys by pattern (`sk-…` for Anthropic, OpenAI and OpenRouter; Google, GitHub, Hugging Face, AWS, Slack; `BEGIN … PRIVATE KEY`), plus the full gitleaks rule set when the gitleaks binary is installed.

   No path is exempt from the contact checks; `pnpm-lock.yaml` skips the content checks. Findings print the file, the line and a redacted value, never the value itself.
3. **Where it runs.**
   - **lefthook** `pre-commit` runs `cli.ts --staged` on the staged versions of files; `commit-msg` runs commitlint (Conventional Commits). `pnpm install` installs the hooks through the root `prepare` script; lefthook's own install script stays blocked (`allowBuilds: lefthook: false`).
   - **Claude Code** gets a PreToolUse hook on Bash (`.claude/settings.json`). In a git command it blocks anything that skips git hooks (`--no-verify`, `git commit -n`, `LEFTHOOK=0`, `core.hooksPath`), and before `git commit` it runs the guard, on the working copy too when the commit uses `-a`. Quoted text and heredoc bodies are ignored, so commit messages and files that merely mention these flags pass. Write and Edit aren't hooked: the commit is the boundary.
   - **CI** (M0.6) runs `pnpm privacy-guard` (`cli.ts --all`, every tracked file) and the gitleaks binary.

## Consequences

- Tests and docs that need a non-reserved address, phone number or key-shaped string build it at run time (`['sk', 'ant'].join('-') + …`), so the file itself stays clean.
- A real need for another public address goes on the allowlist in `rules.ts`, in a reviewed change.
- A contributor without gitleaks installed still gets the built-in patterns and a note; CI always runs gitleaks.
