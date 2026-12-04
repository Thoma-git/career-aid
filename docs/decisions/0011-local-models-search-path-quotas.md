# 0011 — Local models, one search path and per-key quotas

Status: accepted · 2026-12-04 · Amends: [0001](0001-electron-shell.md), [0002](0002-in-app-scheduling.md), [0003](0003-ai-providers-and-keys.md), [0004](0004-zero-cost-sources-and-releases.md), [0005](0005-files-and-in-memory-index.md), [0006](0006-typst-cli.md), [0009](0009-company-watchlist.md), [0010](0010-personal-use-least-friction.md)

## Context

A review of decisions 0001–0010 and the spec, before merging, found:

- contradictions between the notes and the spec (LM Studio, the keychain, the order of search sources, what local-only mode sends);
- gaps in the local-model path that decision 0010 makes first-class;
- places where a free tier could still cost money, or where setup has more steps than it needs.

The owner accepted all of the review's recommendations. This note records the ones that are new decisions. The plain corrections are made directly in the notes they correct.

## Decision

**1. What counts as local.** A model is local when both are true:

- its endpoint is a loopback address, or an endpoint the user marked **This is my own machine**;
- it is not an Ollama cloud model. Ollama serves cloud models (tags ending in `-cloud`) through the same `localhost` address, but their prompts go to ollama.com.

A local model gets the label "Stays on your computer", skips redaction and is allowed in **Keep my data on this device** mode. A marked machine counts as "this device" for that switch, and the toggle's help text says so. Every other model is treated as cloud. Keyless endpoints on loopback or private-network addresses may use plain HTTP. A key is sent only over HTTPS or to a loopback address. A unit test checks the classification against a sample model list that includes cloud tags.

**2. Ollama through its native API.**

- Ollama uses `ai-sdk-ollama` (MIT), because Ollama's OpenAI-compatible `/v1` endpoint can't set the context length per request and cuts prompts that don't fit, without an error.
- The adapter sets `num_ctx` per call from the estimated prompt size plus `maxTokens`, capped at the model's context length.
- llama.cpp, LM Studio and custom endpoints stay on `@ai-sdk/openai-compatible`.
- For every provider, the skill runner estimates the prompt's tokens before sending. If the prompt won't fit the model's context, the call fails with a readable error instead of being sent.

**3. Capabilities of local models come from the runtime.** The models.dev snapshot covers cloud catalogues, not whatever model the user downloaded. Vision, tool support and context length come from:

- Ollama's `/api/show`;
- what the llama.cpp server and LM Studio report about the loaded model;
- otherwise, values the user sets.

The default is text only with a 4,096-token context. Spike S5 confirms what each runtime reports.

**4. One search path for every skill.**

- All web search goes through one `SearchSource` interface. No skill gets a search tool.
- A skill that needs web sources names a query skill in its frontmatter (`search: <skill-id>`). The runner:
  1. runs that fast-tier skill to write the queries;
  2. runs them through the configured search source, with the quota guard;
  3. fetches the top results under the fair-use rules;
  4. passes the pages to the skill as the untrusted `sources` input.
- A new fast-tier skill, `research-queries`, writes the queries for `salary-estimate` and `interview-prep`. Job search keeps `job-search-queries`.
- A provider's built-in search is one more `SearchSource` adapter. It makes one fast-tier call per query, limits the search tool to one use, and reads the result URLs from the tool result, not from the model's text.
- In v1, built-in search is offered for **Anthropic and OpenAI**. Gemini grounding needs billing and Mistral doesn't publish a price, so both wait until after v1.

**5. Built-in search costs are counted in full.**

- The price table holds a per-search fee next to the token prices. The cost log and the budget count it.
- The search setup label shows a measured cost per scheduled run, from an eval run, with the date it was measured. Result tokens usually cost more than the per-search fee.

**6. Quotas are counted per key, across profiles.**

- Search quota counters live in the app's own data directory, not in a data folder. They count per key (per keychain account) and per month, across every profile that shares the key.
- The AI cost log stays in the data folder's `usage/`.

**7. Suggested models per tier.**

- No provider is preselected. Once the user picks a provider, the app pre-fills the fast and strong tiers from a bundled list of suggested models, accepted with one click (**Use these**).
- The list ships with the models.dev snapshot, and the evals back it.
- With a single local model, that model is suggested for both tiers.

**8. Local runs are measured, one call at a time.**

- Calls to a local runtime run one at a time, with longer timeouts than cloud calls.
- Spike S7 (M0) runs the recommended local model through `profile-extract`, `job-extract`, `job-evaluate` and `letter-write` on the owner's machine, and records quality and time.
- M2 adds a local-model accuracy floor for PDF import, set from S7.

**9. No index cache in v1.** Validation on open parses every file anyway. A cache would save little, and in the data folder it would be copied by sync clients and committed by version history. If spike S6 shows that opening is too slow, parsing moves to the utility process first, and a cache goes under Electron's `userData`, never in the data folder.

**10. No auto-update and no LaunchAgent.**

- All three OSes get the same opt-in update notice. It checks the latest GitHub Release and links to it. There is no auto-update, and electron-updater isn't used.
- On unsigned macOS, where the login item may fail silently, the README explains how to add the app as a login item by hand. There is no LaunchAgent fallback.

## Consequences

- New: the `ai-sdk-ollama` dependency, the `research-queries` skill, app-wide quota counters, a suggested-models list to maintain with each models.dev snapshot, and spike S7 (about one day).
- Removed: the index cache and its repair fixture, the macOS LaunchAgent fallback, electron-updater and its update feed.
- Search-using skills behave the same on cloud and local models. The quota guard and the local-only check each sit in one place.
- Updates are always manual. The update notice says what changed and links to the installer.
