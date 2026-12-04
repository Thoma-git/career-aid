# 0003 — AI providers, model choice and API keys

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md) · Amended by: [0011](0011-local-models-search-path-quotas.md)

## Context

The owner's requirements:

- Users bring their own API key, and the app is not tied to one vendor.
- Keys live only in the OS keychain and never reach the UI.
- Zero cost and open source come first, with honest cost, privacy and openness labels.

## Decision

**Providers**

- Built in: Anthropic, OpenAI, Google Gemini, Mistral and OpenRouter.
- Local, no key, open source: Ollama and the llama.cpp server (both MIT).
- LM Studio is closed source. It is detected and listed by name with the openness label "Proprietary service" (decision 0011).
- Local runtimes are detected automatically, with a one-click model download through Ollama (decision 0010). Decision 0011 defines which models count as local; Ollama's cloud models don't.
- Custom: any OpenAI-compatible endpoint (base URL plus optional key).
- Out of v1: Azure OpenAI, AWS Bedrock, Google Vertex.
- Implemented with the Vercel AI SDK (v7) behind the spec's `AiProvider` interface, using `@ai-sdk/anthropic`, `@ai-sdk/openai`, `@ai-sdk/google`, `@ai-sdk/mistral`, `@ai-sdk/openai-compatible`, `@openrouter/ai-sdk-provider` and, for Ollama's native API, `ai-sdk-ollama` (decision 0011).
- Models are always passed as provider instances, never as bare model-id strings, which the SDK would route through Vercel's gateway. A lint rule or test enforces this.
- Several providers can be configured at once. The user picks a provider and model per tier (fast, strong) and may override it per skill (advanced). Models come from the provider's model list or can be typed by id. Once a provider is chosen, both tiers are pre-filled from a bundled list of suggested models, accepted with one click (decision 0011).
- Prices and capabilities of cloud models come from a bundled models.dev snapshot (with `retrievedAt`) and OpenRouter's live prices, which are fetched only when OpenRouter is configured. Local models' capabilities come from their runtime (decision 0011). The price table stays user-editable.

**Setup screen**

- No provider is preselected. Local open-source options come first; the rest are sorted by cost, free first.
- A **Keep my data on this device** switch forces local models for every tier and skill (decision 0010).
- Each option has three labels, plus the date they were checked:
  - cost: "Free", "Free tier — limits apply", "Paid — about CHF x per action";
  - privacy: "Stays on your computer", "Free tier may train on your data", "Not used for training";
  - openness: "Open source", "Proprietary service".
- Gemini's free-tier privacy label depends on the user's region: in the EEA, Switzerland and the UK, the paid-tier data terms apply to free use. The region comes from the profile's locale preset (`de-CH` means Switzerland). When the preset doesn't settle it, the stricter label is shown.
- GitHub Models is not offered (retired in July 2026).

**Keys**

- Stored only in the OS keychain via `@napi-rs/keyring`: service `career-aid`, account `<provider-id>`, or `<profile-id>/<provider-id>` for per-profile keys. On Linux the store is pinned to the Secret Service.
- Each provider is created with a placeholder key, `{{KEY:<provider-id>}}`, and a key-injecting `fetch` in the main process. Just before sending, the fetch:
  1. checks that the URL matches the provider's configured base-URL origin. A key is sent only over HTTPS or to a loopback address; keyless endpoints on loopback or private-network addresses may use plain HTTP (decision 0011);
  2. reads the key from the keychain;
  3. puts it in the provider's auth header, never in a URL or body.
- The renderer handles a key only while the user types it. It is sent once to the main process and then cleared from the form. Settings shows "key stored" with **Test** and **Remove**, not a masked key, because showing a masked key would mean reading it back into the UI.
- The app probes the keychain only when a provider or search source that needs a key is configured: at startup if one is, and on the AI settings page. Users of local models alone never see an unlock prompt.
- If there is no keychain or it is locked, only the providers and search sources that need a key are disabled, with an explanation of how to install or unlock one (GNOME Keyring, KWallet, KeePassXC). Local models keep working. There is no plaintext or encrypted-file fallback.
- Advanced opt-in: read keys from environment variables (`CAREER_AID_KEY_<PROVIDER>`). These are never written to disk.
- Search sources that need a key (Tavily, Exa, Brave) follow the same rules. Their keychain account is `search/<source-id>`, or `<profile-id>/search/<source-id>` for per-profile keys.

**Skills**

- Frontmatter is parsed with `yaml`. Inputs are rendered once with a strict `{{input}}` renderer, and model output is never re-rendered.
- Redaction markers use a different syntax, `[[PERSON_NAME]]`, so `{{…}}` text inside a job posting can never expand.
- Redaction applies to every model that isn't local as defined in decision 0011 (decision 0010).

## Consequences

- The AI SDK ships a breaking major about once a year. Keeping it behind `AiProvider` limits what each upgrade touches.
- "The key never enters JavaScript" (from the owner interview) becomes "the key never reaches the UI": the key exists briefly in the main process for each request.
- Open question: Google's terms limit API clients offered to users in the EEA, Switzerland and the UK to paid services. Whether that applies to bring-your-own-key apps needs a check before v1.0 (spec section 18).
