// Typed paths from the DATA_FILES templates: `jobs/<job-id>/job.yaml` takes `{ 'job-id': … }`.
// Every placeholder has a pattern, so a key can't carry a slash, ".." or anything else that would
// lead to another file.
import { DATA_FILES, type DataFileKindName } from '../schema/files';

type Placeholders<S extends string> = S extends `${string}<${infer P}>${infer Rest}`
  ? P | Placeholders<Rest>
  : never;

/** The key that names one file of a kind; `{}` for a kind with one file per folder. */
export type FileKey<K extends DataFileKindName> = Record<
  Placeholders<(typeof DATA_FILES)[K]['path']>,
  string
>;

const ULID = '[0-7][0-9A-HJKMNP-TV-Z]{25}';
const MONTH = '\\d{4}-(?:0[1-9]|1[0-2])';
const DAY = `${MONTH}-(?:0[1-9]|[12]\\d|3[01])`;

function patternOf(placeholder: string): string {
  if (placeholder === 'yyyy-mm-dd') return DAY;
  if (placeholder === 'yyyy-mm') return MONTH;
  if (placeholder.endsWith('-id')) return ULID;
  throw new Error(`No pattern for <${placeholder}>`);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface Template {
  /** The placeholder names, in the order of the regex's groups. */
  names: string[];
  regex: RegExp;
  /** One regex per path segment, for walking folders. */
  segments: RegExp[];
}

/** A regex source for a template part; each placeholder becomes a group. */
const sourceOf = (part: string) =>
  part
    .split(/(<[^>]+>)/)
    .map((piece) => {
      const name = /^<([^>]+)>$/.exec(piece)?.[1];
      return name === undefined ? escape(piece) : `(${patternOf(name)})`;
    })
    .join('');

const TEMPLATES = Object.fromEntries(
  Object.entries(DATA_FILES).map(([kind, { path }]) => [
    kind,
    {
      names: [...path.matchAll(/<([^>]+)>/g)].map(([, name]) => name),
      regex: new RegExp(`^${sourceOf(path)}$`),
      segments: path.split('/').map((part) => new RegExp(`^${sourceOf(part)}$`)),
    },
  ]),
) as Record<DataFileKindName, Template>;

export const templateOf = (kind: DataFileKindName): Template => TEMPLATES[kind];

/** The data-folder path of one file. Throws if a key part doesn't fit its placeholder. */
export function pathFor<K extends DataFileKindName>(kind: K, key: FileKey<K>): string {
  const parts = key as Record<string, string>;
  return DATA_FILES[kind].path.replace(/<([^>]+)>/g, (_, name: string) => {
    const part = parts[name];
    if (typeof part !== 'string' || !new RegExp(`^${patternOf(name)}$`).test(part)) {
      throw new Error(`Invalid <${name}> for ${kind}`);
    }
    return part;
  });
}

/** The key of a path of this kind, or null if the path has another shape. */
export function matchPath<K extends DataFileKindName>(kind: K, path: string): FileKey<K> | null {
  const { names, regex } = templateOf(kind);
  const match = regex.exec(path);
  if (!match) return null;
  return Object.fromEntries(names.map((name, i) => [name, match[i + 1]])) as FileKey<K>;
}
