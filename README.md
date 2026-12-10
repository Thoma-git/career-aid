# career-aid

A local-first desktop app that runs one person's whole job search: a verified master profile, jobs found and evaluated with AI, tailored CVs and cover letters, and every application tracked through each hiring round.

> **Status: pre-alpha.** There is nothing to install yet. The app is built in public, milestone by milestone; [`docs/roadmap.md`](docs/roadmap.md) shows where it stands. The first installable Linux build is planned for milestone M0 (v0.1.0).

## What it will do

1. **Profile.** Import your CV (PDF) or type it in, then check every item. Only checked facts are used in documents.
2. **Find.** Add jobs by link, text or screenshot, or let scheduled searches suggest them.
3. **Evaluate.** For each job: hard filters, a fit score with reasons, gaps, and a salary estimate with its sources.
4. **Prepare.** Reuse or tailor a CV, draft a cover letter, and check the list of required documents.
5. **Submit and track.** You apply outside the app; career-aid keeps a frozen copy of exactly what you sent and follows each hiring round to the outcome.

It works in German and English, with Swiss conventions by default.

## Privacy model

- **Your data stays in a folder you choose**, as YAML and Markdown files you can read and back up without the app. There is no server, no account and no telemetry.
- **AI is your choice.** Use a local model (for example through [Ollama](https://ollama.com)) and nothing leaves your computer, or add your own key for a cloud provider. Each AI action shows whether it runs locally or in the cloud and what it may cost.
- **Keys live in your operating system's keychain**, never in the data folder.
- **The app never sends anything to an employer.** It drafts; you review and submit.

Profile editing, CV rendering, tracking and documents work without any AI.

## Install

Download from [GitHub Releases](https://github.com/Thoma-git/career-aid/releases): Linux for now (x64: AppImage, deb and rpm); macOS and Windows arrive with v1.0. Installers are unsigned. Check a download against the release's `SHA256SUMS`:

```sh
sha256sum --check --ignore-missing SHA256SUMS
```

### Linux

**deb (Ubuntu, Debian):** `sudo apt install ./career-aid_<version>_amd64.deb`. It installs an AppArmor profile that lets the app use its sandbox on Ubuntu 24.04 and later.

**rpm (Fedora and others):** `sudo dnf install ./career-aid-<version>.x86_64.rpm`. Fedora doesn't restrict the user namespaces the sandbox needs, so no profile is needed. dnf notes that the package is unsigned, like every career-aid installer.

**AppImage (any distribution):** put it in `~/Applications`, make it executable (`chmod +x ~/Applications/career-aid-<version>-x86_64.AppImage`) and run it. career-aid always runs with the Chromium sandbox on. Ubuntu 24.04 and later can block the user namespaces the sandbox needs; career-aid then says so and quits instead of running unprotected. To allow them for the AppImage, add an AppArmor profile once (needs sudo):

```sh
sudo tee /etc/apparmor.d/career-aid-appimage >/dev/null <<'EOF'
abi <abi/4.0>,
include <tunables/global>

profile career-aid-appimage @{HOME}/Applications/career-aid-*.AppImage flags=(unconfined) {
  userns,
}
EOF
sudo apparmor_parser --replace /etc/apparmor.d/career-aid-appimage
```

The profile covers the AppImage file, so it also covers the launcher's own check for user namespaces. Or install the deb, which sets this up for you.

## Build from source

You need Node 24 and pnpm 12 (`corepack enable`). Then:

```sh
pnpm install   # also installs the git hooks
pnpm dev       # starts the app with hot reload
```

The app is an empty shell for now.

## First run

Coming with milestone M1. You will be able to create a data folder, open an existing one, or try the app with the fictional example persona, Jane Doe.

## Documentation

- [`docs/spec.md`](docs/spec.md): product and technical spec
- [`docs/roadmap.md`](docs/roadmap.md): steps, progress and how each step is checked
- [`docs/decisions/`](docs/decisions/): why things are built the way they are
- [`docs/design/`](docs/design/): design principles, tokens, wireframes and mock-ups

## Contributing and security

See [`CONTRIBUTING.md`](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately as described in [`SECURITY.md`](SECURITY.md).

## Licence

[MIT](LICENSE). Bundled third-party material is listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
