# Security policy

career-aid handles sensitive material: CVs, job-search history and AI provider keys. Security reports are welcome and taken seriously.

## Reporting a vulnerability

Please report privately through GitHub: on this repository's **Security** tab, choose **Report a vulnerability** ([direct link](https://github.com/Thoma-git/career-aid/security/advisories/new)). Do not open a public issue.

Include what you found, how to reproduce it, and what an attacker could do with it. Use made-up data in your report, never your own CV or real keys.

You can expect an acknowledgement within a week. This is a one-person project, so a fix may take longer; you will be kept informed and credited in the release notes unless you prefer otherwise.

## Supported versions

Only the latest release receives security fixes. Before v1.0.0, releases are pre-releases and may change quickly.

## Scope

In scope, for example:

- the Electron security baseline: renderer sandbox, context isolation, the `app://` protocol and its Content Security Policy, navigation and permission handling, IPC sender checks;
- handling of API keys (OS keychain, header injection) and anything that could leak them;
- reading or writing files outside the chosen data folder;
- content from job postings or web pages that can run code or reach the app's IPC.

Out of scope: problems that need an attacker who already controls your user account, and the security of third-party AI providers or job sites themselves.
