# Contributing to career-aid

Thanks for your interest. career-aid is a small project with one maintainer, built step by step from [`docs/roadmap.md`](docs/roadmap.md). Please open an issue or discussion before starting larger work, so it fits the plan.

## How work is organised

- **The roadmap** lists every step with its size, the spec sections it implements and its Definition of Done.
- **The spec** ([`docs/spec.md`](docs/spec.md)) says what to build. Rules marked MUST are not negotiable in a pull request; raise them in an issue.
- **Decisions** ([`docs/decisions/`](docs/decisions/)) explain why. A change that goes against one comes with a new decision note (`NNNN-title.md`: context, decision, consequences).
- **One branch and one pull request per step.** Pull requests are squash-merged; the PR title becomes the commit title.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`, for example `feat(core): atomic writes` or `fix(ui): focus ring in dark mode`. Common types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`. A commitlint hook checks this.

## Tests and checks

Core, AI, render and platform code is written test-first. Before opening a pull request, `pnpm typecheck`, `pnpm lint`, `pnpm knip` and `pnpm test` must pass (available from milestone M0). UI changes come with screenshots in light and dark mode.

AI features are developed against local models (for example Ollama); tests use a mock provider and never call a real AI API.

### The Chromium sandbox on Ubuntu 24.04 and later

career-aid refuses to run without the Chromium sandbox, and so do `pnpm dev`, `pnpm e2e` and the unpacked builds (decision 0025). Ubuntu 24.04 and later restrict the user namespaces the sandbox needs. If the app quits with "career-aid can't start without its sandbox" or Electron reports "No usable sandbox", allow them once for the development binaries (needs sudo):

```sh
sudo tee /etc/apparmor.d/career-aid-dev >/dev/null <<'EOF'
abi <abi/4.0>,
include <tunables/global>

profile career-aid-dev @{HOME}/**/{node_modules/electron/dist/electron,release/*/linux-unpacked/career-aid} flags=(unconfined) {
  userns,
}
EOF
sudo apparmor_parser --replace /etc/apparmor.d/career-aid-dev
```

CI lifts the restriction on its throwaway runner instead.

## Personal data

The repository is public and holds **no real personal data**: no real CVs, names, addresses, phone numbers, job postings or API keys. Use the fictional persona Jane Doe (`examples/jane-doe/`) with `example.com` addresses and reserved phone ranges. `pnpm install` sets up git hooks: a privacy guard blocks the most common mistakes before each commit (decision 0017), and commitlint checks the message. The guard is a safety net, not permission. Install [gitleaks](https://github.com/gitleaks/gitleaks) to get its full secret rules locally; CI always runs it.

## Licences

- career-aid is licensed under the [MIT licence](LICENSE). By contributing, you agree that your contribution is licensed under it too.
- **Licence headers:** source files carry no per-file licence header; the root `LICENSE` covers the whole repository. Files copied from another project keep their original header and are listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- **Dependencies** that ship with the app must use MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, 0BSD, ISC or MPL-2.0 ([decision 0007](docs/decisions/0007-licence-policy.md)). Fonts may use OFL-1.1. GPL, LGPL, AGPL, SSPL, BUSL and source-available licences are not accepted. CI checks this.

## Conduct and security

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems privately as described in [`SECURITY.md`](SECURITY.md), not in a public issue.
