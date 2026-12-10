// Spike S6 (M0.17): write a Jane Doe data folder scaled to 500 jobs, shaped like spec §4/§5.
// All content is synthetic and fictional (fictional employers, example.com, +44 7700 900xxx).
// Deterministic: the same seed gives the same folder.
//
//   node generate.mjs [outDir] [jobs]
//   default outDir: ~/.cache/career-aid-spikes/s6/jane-doe-500, default jobs: 500

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { stringify } from 'yaml';

const OUT = process.argv[2] ?? join(homedir(), '.cache/career-aid-spikes/s6/jane-doe-500');
const JOBS = Number(process.argv[3] ?? 500);
const COMPANIES = Math.max(10, Math.round(JOBS * 0.24));
const APPLICATIONS = Math.round(JOBS * 0.16);
const RUNS = 60;

// --- deterministic helpers ------------------------------------------------
let seed = 0x5eed;
const rand = () => {
  // mulberry32
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = (a) => a[Math.floor(rand() * a.length)];
const some = (a, lo, hi) => Array.from({ length: int(lo, hi) }, () => pick(a));
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let clock = Date.parse('2026-09-01T08:00:00Z');
const ulid = () => {
  clock += int(1000, 600000);
  let t = clock;
  let s = '';
  for (let i = 0; i < 10; i++) {
    s = B32[t % 32] + s;
    t = Math.floor(t / 32);
  }
  for (let i = 0; i < 16; i++) s += B32[int(0, 31)];
  return s;
};
const iso = (ms) => new Date(ms).toISOString().replace('Z', '+01:00').replace(/\.\d{3}/, '');
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const at = () => Date.parse('2026-09-01T08:00:00Z') + int(0, 100) * 86400000 + int(0, 86399) * 1000;

const write = async (rel, body) => {
  const p = join(OUT, rel);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, body);
};
const yml = (o) => stringify(o, { lineWidth: 100 });

// --- vocab ----------------------------------------------------------------
const PREFIX = ['Alpen', 'Pilatus', 'Reuss', 'Seetal', 'Rigi', 'Emmen', 'Kriens', 'Horw', 'Sursee', 'Zug', 'Brünig', 'Entlebuch', 'Napf', 'Titlis'];
const SUFFIX = ['Data', 'Analytics', 'Software', 'Systems', 'Labs', 'Digital', 'Cloud', 'Logistik', 'Versicherung', 'Energie', 'Medtech', 'Bank'];
const FORM = ['AG', 'GmbH', 'SA', 'Genossenschaft'];
const CITIES = ['Luzern', 'Zug', 'Zürich', 'Baar', 'Kriens', 'Emmen', 'Sursee', 'Aarau', 'Olten', 'Bern', 'Basel', 'Rotkreuz'];
const ROLES = ['Software Engineer', 'Data Engineer', 'Data Scientist', 'ML Engineer', 'Full-Stack Developer', 'Backend Developer', 'Frontend Developer', 'BI Analyst', 'DevOps Engineer', 'QA Engineer'];
const ROLE_DE = ['Werkstudent', 'Praktikant', 'Junior', 'Studentische Mitarbeiterin', 'Trainee'];
const TECH = ['python', 'typescript', 'react', 'sql', 'postgres', 'kubernetes', 'docker', 'aws', 'azure', 'spark', 'pandas', 'pytorch', 'java', 'kotlin', 'go', 'rust', 'terraform', 'airflow', 'dbt', 'power-bi', 'tableau', 'git', 'linux', 'graphql'];
const WORDS = (
  'Wir suchen eine motivierte Person für unser Team in einem dynamischen Umfeld mit spannenden Projekten ' +
  'Du arbeitest eng mit Fachbereichen zusammen und entwickelst Lösungen für komplexe Fragestellungen ' +
  'We are looking for a curious student who enjoys building reliable software and learning from experienced colleagues ' +
  'You will design data pipelines dashboards and services that our customers use every day across Switzerland ' +
  'Flexible working hours modern infrastructure and a friendly team are part of what we offer ' +
  'Kenntnisse in Statistik Datenbanken und Cloud Technologien sind von Vorteil Deutsch und Englisch fliessend'
).split(' ');
const sentence = () => {
  const w = some(WORDS, 8, 18).join(' ');
  return w[0].toUpperCase() + w.slice(1) + '.';
};
const paragraph = (lo, hi) => Array.from({ length: int(lo, hi) }, sentence).join(' ');
const t = (en, de) => (rand() < 0.5 ? { en } : { en, de: de ?? en });

// --- manifest, profile, criteria -------------------------------------------
const stamp = iso(Date.parse('2026-09-01T08:00:00Z'));
async function main() {
  await rm(OUT, { recursive: true, force: true });
  for (const d of ['cv/themes', 'cv/templates', 'cv/variants', 'letters', 'documents', 'searches/runs', 'skills', 'usage'])
    await mkdir(join(OUT, d), { recursive: true });

  await write(
    'career-aid.json',
    JSON.stringify(
      {
        app: 'career-aid',
        schemaVersion: 1,
        createdAt: stamp,
        createdWithAppVersion: '0.1.0',
        profileName: 'Jane Doe (S6, 500 jobs)',
        defaultDocumentLanguage: 'de',
        locale: 'de-CH',
        defaultThemeId: ulid(),
      },
      null,
      2,
    ) + '\n',
  );

  const prov = () => ({ source: 'manual', verified: true, verifiedAt: stamp });
  const bullets = () => Array.from({ length: int(2, 5) }, () => ({ id: ulid(), text: t(sentence()), tags: some(TECH, 1, 3) }));
  const profileItemIds = [];
  const exp = (org) => {
    const id = ulid();
    profileItemIds.push(id);
    return { id, ...prov(), organisation: org, role: t(pick(ROLES)), location: pick(CITIES), start: '2024-02', end: '2025-08', employmentType: 'working-student', workloadPercent: 40, bullets: bullets(), tags: some(TECH, 2, 5), visibility: ['cv'] };
  };
  const profile = {
    schemaVersion: 1,
    person: { firstName: 'Jane', lastName: 'Doe', email: 'jane.doe@example.com', phone: '+44 7700 900123', address: { city: 'Luzern', country: 'CH' } },
    headlines: [{ id: ulid(), text: { en: 'MSc Computer Science student', de: 'MSc-Studentin Informatik' }, tags: ['software'] }],
    summaries: [{ id: ulid(), text: t(paragraph(2, 3)), tags: ['software'] }],
    links: [{ id: ulid(), kind: 'github', label: { en: 'GitHub' }, url: 'https://example.com/jane', visibility: ['cv'] }],
    experience: Array.from({ length: 4 }, (_, i) => exp(`Fictional Employer ${i + 1} AG`)),
    education: [
      { id: ulid(), ...prov(), institution: 'Hochschule Seetal (fictional)', degree: { en: 'MSc' }, field: { en: 'Computer Science' }, start: '2025-09', expectedEnd: '2027-08', courses: Array.from({ length: 12 }, () => ({ id: ulid(), name: t(pick(ROLES)), credits: 6, tags: some(TECH, 1, 2) })), bullets: bullets(), tags: ['cs'], visibility: ['cv'] },
    ],
    projects: Array.from({ length: 6 }, (_, i) => {
      const id = ulid();
      profileItemIds.push(id);
      return { id, ...prov(), name: `Project ${i + 1}`, description: t(paragraph(1, 2)), bullets: bullets(), tech: some(TECH, 2, 4), tags: some(TECH, 1, 3), visibility: ['cv'] };
    }),
    skills: TECH.map((name) => ({ id: ulid(), ...prov(), name, category: 'tool', level: int(1, 5), evidence: [pick(profileItemIds)], tags: [name] })),
    languages: [
      { id: ulid(), language: 'de', level: 'native' },
      { id: ulid(), language: 'en', level: 'C1' },
    ],
    certificates: [],
    awards: [],
    volunteering: [],
    publications: [],
    references: [],
    interests: [{ id: ulid(), text: { en: 'Hiking' } }],
  };
  await write('profile/profile.yaml', yml(profile));
  await write(
    'profile/criteria.yaml',
    yml({
      roles: ROLES.slice(0, 6),
      keywords: TECH.slice(0, 8),
      excludeKeywords: ['sales'],
      seniority: ['student', 'intern'],
      workload: { minPercent: 40, maxPercent: 60, strongFitMaxPercent: 80 },
      location: { origin: 'Luzern', maxCommuteMinutes: 60, transport: 'public', remote: 'hybrid-ok' },
      languagesSpoken: ['de', 'en'],
      industries: { prefer: [], avoid: [] },
      companies: { prefer: [], avoid: [] },
      freeText: paragraph(2, 3),
      weights: { skills: 30, interest: 20, growth: 20, commute: 15, culture: 15 },
    }),
  );
  await write('profile/writing-style.md', `# Writing style\n\n${paragraph(4, 6)}\n`);

  // --- companies ----------------------------------------------------------
  const companies = [];
  const names = new Set();
  while (companies.length < COMPANIES) {
    const name = `${pick(PREFIX)} ${pick(SUFFIX)} ${pick(FORM)}`;
    if (names.has(name)) continue;
    names.add(name);
    const id = ulid();
    companies.push({ id, name });
    await write(
      `companies/${id}/company.yaml`,
      yml({
        id,
        name,
        aliases: [],
        website: `https://${name.split(' ')[0].toLowerCase()}.example.com`,
        facts: [
          { field: 'size', value: pick(['10–50 employees', '50–200 employees', '200–1000 employees']), source: { kind: 'posting', retrievedAt: iso(at()) } },
          { field: 'headquarters', value: pick(CITIES), source: { kind: 'posting', retrievedAt: iso(at()) } },
          { field: 'summary', value: sentence(), source: { kind: 'posting', retrievedAt: iso(at()) } },
        ],
      }),
    );
  }

  // --- jobs + evaluations + posting text ---------------------------------
  const jobs = [];
  const runIds = Array.from({ length: RUNS }, ulid);
  for (let i = 0; i < JOBS; i++) {
    const id = ulid();
    const c = pick(companies);
    const reqs = Array.from({ length: int(4, 9) }, sentence);
    const state = i < APPLICATIONS ? 'applying' : pick(['new', 'new', 'seen', 'seen', 'saved', 'dismissed', 'dismissed', 'dismissed']);
    const seen = at();
    const job = {
      id,
      sources: [{ kind: pick(['scheduled', 'search', 'link', 'watchlist']), url: `https://jobs.example.com/${id.toLowerCase()}`, site: 'jobs.example.com', seenAt: iso(seen), runId: pick(runIds) }],
      company: c.name,
      companyId: c.id,
      title: `${pick(ROLE_DE)} ${pick(ROLES)} (${pick(['40%', '40–60%', '50%', '60%', '80%'])})`,
      location: pick(CITIES),
      remote: pick(['onsite', 'hybrid', 'remote']),
      workload: { minPercent: 40, maxPercent: pick([50, 60, 80]) },
      seniority: 'student',
      employmentType: 'working-student',
      postingLanguage: pick(['de', 'de', 'en']),
      postedAt: day(seen - int(0, 20) * 86400000),
      postedAtConfidence: pick(['stated', 'inferred', 'unknown']),
      deadline: day(seen + int(10, 40) * 86400000),
      summary: paragraph(2, 3),
      responsibilities: Array.from({ length: int(3, 7) }, sentence),
      requirements: reqs,
      niceToHave: Array.from({ length: int(1, 4) }, sentence),
      requiredDocuments: some(['CV', 'Motivationsschreiben', 'Notenauszug', 'Arbeitszeugnisse'], 1, 3),
      applyUrl: `https://jobs.example.com/${id.toLowerCase()}/apply`,
      fingerprint: id.slice(10).toLowerCase(),
      state,
      ...(state === 'dismissed' ? { dismissal: { reason: pick(['workload', 'location', 'not-interested']), at: iso(seen + 3600000) } } : {}),
    };
    jobs.push(job);
    await write(`jobs/${id}/job.yaml`, yml(job));
    await write(`jobs/${id}/posting/text.md`, `# ${job.title}\n\n${c.name}, ${job.location}\n\n` + Array.from({ length: int(5, 9) }, () => paragraph(3, 6)).join('\n\n') + '\n');
    if (rand() < 0.9) {
      const fit = int(20, 95);
      await write(
        `jobs/${id}/evaluation.yaml`,
        yml({
          createdAt: iso(seen + 7200000),
          skill: 'job-evaluate',
          skillVersion: '1',
          model: 'ollama:gemma4:e4b',
          profileHash: 'sha256-' + 'a'.repeat(16),
          criteriaHash: 'sha256-' + 'b'.repeat(16),
          hardFilters: ['workload', 'location', 'language'].map((criterion) => ({ criterion, result: pick(['pass', 'pass', 'unknown']), detail: sentence() })),
          soft: ['skills', 'interest', 'growth', 'commute', 'culture'].map((dimension) => ({ dimension, score: int(10, 100), rationale: sentence(), evidence: [{ profileItemId: pick(profileItemIds) }, { postingQuote: sentence() }] })),
          fitScore: fit,
          fitLabel: fit > 80 ? 'strong' : fit > 60 ? 'good' : fit > 40 ? 'partial' : 'weak',
          pros: Array.from({ length: 3 }, sentence),
          cons: Array.from({ length: 2 }, sentence),
          gaps: [{ requirement: reqs[0], suggestion: sentence() }],
          coverage: reqs.map((requirement) => ({ requirement, layer: pick(['required', 'preferred']), status: pick(['covered', 'partly', 'missing']), evidence: [{ profileItemId: pick(profileItemIds) }] })),
        }),
      );
    }
  }

  // --- applications -------------------------------------------------------
  for (let i = 0; i < APPLICATIONS; i++) {
    const id = ulid();
    const job = jobs[i];
    const created = Date.parse(job.sources[0].seenAt) + 86400000;
    await write(
      `applications/${id}/application.yaml`,
      yml({
        id,
        jobId: job.id,
        createdAt: iso(created),
        status: pick(['drafting', 'submitted', 'interviewing', 'rejected', 'offer']),
        statusHistory: [
          { status: 'drafting', at: iso(created) },
          { status: 'submitted', at: iso(created + 3 * 86400000) },
        ],
        checklist: ['cv', 'letter', 'transcript'].map((kind) => ({ id: ulid(), label: kind, kind, origin: 'posting', required: true, state: pick(['ready', 'missing', 'available']), matchedDocumentIds: [], matchedProfileItemIds: [] })),
        letterIds: [],
        submissions: [],
        rounds: Array.from({ length: int(1, 4) }, (_, order) => ({ id: ulid(), order, kind: pick(['screening', 'technical', 'on-site', 'final']), name: `Round ${order + 1}`, state: pick(['passed', 'scheduled', 'unknown']), interviewerContactIds: [] })),
        processKnown: rand() < 0.3,
        contacts: [],
        reminders: [],
        notes: paragraph(1, 3),
      }),
    );
  }

  // --- search runs and usage log -----------------------------------------
  for (const runId of runIds) {
    const started = at();
    await write(`searches/runs/${day(started)}-${runId}.yaml`, yml({ id: runId, startedAt: iso(started), finishedAt: iso(started + 90000), source: 'searxng', query: `${pick(ROLES)} ${pick(CITIES)}`, found: int(0, 40), added: int(0, 10) }));
  }
  for (const month of ['2026-09', '2026-10', '2026-11', '2026-12']) {
    const lines = Array.from({ length: 300 }, () => JSON.stringify({ at: iso(at()), skill: pick(['job-extract', 'job-evaluate', 'letter-write']), provider: 'ollama', model: 'gemma4:e4b', inputTokens: int(800, 6000), outputTokens: int(100, 1500), costUsd: 0 }));
    await write(`usage/${month}.jsonl`, lines.join('\n') + '\n');
  }
  console.log(JSON.stringify({ out: OUT, jobs: JOBS, companies: COMPANIES, applications: APPLICATIONS, runs: RUNS }));
}

await main();
