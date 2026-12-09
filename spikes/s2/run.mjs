#!/usr/bin/env node
// Spike S2 (M0.13): Typst CLI export time, byte-identical output, preview latency, and PDF page
// images a local vision model can read. Throwaway; no dependencies. Usage: see README.md.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATES = join(HERE, '../../docs/design/templates');
const OUT = join(HERE, 'out');
const WORK = join(OUT, 'work'); // a copy of the D.8 templates; the preview test edits its model
const RESULTS = join(HERE, 'results');
const TYPST = process.env.TYPST ?? 'typst';
const RUNS = Number(process.env.S2_RUNS ?? 20);
const OLLAMA = process.env.OLLAMA_HOST ?? 'http://127.0.0.1:11434';
const VISION_MODEL = process.env.S2_VISION_MODEL ?? 'gemma4:e2b';
const DEBOUNCE_MS = 300;

// The two 2-page CVs from D.8.
const CVS = [
  { name: 'classic-en', tpl: 'classic.typ', model: 'data/cv.en-ch.json', theme: 'themes/classic.json' },
  { name: 'sidebar-de', tpl: 'sidebar.typ', model: 'data/cv.de-ch.json', theme: 'themes/sidebar.json' },
];

const env = { ...process.env, SOURCE_DATE_EPOCH: '1796774400' }; // decision 0006: fixed per variant

function typstArgs(cv, output, extra = [], model = cv.model) {
  return [
    'compile', '--root', WORK, '--ignore-system-fonts', '--font-path', join(WORK, 'fonts'),
    '--input', `model=/${model}`, '--input', `theme=/${cv.theme}`, ...extra, join(WORK, cv.tpl), output,
  ];
}

async function timed(args) {
  const t0 = performance.now();
  await run(TYPST, args, { env });
  return performance.now() - t0;
}

const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const files = (dir, prefix) => readdirSync(dir).filter((f) => f.startsWith(prefix)).sort();

function stats(ms) {
  const s = [...ms].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)];
  const r = (x) => Math.round(x);
  return { n: s.length, min: r(s[0]), median: r(q(0.5)), p95: r(q(0.95)), max: r(s.at(-1)), first: r(ms[0]) };
}

function prepare() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  mkdirSync(RESULTS, { recursive: true });
  for (const d of ['classic.typ', 'sidebar.typ', 'theme.typ', 'assets', 'data', 'fonts', 'themes']) {
    cpSync(join(TEMPLATES, d), join(WORK, d), { recursive: true });
  }
}

// 1. Export: RUNS cold compiles (a new process each) per format; every run's output hashed.
async function exportTest(cv) {
  const result = {};
  for (const [fmt, extra] of [['pdf', []], ['svg', []], ['png', ['--ppi', '144']]]) {
    const dir = join(OUT, 'export', cv.name, fmt);
    mkdirSync(dir, { recursive: true });
    const ms = [];
    const hashes = new Set();
    let pages = 0;
    for (let i = 0; i < RUNS; i++) {
      const out = fmt === 'pdf' ? join(dir, `run${i}.pdf`) : join(dir, `run${i}-p{p}.${fmt}`);
      ms.push(await timed(typstArgs(cv, out, extra)));
      const produced = files(dir, `run${i}${fmt === 'pdf' ? '.' : '-'}`);
      pages = fmt === 'pdf' ? pages : produced.length;
      hashes.add(produced.map((f) => sha(join(dir, f))).join(','));
    }
    const sample = files(dir, 'run0');
    result[fmt] = {
      ms: stats(ms),
      identical: hashes.size === 1,
      ...(fmt === 'pdf' ? {} : { pages }),
      bytes: sample.map((f) => statSync(join(dir, f)).size),
    };
  }
  return result;
}

// 2. Preview: an edit to the model, then one cold compile of page 1 (what the variant editor shows
// first) and of all pages; latency seen by the user = debounce + compile.
async function previewTest(cv) {
  const original = JSON.parse(readFileSync(join(WORK, cv.model), 'utf8'));
  const edited = `data/${cv.name}.edited.json`;
  const dir = join(OUT, 'preview', cv.name);
  mkdirSync(dir, { recursive: true });
  const cases = {
    'png page 1 (144 ppi)': (o) => typstArgs(cv, join(dir, `${o}.png`), ['--pages', '1', '--ppi', '144'], edited),
    'svg page 1': (o) => typstArgs(cv, join(dir, `${o}.svg`), ['--pages', '1'], edited),
    'png all pages (144 ppi)': (o) => typstArgs(cv, join(dir, `${o}-p{p}.png`), ['--ppi', '144'], edited),
    'svg all pages': (o) => typstArgs(cv, join(dir, `${o}-p{p}.svg`), [], edited),
  };
  const result = {};
  for (const [label, args] of Object.entries(cases)) {
    const ms = [];
    for (let i = 0; i < RUNS; i++) {
      original.person.headline = `${original.person.headline.split(' #')[0]} #${i}`;
      writeFileSync(join(WORK, edited), JSON.stringify(original, null, 2));
      ms.push(await timed(args(`${label.replace(/\W+/g, '-')}-${i}`)));
    }
    const s = stats(ms);
    result[label] = { ms: s, userSeesMedian: DEBOUNCE_MS + s.median };
  }
  return result;
}

// 2b. The fallback in decision 0006: a long-running `typst watch`. Time from writing the model to a
// changed page-1 PNG on disk.
async function watchTest(cv) {
  const original = JSON.parse(readFileSync(join(WORK, cv.model), 'utf8'));
  const edited = `data/${cv.name}.watch.json`;
  const dir = join(OUT, 'watch', cv.name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(WORK, edited), JSON.stringify(original, null, 2));
  const out = join(dir, 'p{p}.png');
  const page1 = join(dir, 'p1.png');
  const args = typstArgs(cv, out, ['--ppi', '144'], edited);
  args[0] = 'watch';
  const child = spawn(TYPST, args, { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let log = '';
  child.stderr.on('data', (d) => (log += d));
  const hashOf = () => { try { return sha(page1); } catch { return ''; } };
  const waitForChange = async (before, timeout = 10_000) => {
    const t0 = performance.now();
    for (;;) {
      const h = hashOf();
      if (h && h !== before) return performance.now() - t0;
      if (performance.now() - t0 > timeout) throw new Error(`watch: no new output\n${log}`);
      await new Promise((r) => setTimeout(r, 2));
    }
  };
  const startupMs = await waitForChange('');
  const ms = [];
  try {
    for (let i = 0; i < RUNS; i++) {
      await new Promise((r) => setTimeout(r, 150)); // let the watcher settle between edits
      const before = hashOf();
      original.person.headline = `${original.person.headline.split(' #')[0]} #${i}`;
      const t0 = performance.now();
      writeFileSync(join(WORK, edited), JSON.stringify(original, null, 2));
      await waitForChange(before);
      ms.push(performance.now() - t0);
    }
  } finally {
    child.kill();
  }
  return { startupMs: Math.round(startupMs), ms: stats(ms) };
}

// 3. Page images for a vision model (decision 0006): a one-line document places a PDF page with
// image(…, page: n) and exports it as PNG. The local model reads them and is scored against the
// render model it came from.
const PAGE_DOC = `#set page(width: auto, height: auto, margin: 0pt)
#image(sys.inputs.pdf, page: int(sys.inputs.page))
`;

async function pageImages(cv, ppi) {
  const pdf = join(OUT, 'export', cv.name, 'pdf', 'run0.pdf');
  const dir = join(OUT, 'images');
  mkdirSync(dir, { recursive: true });
  cpSync(pdf, join(dir, `${cv.name}.pdf`));
  writeFileSync(join(dir, 'page.typ'), PAGE_DOC);
  const pages = [];
  for (const page of [1, 2]) {
    const png = join(dir, `${cv.name}-${ppi}ppi-p${page}.png`);
    const ms = await timed([
      'compile', '--root', dir, '--ignore-system-fonts', '--input', `pdf=/${cv.name}.pdf`,
      '--input', `page=${page}`, '--ppi', String(ppi), join(dir, 'page.typ'), png,
    ]);
    const buf = readFileSync(png);
    pages.push({ png, ms: Math.round(ms), bytes: buf.length, width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) });
  }
  return pages;
}

const ENTRY_KINDS = ['experience', 'education', 'projects', 'awards'];
const SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    email: { type: 'string' },
    phone: { type: 'string' },
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: { section: { type: 'string', enum: ENTRY_KINDS }, title: { type: 'string' }, org: { type: 'string' }, dates: { type: 'string' } },
        required: ['section', 'title', 'org', 'dates'],
      },
    },
  },
  required: ['name', 'email', 'phone', 'entries'],
};
const PROMPT = `These images are the pages of one CV. Extract, exactly as written:
- name, email address and phone number of the person;
- every entry in the experience, education, projects and awards/certificates sections, with its
  title, organisation and dates. Use section = experience | education | projects | awards.
Answer with JSON only.`;

const norm = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[–—-]/g, '-').replace(/[^\p{L}\p{N}@.+-]+/gu, '');

function truth(cv) {
  const m = JSON.parse(readFileSync(join(WORK, cv.model), 'utf8'));
  const contact = (k) => m.person.contact.find((c) => c.kind === k).text;
  const entries = m.sections
    .filter((s) => ENTRY_KINDS.includes(s.kind))
    .flatMap((s) => s.entries.map((e) => ({ section: s.kind, title: e.title, org: e.org ?? '', dates: e.dates ?? '' })));
  return { name: m.person.name, email: contact('email'), phone: contact('phone'), entries };
}

function score(expected, got) {
  const fields = [];
  for (const k of ['name', 'email', 'phone']) fields.push({ field: k, ok: norm(expected[k]) === norm(got[k]) });
  for (const e of expected.entries) {
    const g = (got.entries ?? []).find((x) => norm(x.title) === norm(e.title));
    fields.push({ field: `${e.section}: title`, ok: Boolean(g) });
    for (const k of ['org', 'dates']) fields.push({ field: `${e.section}: ${k}`, ok: Boolean(g) && norm(g[k]) === norm(e[k]), want: e[k], got: g?.[k] });
  }
  const extra = Math.max(0, (got.entries ?? []).length - expected.entries.length);
  const ok = fields.filter((f) => f.ok).length;
  return { ok, total: fields.length, rate: Math.round((ok / fields.length) * 100), extraEntries: extra, misses: fields.filter((f) => !f.ok) };
}

async function visionTest(cv, ppi) {
  const pages = await pageImages(cv, ppi);
  const t0 = performance.now();
  const res = await fetch(`${OLLAMA}/api/chat`, {
    method: 'POST',
    body: JSON.stringify({
      model: VISION_MODEL,
      stream: false,
      think: false,
      format: SCHEMA,
      options: { temperature: 0, seed: 1, num_ctx: 16384 },
      messages: [{ role: 'user', content: PROMPT, images: pages.map((p) => readFileSync(p.png).toString('base64')) }],
    }),
  });
  if (!res.ok) throw new Error(`ollama ${res.status}: ${await res.text()}`);
  const body = await res.json();
  const seconds = Math.round((performance.now() - t0) / 100) / 10;
  let got;
  try { got = JSON.parse(body.message.content); } catch { got = {}; }
  return {
    ppi,
    pages: pages.map(({ ms, bytes, width, height }) => ({ ms, bytes, width, height })),
    seconds,
    promptTokens: body.prompt_eval_count,
    ...score(truth(cv), got),
    answer: got,
  };
}

const steps = (process.argv[2] ?? 'export,preview,watch,vision').split(',');
const { stdout: version } = await run(TYPST, ['--version']);
const report = { date: new Date().toISOString(), typst: version.trim(), cpu: cpus()[0].model, runs: RUNS, cvs: {} };
prepare();
for (const cv of CVS) {
  const r = (report.cvs[cv.name] = {});
  if (steps.includes('export') || steps.includes('vision')) r.export = await exportTest(cv);
  if (steps.includes('preview')) r.preview = await previewTest(cv);
  if (steps.includes('watch')) r.watch = await watchTest(cv);
  if (steps.includes('vision')) {
    r.vision = [];
    for (const ppi of (process.env.S2_PPI ?? '72,110,150').split(',').map(Number)) r.vision.push(await visionTest(cv, ppi));
  }
  console.error(`${cv.name}: done`);
}
const file = join(RESULTS, `s2-${report.date.slice(0, 19).replace(/:/g, '')}.json`);
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.error(`→ ${file}`);
