// Spike S6 (M0.17): the open path of spec §4 "Validation on open", steps 1, 4, 5 and 6, timed per phase.
//   walk → read → parse (YAML/JSON) → validate (Zod) → references → index (MiniSearch)
// Everything runs on one thread, as it would in Electron's main process.
//
//   node open.mjs [folder] [runs]       prints one JSON line per run, then a summary
//   S6_YAML=js-yaml node open.mjs …      parse with js-yaml instead of yaml (eemeli)
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import MiniSearch from 'minisearch';
import { load } from 'js-yaml';
import { parse as yamlParse } from 'yaml';
import * as S from './schemas.mjs';

const parse = process.env.S6_YAML === 'js-yaml' ? (s) => load(s) : (s) => yamlParse(s);
const DEFAULT = join(homedir(), '.cache/career-aid-spikes/s6/jane-doe-500');

/** Which schema a path takes; undefined = not validated (Markdown, PDFs …). */
function schemaFor(rel) {
  const p = rel.split(sep);
  if (rel === 'career-aid.json') return S.Manifest;
  if (rel === 'profile/profile.yaml') return S.Profile;
  if (rel === 'profile/criteria.yaml') return S.Criteria;
  if (p[0] === 'companies' && p[2] === 'company.yaml') return S.Company;
  if (p[0] === 'jobs' && p[2] === 'job.yaml') return S.Job;
  if (p[0] === 'jobs' && p[2] === 'evaluation.yaml') return S.Evaluation;
  if (p[0] === 'applications' && p[2] === 'application.yaml') return S.Application;
  if (p[0] === 'searches' && p[1] === 'runs') return S.SearchRun;
  if (p[0] === 'usage') return S.UsageLine;
  return undefined;
}

export async function openFolder(root) {
  const t = { start: performance.now() };
  const lap = (k) => (t[k] = performance.now());

  // 1. walk (skips the folders the watcher ignores)
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile())
    .map((e) => relative(root, join(e.parentPath, e.name)))
    .filter((r) => !/^(\.git|\.backups|\.quarantine)(\/|$)/.test(r) && r !== '.lock');
  lap('walk');

  // 2. read (parallel, as fs/promises would be used in main)
  const wanted = files.filter((r) => schemaFor(r) || r.endsWith('.md'));
  const texts = await Promise.all(wanted.map((r) => readFile(join(root, r), 'utf8')));
  const bytes = texts.reduce((n, s) => n + Buffer.byteLength(s), 0);
  lap('read');

  // 3. parse
  const parsed = new Map();
  const markdown = new Map();
  const issues = [];
  wanted.forEach((rel, i) => {
    const s = texts[i];
    try {
      if (rel.endsWith('.md')) markdown.set(rel, s);
      else if (rel.endsWith('.jsonl')) parsed.set(rel, s.split('\n').filter(Boolean).map((l) => JSON.parse(l)));
      else if (rel.endsWith('.json')) parsed.set(rel, JSON.parse(s));
      else parsed.set(rel, parse(s));
    } catch (e) {
      issues.push({ rel, kind: 'parse', message: String(e.message).slice(0, 80) });
    }
  });
  lap('parse');

  // 4. validate
  const valid = new Map();
  for (const [rel, data] of parsed) {
    const schema = schemaFor(rel);
    const rows = rel.endsWith('.jsonl') ? data : [data];
    let ok = true;
    for (const row of rows) {
      const r = schema.safeParse(row);
      if (!r.success) {
        ok = false;
        issues.push({ rel, kind: 'schema', message: r.error.issues[0]?.message });
        break;
      }
    }
    if (ok) valid.set(rel, data);
  }
  lap('validate');

  // 5. references
  const jobs = new Map();
  const companies = new Set();
  const applications = [];
  for (const [rel, d] of valid) {
    if (rel.endsWith('job.yaml')) jobs.set(d.id, d);
    else if (rel.endsWith('company.yaml')) companies.add(d.id);
    else if (rel.endsWith('application.yaml')) applications.push(d);
  }
  for (const j of jobs.values()) if (j.companyId && !companies.has(j.companyId)) issues.push({ rel: j.id, kind: 'dangling-company' });
  for (const a of applications) if (!jobs.has(a.jobId)) issues.push({ rel: a.id, kind: 'dangling-job' });
  lap('references');

  // 6. index: Inbox search over title, company, location, summary, requirements and posting text
  const search = new MiniSearch({
    fields: ['title', 'company', 'location', 'summary', 'requirements', 'text'],
    storeFields: ['title', 'company'],
    searchOptions: { boost: { title: 3, company: 2 }, prefix: true, fuzzy: 0.2 },
  });
  search.addAll(
    [...jobs.values()].map((j) => ({
      id: j.id,
      title: j.title,
      company: j.company,
      location: j.location,
      summary: j.summary,
      requirements: j.requirements.join('\n'),
      text: markdown.get(`jobs${sep}${j.id}${sep}posting${sep}text.md`) ?? '',
    })),
  );
  lap('index');
  const hits = search.search('data engineer luzern').length;

  const ms = (a, b) => +(t[b] - t[a]).toFixed(1);
  return {
    files: files.length,
    read: wanted.length,
    bytes,
    jobs: jobs.size,
    issues: issues.length,
    hits,
    walk: ms('start', 'walk'),
    readMs: ms('walk', 'read'),
    parse: ms('read', 'parse'),
    validate: ms('parse', 'validate'),
    references: ms('validate', 'references'),
    index: ms('references', 'index'),
    total: ms('start', 'index'),
  };
}

export function summarise(rows) {
  const q = (k, p) => {
    const v = rows.map((r) => r[k]).sort((a, b) => a - b);
    return v[Math.min(v.length - 1, Math.floor(p * v.length))];
  };
  const out = {};
  for (const k of ['walk', 'readMs', 'parse', 'validate', 'references', 'index', 'total']) out[k] = { first: rows[0][k], median: q(k, 0.5), p95: q(k, 0.95), max: q(k, 1) };
  return out;
}

export async function runMany(folder, runs, log = console.log) {
  const rows = [];
  for (let i = 0; i < runs; i++) {
    const r = await openFolder(folder);
    rows.push(r);
    log(JSON.stringify({ run: i + 1, ...r }));
  }
  const s = summarise(rows);
  log(JSON.stringify({ summary: s, runtime: process.versions.electron ? `electron ${process.versions.electron}` : `node ${process.versions.node}`, yaml: process.env.S6_YAML ?? 'yaml' }));
  return s;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runMany(process.argv[2] ?? DEFAULT, Number(process.argv[3] ?? 20));
}
