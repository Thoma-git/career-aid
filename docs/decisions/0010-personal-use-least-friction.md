# 0010 — Personal use: least friction, no cost besides AI

Status: accepted · 2026-12-04 · Amends: [0003](0003-ai-providers-and-keys.md), [0004](0004-zero-cost-sources-and-releases.md), [0008](0008-ui-and-tooling-updates.md) · Amended by: [0011](0011-local-models-search-path-quotas.md)

## Context

The owner clarified the goal:

- career-aid is mostly for personal use, not wide distribution.
- Job search matters, so the app must work equally well with two kinds of AI: paid API models, and a local model for people who don't want their data to leave their device.
- The experience should have as little friction as possible, and cost nothing beyond the AI usage the user chooses.

## Decision

1. **Local AI needs no setup.**
   - The app looks for Ollama, the llama.cpp server and LM Studio at their default local addresses, and lists their installed models. Ollama's cloud models are listed as cloud, not local (decision 0011).
   - If Ollama is installed but has no suitable model, the app offers a one-click download of a recommended model through Ollama's API, showing its size and progress.
   - The recommended model has an open licence, fits the computer's memory, and is picked by the evals.
   - If no runtime is found, the app shows a short install guide.
   - The app does not bundle a model runner. That would add hundreds of MB, separate builds for each OS and GPU type, and maintenance.
2. **"Keep my data on this device".** A setting, off by default and offered during onboarding. When it is on:
   - every tier and skill must use a local model;
   - the main process blocks all cloud AI calls and the providers' built-in search;
   - the app header shows a "Local only" badge;
   - turning it on while a tier or skill uses a cloud model lists the affected tiers and skills and asks for local replacements. Until they are chosen, those skills are disabled with a reason.

   Some data still goes online. Job pages and feeds are fetched. Search sources receive the queries the model writes from the criteria and the search prompt. The commute lookup receives the commute origin and the job location, so the criteria wizard suggests a station or town as the origin.
3. **Redaction for cloud providers only.** A local model (as defined in decision 0011) sends nothing off the device, so redaction would only lower output quality.
4. **Built-in web search counts as an AI cost.**
   - When a configured cloud provider supports built-in search, search setup offers it first as a one-click choice with its price, so no extra account is needed. In v1 that covers Anthropic and OpenAI (decision 0011).
   - SearXNG, Tavily, Exa and Brave stay listed next to it.
   - This changes the open-source-first order for search only.
   - Nothing is chosen silently, and the quota guard still applies to the free sources.
5. **A lean release process.**
   - Pushing a version tag builds installers for Linux, macOS and Windows with checksums, and publishes them as a GitHub Release.
   - An opt-in update notice on all three OSes links to the new release. There is no auto-update (decision 0011).
   - Dropped: the SBOM, build-provenance attestations, release-please, and the SignPath application.

## Consequences

- A user with Ollama installed can use AI features without typing an address or a key.
- The local-only switch must be enforced in the main-process HTTP layer, not only in the UI. A unit test covers it.
- Unsigned Windows builds stay blocked on PCs where Smart App Control is switched on.
- Version bumps and the changelog are done by hand.
