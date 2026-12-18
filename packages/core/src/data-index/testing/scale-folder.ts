// A fictional data folder at the scale spike S6 measured (docs/milestones.md): 500 jobs with
// about 500 words of posting text each, an evaluation for 90 % of them, 120 companies, 80
// applications and 60 search-run logs. Everything is made up and deterministic.
import fc from 'fast-check';

import { mkdirParent } from '../../platform/platform';
import type { Repository } from '../../repository/repository';
import { DATA_FILES } from '../../schema/files';
import type { Job } from '../../schema/job';
import { arbitraryFor } from '../../schema/testing/arbitrary';
import { postingTextPath } from '../../repository/paths';
import { sampleValue } from '../../schema/testing/sample';

export interface ScaleCounts {
  jobs: number;
  companies: number;
  applications: number;
  runLogs: number;
}

export const S6_SCALE: ScaleCounts = { jobs: 500, companies: 120, applications: 80, runLogs: 60 };

/** A ULID made of a marker letter and a number, so ids are readable in a failing test. */
const ulid = (marker: string, n: number) => `01JF${marker}${String(n).padStart(21, '0')}`;

const TITLES = [
  'Data Engineer',
  'Software Engineer',
  'ML Engineer',
  'Data Analyst',
  'Backend Developer',
];
const CITIES = ['Luzern', 'Zürich', 'Zug', 'Basel', 'Bern'];
const WORDS = (
  'wir suchen eine motivierte person für unser team in der datenplattform du arbeitest mit python ' +
  'sql kafka spark und dbt an pipelines dashboards und modellen we offer flexible hours mentoring ' +
  'and a hybrid workplace in a growing fictional company with friendly colleagues and clear goals'
).split(' ');

/** About `count` words, picked by a fixed sequence. */
function postingText(seed: number, count = 500): string {
  let x = seed + 1;
  const words: string[] = [];
  for (let i = 0; i < count; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    words.push(WORDS[x % WORDS.length] ?? 'team');
  }
  return words.join(' ');
}

function job(n: number, company: string, companyId: string): Job {
  const title = TITLES[n % TITLES.length] ?? 'Engineer';
  const city = CITIES[n % CITIES.length] ?? 'Luzern';
  return {
    id: ulid('J', n),
    sources: [{ kind: 'search', seenAt: '2026-12-01T09:00:00+01:00' }],
    company,
    companyId,
    title: `${title} ${String(n)}`,
    location: city,
    remote: 'hybrid',
    workload: { minPercent: 40, maxPercent: 60 },
    postingLanguage: n % 2 === 0 ? 'de' : 'en',
    postedAt: '2026-11-20',
    postedAtConfidence: 'stated',
    summary: `${title} for a fictional employer in ${city}.`,
    responsibilities: ['Build data pipelines', 'Review code', 'Talk to stakeholders'],
    requirements: ['Python', 'SQL', 'Studying computer science or similar'],
    niceToHave: ['dbt', 'Kafka'],
    requiredDocuments: ['CV', 'Notenauszug'],
    fingerprint: `${company.toLowerCase()}|${title.toLowerCase()}|${city.toLowerCase()}`,
    state: 'new',
  };
}

/** Write the folder through `repository`; posting texts go straight to the folder. */
export async function writeScaleFolder(
  repository: Repository,
  counts: ScaleCounts = S6_SCALE,
): Promise<void> {
  const { folder } = repository;
  await repository.write('profile', {}, sampleValue('profile'));
  await repository.write('criteria', {}, sampleValue('criteria'));

  const companies = Array.from({ length: counts.companies }, (_, n) => ({
    id: ulid('C', n),
    name: `Example Company ${String(n)} AG`,
    aliases: [],
    facts: [],
  }));
  for (const company of companies) {
    await repository.write('company', { 'company-id': company.id }, company);
  }

  const evaluations = fc.sample(arbitraryFor(DATA_FILES.evaluation.schema), {
    numRuns: counts.jobs,
    seed: 6,
  });
  for (let n = 0; n < counts.jobs; n++) {
    const company = companies[n % companies.length];
    if (company === undefined) throw new Error('A scale folder needs at least one company');
    const value = job(n, company.name, company.id);
    const key = { 'job-id': value.id };
    await repository.write('job', key, value);
    if (n % 10 !== 9) await repository.write('evaluation', key, evaluations[n] as never);
    const path = postingTextPath(value.id);
    await mkdirParent(folder, path);
    await folder.writeAtomic(path, postingText(n));
  }

  const applications = fc.sample(arbitraryFor(DATA_FILES.application.schema), {
    numRuns: counts.applications,
    seed: 6,
  });
  for (const [n, sample] of applications.entries()) {
    const id = ulid('A', n);
    await repository.write('application', { 'app-id': id }, {
      ...(sample as object),
      id,
      jobId: ulid('J', n % counts.jobs),
    } as never);
  }

  const runs = fc.sample(arbitraryFor(DATA_FILES['run-log'].schema), {
    numRuns: counts.runLogs,
    seed: 6,
  });
  for (const [n, run] of runs.entries()) {
    const key = {
      'yyyy-mm-dd': `2026-11-${String((n % 28) + 1).padStart(2, '0')}`,
      'run-id': ulid('R', n),
    };
    await repository.write('run-log', key, run as never);
  }
}
