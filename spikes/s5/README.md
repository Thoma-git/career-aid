# Spike S5 — AI streaming and capture (M0.16)

Throwaway. Its own pnpm root (not a workspace package), outside the app's build, lint, knip and
coverage. It uses the app's Electron 45 and Vite binaries from `apps/desktop`, and the same
electron-trpc, tRPC and Zod versions as the app. Results are recorded in
[`docs/milestones.md`](../../docs/milestones.md) (S5). Raw output goes to `results/` (ignored).

Third-party pages and models stay outside the repository, in `~/.cache/career-aid-spikes/s5/`:
the URL list, the captures (`<n>.html`, `.pdf`, `.json`, `.url`), the llama.cpp release and the GGUF.

```sh
pnpm install

# What each runtime reports about a model (Ollama, llama.cpp server, LM Studio if running)
node runtimes.mjs [ollamaUrl] [llamaCppUrl] [lmStudioUrl]

# Ollama: num_ctx per call and JSON-schema output (fictional posting only)
node json.mjs gemma4:e2b 10
S5_VARIANTS=rawThinking S5_SKIP_NUMCTX=1 node json.mjs gemma4:e2b 3

# streamText through an electron-trpc subscription, cancelled from a sandboxed app:// page
pnpm build:renderer && pnpm stream

# Capture public postings (hidden window, in-memory session) and extract them
E=../../apps/desktop/node_modules/.bin/electron
$E capture.mjs discover <listingUrl> <hrefRegex>          # posting links from a rendered listing
S5_PRINT_CSS=1 $E capture.mjs capture <urls.tsv> <outDir> # urls.tsv: "<category>\t<url>" per line
node extract.mjs <outDir>                                 # Readability vs Defuddle on linkedom, JSON-LD
```

llama.cpp: the official `llama-b12977-bin-ubuntu-x64.tar.gz` (GitHub release `b12977`, the build
behind v1.1.1). The release publishes no checksum file; its SHA256 was matched against the
release workflow's build-provenance attestation
(`gh api repos/ggml-org/llama.cpp/attestations/sha256:<digest>`). Model: `Qwen3-0.6B-Q8_0.gguf`
from `Qwen/Qwen3-0.6B-GGUF` (Apache-2.0), SHA256 checked against Hugging Face's LFS hash.

```sh
llama-server -m Qwen3-0.6B-Q8_0.gguf --host 127.0.0.1 --port 8089 -c 4096
```
