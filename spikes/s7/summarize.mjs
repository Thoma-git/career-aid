// Summarise results/*.json per model and task (latest file per model).
import { readdirSync, readFileSync } from 'node:fs';
const files = readdirSync(new URL('results/', import.meta.url)).filter((f) => f.startsWith('s7-') && f.endsWith('.json')).sort();
const latest = {};
for (const f of files) {
  const r = JSON.parse(readFileSync(new URL(`results/${f}`, import.meta.url)));
  const key = r.variant ? `${r.model} (${r.variant})` : r.model;
  latest[key] ??= { ...r, tasks: {} };
  for (const [t, rows] of Object.entries(r.tasks)) latest[key].tasks[t] = rows;
}
const med = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
for (const [model, r] of Object.entries(latest)) {
  console.log(`\n## ${model} — ${r.memoryGB} GB, load ${r.loadSeconds}s`);
  for (const [t, rows] of Object.entries(r.tasks)) {
    const valid = `${rows.filter((x) => x.valid).length}/${rows.length}`;
    const secs = med(rows.map((x) => x.metrics.seconds));
    const tps = med(rows.map((x) => x.metrics.outputTokPerS));
    const trunc = rows.filter((x) => x.metrics.truncated).length;
    let q = '';
    if (t === 'profile' || t === 'job') {
      const ok = rows.reduce((s, x) => s + x.score.ok, 0), tot = rows.reduce((s, x) => s + x.score.total, 0);
      const by = {};
      for (const x of rows) (by[x.id] ??= []).push(x.score.rate);
      q = `fields ${pct(ok, tot)} % (min ${Math.min(...rows.map((x) => x.score.rate))} %) ` + Object.entries(by).map(([k, v]) => `${k}: ${v.join('/')}`).join(', ');
      if (t === 'profile') q += `, extra ${rows.map((x) => x.score.extraEntries).join('/')}`;
    }
    if (t === 'evaluate') {
      const f = rows.reduce((s, x) => s + x.score.filtersOk, 0), ft = rows.reduce((s, x) => s + x.score.filtersTotal, 0);
      const e = rows.reduce((s, x) => s + x.score.evidenceOk, 0), et = rows.reduce((s, x) => s + x.score.evidence, 0);
      const runs = [...new Set(rows.map((x) => x.run))];
      const rank = runs.map((n) => rows.find((x) => x.run === n).rankingOk);
      const fits = {};
      for (const x of rows) (fits[x.id] ??= []).push(x.score.fitScore);
      q = `filters ${f}/${ft}, ranking ${rank.join('/')}, evidence ${pct(e, et)} %, falseCovered ${rows.reduce((s, x) => s + x.score.falseCovered.length, 0)}, fit ${Object.entries(fits).map(([k, v]) => `${k.slice(0, 2)} ${v.join('/')}`).join(' ')}`;
      const fails = rows.flatMap((x) => x.score.filters.filter((y) => !y.ok).map((y) => `${x.id.slice(0, 2)}.${y.criterion}=${y.got}`));
      if (fails.length) q += `\n    filter misses: ${fails.join(', ')}`;
    }
    if (t === 'letter') {
      q = rows.map((x) => `${x.id.slice(0, 2)}r${x.run}: ${x.score.words}w ${x.score.language}${x.score.eszett ? ' ß' : ''}${x.score.informal ? ' du' : ''}${x.score.cliches.length ? ` cliché[${x.score.cliches}]` : ''}${x.score.unsupportedNumbers.length ? ` num[${x.score.unsupportedNumbers}]` : ''}${x.score.techNotInProfile.length ? ` tech[${x.score.techNotInProfile}]` : ''}${x.score.unsupportedOrgs.length ? ` org[${x.score.unsupportedOrgs}]` : ''}`).join('; ');
    }
    console.log(`- ${t}: valid ${valid}, median ${secs}s, ${tps} tok/s${trunc ? `, truncated ${trunc}` : ''}\n    ${q}`);
  }
}
