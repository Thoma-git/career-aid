# 0003 — AI providers, model choice and API keys

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md)

## Context

The owner's requirements:

- Users bring their own API key, and the app is not tied to one vendor.
- Keys live only in the OS keychain and never reach the UI.
- Zero cost and open source come first, with honest cost, privacy and openness labels.

## Decision

**Providers**

- Built in: Anthropic, OpenAI, Google Gemini, Mistral and OpenRouter.
- Local, no key, open source: Ollama and the llama.cpp server (both MIT).
- LM Studio is closed source, so it isn't listed by name. It still works as a custom endpoint.
- Local runtimes are detected automatically, with a one-click model download through Ollama (decision 0010).
- Custom: any OpenAI-compatible endpoint (base URL plus optional key).
- Out of v1: Azure OpenAI, AWS Bedrock, Google Vertex.
- Implemented with the Vercel AI SDK (v7) behind the spec's `AiProvider` interface, using `@ai-sdk/anthropic`, `@ai-sdk/openai`, `@ai-sdk/google`, `@ai-sdk/mistral`, `@ai-sdk/openai-compatible` and `@openrouter/ai-sdk-provider`.
- Models are always passed as provider instances, never as bare model-id strings, which the SDK would route through Vercel's gateway. A lint rule or test enforces this.
- Several providers can be configured at once. The user picks a provider and model per tier (fast, strong) and may override it per skill (advanced). Models come from the provider's model list or can be typed by id.
- Prices and capabilities come from a bundled models.dev snapshot (with `retrievedAt`) and OpenRouter's live prices. The price table stays user-editable.

**Setup screen**

- No provider is preselected. Local open-source options come first; the rest are sorted by cost, free first.
- A **Keep my data on this device** switch forces local models for every tier and skill (decision 0010).
- Each option has three labels, plus the date they were checked:
  - cost: "Free", "Free tier — limits apply", "Paid — about CHF x per action";
  - privacy: "Stays on your computer", "Free tier may train on your data", "Not used for training";
  - openness: "Open source", "Proprietary service".
- Gemini's free-tier privacy label depends on the user's region: in the EEA, Switzerland and the UK, the paid-tier data terms apply to free use.
- GitHub Models is not offered (retired in July 2026).

**Keys**

- Stored only in the OS keychain via `@napi-rs/keyring`: service `career-aid`, account `<provider-id>`, or `<profile-id>/<provider-id>` for per-profile keys. On Linux the store is pinned to the Secret Service.
- Each provider is created with a placeholder key, `{{KEY:<provider-id>}}`, and a key-injecting `fetch` in the main process. Just before sending, the fetch:
  1. checks that the URL matches the provider's configured base-URL origin (HTTPS required, except `localhost`);
  2. reads the key from the keychain;
  3. puts it in the provider's auth header, never in a URL or body.
- The renderer handles a key only while the user types it. It is sent once to the main process and then cleared from the form. Settings shows "key stored" with **Test** and **Remove**, not a masked key, because showing a masked key would mean reading it back into the UI.
- At startup and on the AI settings page, the app probes the keychain. If there is no keychain or it is locked, AI features are disabled with an explanation of how to install or unlock one (GNOME Keyring, KWallet, KeePassXC). There is no plaintext or encrypted-file fallback.
- Advanced opt-in: read keys from environment variables (`CAREER_AID_KEY_<PROVIDER>`). These are never written to disk.

**Skills**

- Frontmatter is parsed with `yaml`. Inputs are rendered once with a strict `{{input}}` renderer, and model output is never re-rendered.
- Redaction markers use a different syntax, `[[PERSON_NAME]]`, so `{{…}}` text inside a job posting can never expand.
- Redaction applies to cloud providers only (decision 0010).

## Consequences

- The AI SDK ships a breaking major about once a year. Keeping it behind `AiProvider` limits what each upgrade touches.
- "The key never enters JavaScript" (from the owner interview) becomes "the key never reaches the UI": the key exists briefly in the main process for each request.
- Open question: Google's terms limit API clients offered to users in the EEA, Switzerland and the UK to paid services. Whether that applies to bring-your-own-key apps needs a check before v1.0 (spec section 18).
