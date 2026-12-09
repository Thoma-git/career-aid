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

Coming with v0.1.0 (Linux AppImage and deb first; macOS and Windows at v1.0). Installers will be unsigned; this section will explain how to open them on each OS.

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
