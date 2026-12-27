// Typed paths from the DATA_FILES templates: `jobs/<job-id>/job.yaml` takes `{ 'job-id': … }`.
// Every placeholder has a pattern, so a key can't carry a slash, ".." or anything else that would
// lead to another file.
import { DATA_FILES, type DataFileKindName } from '../schema/files';
import { MONTH_PATTERN, ULID_PATTERN } from '../schema/shared';

type Placeholders<S extends string> = S extends `${string}<${infer P}>${infer Rest}`
  ? P | Placeholders<Rest>
  : never;

/** The key that names one file of a kind; `{}` for a kind with one file per folder. */
export type FileKey<K extends DataFileKindName> = Record<
  Placeholders<(typeof DATA_FILES)[K]['path']>,
  string
>;

const DAY_PATTERN = `${MONTH_PATTERN}-(0[1-9]|[12]\\d|3[01])`;

function patternOf(placeholder: string): string {
  if (placeholder === 'yyyy-mm-dd') return DAY_PATTERN;
  if (placeholder === 'yyyy-mm') return MONTH_PATTERN;
  if (placeholder.endsWith('-id')) return ULID_PATTERN;
  throw new Error(`No pattern for <${placeholder}>`);
}

/** One whole-string regex per placeholder, for checking key parts. */
const partRegex = (placeholder: string) => new RegExp(`^(?:${patternOf(placeholder)})$`);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface Template {
  /** The placeholder names, in path order; `regex` has a named group `p<i>` for each. */
  names: string[];
  /** A check per placeholder name. */
  parts: Map<string, RegExp>;
  regex: RegExp;
  /** One regex per path segment, for walking folders. */
  segments: RegExp[];
}

/**
 * A regex source for a template part. Each placeholder becomes a named group `p<i>`, counted
 * from `first`, so the patterns' own groups don't shift the numbering.
 */
function sourceOf(part: string, first = 0): string {
  let i = first;
  return part
    .split(/(<[^>]+>)/)
    .map((piece) => {
      const name = /^<([^>]+)>$/.exec(piece)?.[1];
      return name === undefined ? escape(piece) : `(?<p${String(i++)}>${patternOf(name)})`;
    })
    .join('');
}

const TEMPLATES = Object.fromEntries(
  Object.entries(DATA_FILES).map(([kind, { path }]) => {
    const names = [...path.matchAll(/<([^>]+)>/g)].map(([, name]) => name ?? '');
    return [
      kind,
      {
        names,
        parts: new Map(names.map((name) => [name, partRegex(name)])),
        regex: new RegExp(`^${sourceOf(path)}$`),
        segments: path.split('/').map((part) => new RegExp(`^${sourceOf(part)}$`)),
      },
    ];
  }),
) as Record<DataFileKindName, Template>;

export const templateOf = (kind: DataFileKindName): Template => TEMPLATES[kind];

/** The data-folder path of one file. Throws if a key part doesn't fit its placeholder. */
export function pathFor<K extends DataFileKindName>(kind: K, key: FileKey<K>): string {
  const parts = key as Record<string, string>;
  const checks = TEMPLATES[kind].parts;
  return DATA_FILES[kind].path.replace(/<([^>]+)>/g, (_, name: string) => {
    const part = parts[name];
    if (typeof part !== 'string' || !checks.get(name)?.test(part)) {
      throw new Error(`Invalid <${name}> for ${kind}`);
    }
    return part;
  });
}

const KINDS = Object.keys(DATA_FILES) as DataFileKindName[];

/** The data-file kind a path has, or null for any other path (a posting text included). */
export function dataKindOf(path: string): DataFileKindName | null {
  return KINDS.find((kind) => templateOf(kind).regex.test(path)) ?? null;
}

/** The key of a path of this kind, or null if the path has another shape. */
export function matchPath<K extends DataFileKindName>(kind: K, path: string): FileKey<K> | null {
  const { names, regex } = templateOf(kind);
  const match = regex.exec(path);
  if (!match) return null;
  return Object.fromEntries(
    names.map((name, i) => [name, match.groups?.[`p${String(i)}`]]),
  ) as FileKey<K>;
}

/**
 * `jobs/<job-id>/posting/text.md`, a job's posting text (spec §4). It is Markdown, not a data
 * file, so it has no kind; the id is checked as for the job.
 */
export function postingTextPath(jobId: string): string {
  return pathFor('job', { 'job-id': jobId }).replace(/job\.yaml$/, 'posting/text.md');
}

const POSTING_TEXT = new RegExp(`^jobs/(${ULID_PATTERN})/posting/text\\.md$`);

/** One regex per segment of a posting-text path, like a template's `segments`. */
export const POSTING_TEXT_SEGMENTS: readonly RegExp[] = [
  ...templateOf('job').segments.slice(0, -1),
  /^posting$/,
  /^text\.md$/,
];

/** The job id of a posting-text path ({@link postingTextPath}), or null for any other path. */
export function matchPostingTextPath(path: string): string | null {
  return POSTING_TEXT.exec(path)?.[1] ?? null;
}

/**
 * The person's tone notes and sample letters (spec §6). Markdown, not a data file, so it has no kind.
 */
export const WRITING_STYLE_PATH = 'profile/writing-style.md';

/** A file sent with a submission, `applications/<id>/snapshots/<submission-id>/<file>` (spec §9). */
export function snapshotPath(appId: string, submissionId: string, file: string): string {
  const dir = pathFor('application', { 'app-id': appId }).replace(
    /application\.yaml$/,
    'snapshots',
  );
  return `${dir}/${submissionId}/${file}`;
}
