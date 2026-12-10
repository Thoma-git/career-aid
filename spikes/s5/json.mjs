// Spike S5: Ollama JSON-schema output and num_ctx per call, through the AI SDK with an
// `ollama('model')` provider instance (decision 0008). Fictional Jane Doe-style posting only.
//
//   node json.mjs [model] [runs]
//   S5_VARIANTS=raw,default S5_SKIP_NUMCTX=1 node json.mjs …   (a subset; results are saved per variant)
import { mkdir, writeFile } from 'node:fs/promises';

import { generateText, Output } from 'ai';
import { ollama } from 'ai-sdk-ollama';
import { z } from 'zod';

const model = process.argv[2] ?? 'gemma4:e2b';
const runs = Number(process.argv[3] ?? 10);
const OLLAMA = 'http://127.0.0.1:11434';

// A fictional posting (employer and place invented, example.com contact), ~250 words.
const posting = `Werkstudent*in Data Engineering (40–60 %)
Fernhill Analytics AG, Luzern (hybrid, 2 Tage remote)

Wir sind ein Team von 30 Personen und bauen Datenplattformen für Spitäler in der Zentralschweiz.
Ab 1. März 2027 suchen wir eine Werkstudentin oder einen Werkstudenten (Pensum 40–60 %), die/der
uns beim Aufbau von Datenpipelines unterstützt.

Deine Aufgaben
- Datenpipelines in Python und SQL entwickeln und testen
- Dashboards für interne Teams pflegen
- Datenqualität überwachen und dokumentieren

Dein Profil
- Studium in Informatik, Data Science oder ähnlich (BSc oder MSc)
- Gute Kenntnisse in Python und SQL; erste Erfahrung mit dbt oder Airflow von Vorteil
- Deutsch fliessend, Englisch gut
- Selbstständige und genaue Arbeitsweise

Wir bieten: CHF 32 pro Stunde, flexible Arbeitszeiten, Halbtax-Abo.
Kontakt: jobs@example.com, Referenz FA-2027-14.`;

const Job = z.object({
  title: z.string().min(1),
  employer: z.string().min(1),
  location: z.string().min(1),
  workloadMinPercent: z.number().int().min(1).max(100),
  workloadMaxPercent: z.number().int().min(1).max(100),
  remote: z.enum(['onsite', 'hybrid', 'remote']),
  startDate: z.string().nullable(),
  languages: z.array(z.object({ language: z.string(), level: z.string() })),
  requirements: z.array(z.string()).min(1),
  salary: z.object({ amount: z.number(), currency: z.string(), per: z.enum(['hour', 'month', 'year']) }).nullable(),
});
const expected = { workloadMinPercent: 40, workloadMaxPercent: 60, remote: 'hybrid', salaryAmount: 32 };

const prompt = `Extract the job posting below into the given JSON schema. Use null where the posting says nothing.\n\n<posting>\n${posting}\n</posting>`;

async function ps() {
  const res = await fetch(`${OLLAMA}/api/ps`);
  const body = await res.json();
  return body.models.map((m) => ({ name: m.name, contextLength: m.context_length, sizeVram: m.size_vram }));
}

async function unload() {
  await fetch(`${OLLAMA}/api/generate`, { method: 'POST', body: JSON.stringify({ model, keep_alive: 0 }) });
  for (let i = 0; i < 50 && (await ps()).length > 0; i++) await new Promise((r) => setTimeout(r, 200));
}

const results = { model, at: new Date().toISOString(), numCtx: [], json: {} };

const outFile = new URL(`results/json-${model.replace(/[:/]/g, '_')}-${Date.now()}.json`, import.meta.url);
await mkdir(new URL('results/', import.meta.url), { recursive: true });
const save = () => writeFile(outFile, JSON.stringify(results, null, 2));

// 1. num_ctx per call: which context does the loaded model get, and what does a change cost?
if (!process.env.S5_SKIP_NUMCTX) await unload();
for (const numCtx of process.env.S5_SKIP_NUMCTX ? [] : [undefined, 2048, 8192, 8192, 2048]) {
  const started = performance.now();
  const { usage } = await generateText({
    model: ollama(model, { think: false, options: numCtx ? { num_ctx: numCtx } : {} }),
    prompt: 'Reply with the single word: ok',
    maxOutputTokens: 5,
  });
  const ms = Math.round(performance.now() - started);
  const loaded = await ps();
  results.numCtx.push({ requested: numCtx ?? null, loadedContext: loaded[0]?.contextLength, ms, inputTokens: usage.inputTokens });
  console.log('num_ctx', numCtx ?? '(unset)', '→ loaded', loaded[0]?.contextLength, `${ms} ms`);
}

// 2. JSON-schema output: raw (no retries, no repair) vs the provider's default reliability layer,
//    and thinking off vs on.
const variants = {
  raw: { think: false, reliableObjectGeneration: false, options: { num_ctx: 4096 } },
  default: { think: false, options: { num_ctx: 4096 } },
  rawThinking: { think: true, reliableObjectGeneration: false, options: { num_ctx: 4096 } },
};
const only = process.env.S5_VARIANTS?.split(',');
for (const [name, settings] of Object.entries(variants).filter(([n]) => !only || only.includes(n))) {
  const rows = [];
  for (let i = 0; i < runs; i++) {
    const started = performance.now();
    try {
      const { output, usage } = await generateText({
        model: ollama(model, settings),
        output: Output.object({ schema: Job }),
        prompt,
        temperature: 0,
      });
      const fieldsRight =
        Number(output.workloadMinPercent === expected.workloadMinPercent) +
        Number(output.workloadMaxPercent === expected.workloadMaxPercent) +
        Number(output.remote === expected.remote) +
        Number(output.salary?.amount === expected.salaryAmount);
      rows.push({ ok: true, ms: Math.round(performance.now() - started), fieldsRight, outputTokens: usage.outputTokens });
    } catch (error) {
      rows.push({ ok: false, ms: Math.round(performance.now() - started), error: error.name });
    }
  }
  const ok = rows.filter((r) => r.ok);
  const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  results.json[name] = {
    valid: `${ok.length}/${rows.length}`,
    medianMs: median(rows.map((r) => r.ms)),
    checkedFieldsRight: `${ok.reduce((s, r) => s + r.fieldsRight, 0)}/${ok.length * 4}`,
    errors: [...new Set(rows.filter((r) => !r.ok).map((r) => r.error))],
  };
  console.log(name, results.json[name]);
  await save();
}

await save();
