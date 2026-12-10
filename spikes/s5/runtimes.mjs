// Spike S5: what each local runtime reports about a model (decision 0011, M2.9).
// Asks Ollama's native API and the OpenAI-compatible /v1/models of every runtime that answers,
// and llama.cpp's /props. Prints a summary and saves the raw answers to results/runtimes.json.
//
//   node runtimes.mjs [ollamaUrl] [llamaCppUrl] [lmStudioUrl]
import { mkdir, writeFile } from 'node:fs/promises';

const [ollama = 'http://127.0.0.1:11434', llamaCpp = 'http://127.0.0.1:8089', lmStudio = 'http://127.0.0.1:1234'] =
  process.argv.slice(2);

async function get(url, init) {
  const started = performance.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(5000) });
    const body = await res.json().catch(() => null);
    return { status: res.status, ms: Math.round(performance.now() - started), body };
  } catch (error) {
    return { error: String(error.cause?.code ?? error.name), ms: Math.round(performance.now() - started) };
  }
}

const out = { at: new Date().toISOString(), ollama: {}, llamaCpp: {}, lmStudio: {} };

// Ollama: version, tags, /api/show per model, /api/ps, /v1/models.
out.ollama.version = await get(`${ollama}/api/version`);
out.ollama.tags = await get(`${ollama}/api/tags`);
out.ollama.v1models = await get(`${ollama}/v1/models`);
out.ollama.ps = await get(`${ollama}/api/ps`);
out.ollama.show = {};
for (const m of out.ollama.tags.body?.models ?? []) {
  const show = await get(`${ollama}/api/show`, { method: 'POST', body: JSON.stringify({ model: m.name }) });
  if (show.body) {
    delete show.body.license;
    delete show.body.template;
    delete show.body.modelfile;
    delete show.body.tensors;
  }
  out.ollama.show[m.name] = show;
}

// llama.cpp server: /health, /props, /v1/models.
out.llamaCpp.health = await get(`${llamaCpp}/health`);
out.llamaCpp.props = await get(`${llamaCpp}/props`);
if (out.llamaCpp.props.body) delete out.llamaCpp.props.body.chat_template;
out.llamaCpp.v1models = await get(`${llamaCpp}/v1/models`);

// LM Studio: native /api/v0/models and /v1/models (not installed in this spike: documentation only).
out.lmStudio.v0models = await get(`${lmStudio}/api/v0/models`);
out.lmStudio.v1models = await get(`${lmStudio}/v1/models`);

await mkdir(new URL('results/', import.meta.url), { recursive: true });
await writeFile(new URL('results/runtimes.json', import.meta.url), JSON.stringify(out, null, 2));

// Summary: what an app can learn per runtime without loading the model.
const summary = [];
for (const [name, s] of Object.entries(out.ollama.show)) {
  const info = s.body?.model_info ?? {};
  const arch = info['general.architecture'];
  summary.push({
    runtime: 'ollama',
    model: name,
    contextLength: info[`${arch}.context_length`],
    capabilities: s.body?.capabilities,
    parameterSize: s.body?.details?.parameter_size,
    quantization: s.body?.details?.quantization_level,
    defaultNumCtx: /num_ctx\s+(\d+)/.exec(s.body?.parameters ?? '')?.[1] ?? '(not set)',
  });
}
for (const m of out.ollama.v1models.body?.data ?? []) {
  summary.push({ runtime: 'ollama /v1/models', model: m.id, fields: Object.keys(m).join(',') });
}
const props = out.llamaCpp.props.body;
if (props) {
  summary.push({
    runtime: 'llama.cpp /props',
    model: props.model_alias ?? props.model_path?.split('/').pop(),
    nCtxLoaded: props.default_generation_settings?.n_ctx,
    modalities: JSON.stringify(props.modalities),
    build: props.build_info,
  });
}
for (const m of out.llamaCpp.v1models.body?.data ?? []) {
  summary.push({
    runtime: 'llama.cpp /v1/models',
    model: m.id,
    fields: Object.keys(m).join(','),
    meta: JSON.stringify(m.meta),
  });
}
summary.push({ runtime: 'lm studio', reachable: !out.lmStudio.v1models.error, error: out.lmStudio.v1models.error });
console.log(JSON.stringify(summary, null, 2));
