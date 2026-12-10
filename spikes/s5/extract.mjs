// Spike S5: main-text extraction on linkedom, Readability vs Defuddle, plus the JSON-LD
// `JobPosting` hit rate, over captures saved by capture.mjs (outside the repository).
// Prints and saves only counts, rates and timings: never posting text, titles or employers.
//
//   node extract.mjs <capturesDir>
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import { Readability } from '@mozilla/readability';
import { Defuddle } from 'defuddle/node';
import { parseHTML } from 'linkedom';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node extract.mjs <capturesDir>');

const norm = (s) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const words = (s) => norm(s).split(' ').filter(Boolean).length;
const stripTags = (html) => (html ?? '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');

// JSON-LD: any JobPosting, also inside arrays and @graph.
function findJobPostings(document) {
  const found = [];
  let invalid = 0;
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    const type = node['@type'];
    if (type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'))) found.push(node);
    if (node['@graph']) visit(node['@graph']);
  };
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(script.textContent));
    } catch {
      invalid++;
    }
  }
  return { found, invalid };
}

// Reference words: the visible body text from the same capture, to say how much of the page each
// extractor kept, and the JSON-LD title (when there is one) to check the extractor found the posting.
function fieldsOf(jp) {
  return {
    title: !!jp.title,
    description: !!jp.description,
    datePosted: !!jp.datePosted,
    validThrough: !!jp.validThrough,
    hiringOrganization: !!(jp.hiringOrganization?.name ?? jp.hiringOrganization),
    jobLocation: !!jp.jobLocation,
    employmentType: !!jp.employmentType,
    baseSalary: !!jp.baseSalary,
    jobLocationType: !!jp.jobLocationType,
    workHours: !!jp.workHours,
    descriptionWords: words(stripTags(jp.description)),
  };
}

const rows = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith('.html')).sort()) {
  const n = file.slice(0, -5);
  const meta = JSON.parse(readFileSync(path.join(dir, `${n}.json`), 'utf8'));
  const url = readFileSync(path.join(dir, `${n}.url`), 'utf8').trim();
  const html = readFileSync(path.join(dir, file), 'utf8');
  const row = { n, category: meta.category, htmlBytes: html.length };

  let started = performance.now();
  const { document } = parseHTML(html);
  row.parseMs = Math.round(performance.now() - started);

  const { found, invalid } = findJobPostings(document);
  row.jsonLd = found.length > 0;
  row.jsonLdInvalidBlocks = invalid;
  const jp = found[0];
  if (jp) row.jsonLdFields = fieldsOf(jp);
  const refTitle = norm(jp?.title);

  // Readability mutates the document, so each extractor gets its own parse.
  try {
    started = performance.now();
    const doc = parseHTML(html).document;
    const article = new Readability(doc).parse();
    row.readability = {
      ms: Math.round(performance.now() - started),
      ok: !!article && words(article.textContent) >= 80,
      words: words(article?.textContent),
      titleHasPosting: refTitle ? norm(article?.title).includes(refTitle.slice(0, 25)) : null,
      textHasPostingTitle: refTitle ? norm(article?.textContent).includes(refTitle.slice(0, 25)) : null,
    };
  } catch (error) {
    row.readability = { ok: false, error: error.name };
  }

  try {
    started = performance.now();
    const doc = parseHTML(html).document;
    const result = await Defuddle(doc, url, { markdown: false });
    const text = stripTags(result.content);
    row.defuddle = {
      ms: Math.round(performance.now() - started),
      ok: words(text) >= 80,
      words: words(text),
      titleHasPosting: refTitle ? norm(result.title).includes(refTitle.slice(0, 25)) : null,
      textHasPostingTitle: refTitle ? norm(text).includes(refTitle.slice(0, 25)) : null,
    };
  } catch (error) {
    row.defuddle = { ok: false, error: error.name };
  }

  row.jsonLdDescriptionWords = jp ? row.jsonLdFields.descriptionWords : null;
  rows.push(row);
}

// Summary per extractor and per category.
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)} %` : '–');
const median = (xs) => {
  const s = xs.filter((x) => x != null).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const summary = { pages: rows.length, jsonLdJobPosting: pct(rows.filter((r) => r.jsonLd).length, rows.length) };
for (const ex of ['readability', 'defuddle']) {
  const withRef = rows.filter((r) => r.jsonLd && r[ex]?.textHasPostingTitle != null);
  summary[ex] = {
    ok: `${rows.filter((r) => r[ex]?.ok).length}/${rows.length}`,
    errors: rows.filter((r) => r[ex]?.error).length,
    medianMs: median(rows.map((r) => r[ex]?.ms)),
    medianWords: median(rows.map((r) => r[ex]?.words)),
    // The posting's JSON-LD title appears in the extractor's title or text.
    titleFoundWhereJsonLd: `${withRef.filter((r) => r[ex].textHasPostingTitle || r[ex].titleHasPosting).length}/${withRef.length}`,
    // Extracted words vs. the JSON-LD description (the employer's own posting text): ≥ 70 % kept?
    keepsJsonLdDescription: `${rows.filter((r) => r.jsonLd && r[ex]?.words >= 0.7 * r.jsonLdDescriptionWords).length}/${rows.filter((r) => r.jsonLd).length}`,
  };
}
summary.medianParseMs = median(rows.map((r) => r.parseMs));
summary.byCategory = {};
for (const r of rows) {
  const c = (summary.byCategory[r.category] ??= { pages: 0, jsonLd: 0, readabilityOk: 0, defuddleOk: 0, jsonLdFields: {} });
  c.pages++;
  c.jsonLd += Number(r.jsonLd);
  c.readabilityOk += Number(!!r.readability?.ok);
  c.defuddleOk += Number(!!r.defuddle?.ok);
  for (const [k, v] of Object.entries(r.jsonLdFields ?? {})) if (v === true) c.jsonLdFields[k] = (c.jsonLdFields[k] ?? 0) + 1;
}

console.log(JSON.stringify(summary, null, 2));
mkdirSync(new URL('results/', import.meta.url), { recursive: true });
writeFileSync(new URL('results/extract.json', import.meta.url), JSON.stringify({ summary, rows }, null, 2));
