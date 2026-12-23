// Typed reads and writes per data-file kind (spec §4, §5; decision 0031). A write is checked
// against its schema before anything touches the disk; a read is parsed and checked, and fails
// with a RepositoryError that names the file and the fields, never their content.
import type { z } from 'zod';

import { type DataFolder, FileError, mkdirParent, readTextIfExists } from '../platform/platform';
import { DATA_FILES, type DataFileKindName, formatOf } from '../schema/files';
import { jsonText } from '../json';
import { parseYaml, stringifyYaml, updateYaml } from '../yaml';
import { type FileKey, matchPath, pathFor, templateOf } from './paths';

type Schema<K extends DataFileKindName> = (typeof DATA_FILES)[K]['schema'];
type IsLines<K extends DataFileKindName> = (typeof DATA_FILES)[K]['path'] extends `${string}.jsonl`
  ? true
  : false;

type PerFile<K extends DataFileKindName, T> = IsLines<K> extends true ? T[] : T;
/** What a file of this kind holds: one value, or one per line for JSON Lines. */
export type FileValue<K extends DataFileKindName> = PerFile<K, z.output<Schema<K>>>;
/** What a write accepts: the schema's input, before defaults. */
export type FileInput<K extends DataFileKindName> = PerFile<K, z.input<Schema<K>>>;

export interface SchemaIssue {
  /** The field, as keys and list positions. */
  path: PropertyKey[];
  code: string;
  message: string;
}

export type RepositoryErrorCode = 'not-found' | 'parse' | 'schema';

/** A data file that is missing, can't be parsed, or doesn't fit its schema. */
export class RepositoryError extends Error {
  override readonly name = 'RepositoryError';
  /** 1-based line of a parse error, or of the bad entry in a JSON Lines file. */
  readonly line: number | undefined;
  readonly issues: SchemaIssue[];

  constructor(
    readonly code: RepositoryErrorCode,
    readonly path: string,
    { line, issues = [] }: { line?: number | undefined; issues?: SchemaIssue[] } = {},
  ) {
    super(`${code}: ${path}${line === undefined ? '' : `:${String(line)}`}`);
    this.line = line;
    this.issues = issues;
  }
}

export interface Repository {
  readonly folder: DataFolder;
  read<K extends DataFileKindName>(kind: K, key: FileKey<K>): Promise<FileValue<K>>;
  /** Check `value` against the schema, then write it atomically; missing folders are created. */
  write<K extends DataFileKindName>(kind: K, key: FileKey<K>, value: FileInput<K>): Promise<void>;
  /** The keys of the files of this kind that exist, sorted by path. */
  list<K extends DataFileKindName>(kind: K): Promise<FileKey<K>[]>;
}

/** Typed access to the data files of one folder; writes go through `folder`, so a read-only lock holds. */
export function createRepository(folder: DataFolder): Repository {
  return {
    folder,

    async read(kind, key) {
      const path = pathFor(kind, key);
      return decode(kind, path, await readDataText(folder, path));
    },

    async write(kind, key, value) {
      const path = pathFor(kind, key);
      const checked = check(kind, path, value);
      let text: string;
      switch (formatOf(path)) {
        case 'json':
          text = jsonText(checked);
          break;
        case 'jsonl':
          text = (checked as unknown[]).map((line) => `${JSON.stringify(line)}\n`).join('');
          break;
        case 'yaml': {
          const existing = await readText(folder, path);
          text = existing === null ? stringifyYaml(checked) : mergeInto(path, existing, checked);
        }
      }
      await mkdirParent(folder, path);
      await folder.writeAtomic(path, text);
    },

    async list(kind) {
      const { segments } = templateOf(kind);
      // A folder found by listing its parent is known to be a folder; only the top needs a check.
      let paths = (await folder.kindOf('')) === 'directory' ? [''] : [];
      for (const [i, segment] of segments.entries()) {
        const wanted = i === segments.length - 1 ? 'file' : 'directory';
        // Sibling folders are listed in parallel: 500 job folders mean 500 listings.
        const listed = await Promise.all(
          paths.map(async (dir) =>
            (await folder.list(dir))
              .filter((entry) => entry.kind === wanted && segment.test(entry.name))
              .map((entry) => (dir === '' ? entry.name : `${dir}/${entry.name}`)),
          ),
        );
        paths = listed.flat();
      }
      // Every segment matched, so every path has a key.
      return paths.map((path) => matchPath(kind, path) as FileKey<typeof kind>);
    },
  };
}

/** A file's text, or null if missing; bytes that aren't UTF-8 are a parse error. */
export async function readText(folder: DataFolder, path: string): Promise<string | null> {
  try {
    return await readTextIfExists(folder, path);
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-utf8') {
      throw new RepositoryError('parse', path);
    }
    throw error;
  }
}

/**
 * A data file's text for a read. Missing is `not-found`; a folder or symlink at its path can't be
 * read as data, so like bytes that aren't UTF-8 it is a `parse` error (decision 0036).
 */
async function readDataText(folder: DataFolder, path: string): Promise<string> {
  let text: string | null;
  try {
    text = await readText(folder, path);
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-a-file') {
      throw new RepositoryError('parse', path);
    }
    throw error;
  }
  if (text === null) throw new RepositoryError('not-found', path);
  return text;
}

/**
 * The file is checked with the parser reads use, so it fails here exactly when a read would;
 * a failure of the merge itself is a bug, not a parse error.
 */
function mergeInto(path: string, existing: string, value: unknown): string {
  parse(path, () => parseYaml(existing));
  return updateYaml(existing, value);
}

function check(kind: DataFileKindName, path: string, value: unknown): unknown {
  const schema: z.ZodType = DATA_FILES[kind].schema;
  if (formatOf(path) !== 'jsonl') return validate(schema, path, value);
  if (!Array.isArray(value)) throw new RepositoryError('schema', path, { issues: [notALineList] });
  return value.map((line: unknown, i) => validate(schema, path, line, i + 1));
}

const notALineList: SchemaIssue = { path: [], code: 'invalid_type', message: 'Expected a list' };

function validate(schema: z.ZodType, path: string, value: unknown, line?: number): unknown {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issues = result.error.issues.map(({ path, code, message }) => ({ path, code, message }));
  throw new RepositoryError('schema', path, { line, issues });
}

/**
 * Parse and check `text` as the data file at `path` would be read, with the same errors as `read`,
 * without touching the disk: a quarantined copy checked before it goes back (decision 0043).
 */
export function decode<K extends DataFileKindName>(
  kind: K,
  path: string,
  text: string,
): FileValue<K> {
  return decodeWith(DATA_FILES[kind].schema, path, text) as FileValue<K>;
}

function decodeWith(schema: z.ZodType, path: string, text: string): unknown {
  const format = formatOf(path);
  if (format !== 'jsonl') {
    const parser = format === 'yaml' ? parseYaml : (t: string): unknown => JSON.parse(t);
    return validate(
      schema,
      path,
      parse(path, () => parser(text)),
    );
  }
  return text.split('\n').flatMap((line, i) => {
    if (line.trim() === '') return [];
    const value = parse(path, () => JSON.parse(line) as unknown, i + 1);
    return [validate(schema, path, value, i + 1)];
  });
}

/**
 * Read a data file and check it against `schema` instead of its kind's, with the same errors as
 * `read`: the manifest's loose head before a migration (decision 0034).
 */
export async function readWith(
  folder: DataFolder,
  path: string,
  schema: z.ZodType,
): Promise<unknown> {
  return decodeWith(schema, path, await readDataText(folder, path));
}

/** Run a parser; its error (which may quote the file) is reduced to the line it names. */
function parse(path: string, run: () => unknown, line?: number): unknown {
  try {
    return run();
  } catch (cause) {
    throw new RepositoryError('parse', path, { line: line ?? lineOf(cause) });
  }
}

/** The 1-based line js-yaml or yaml reports, if any. */
function lineOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const mark = (error as { mark?: { line?: unknown } }).mark;
  if (typeof mark?.line === 'number') return mark.line + 1;
  const linePos = (error as { linePos?: [{ line?: unknown }] }).linePos;
  return typeof linePos?.[0]?.line === 'number' ? linePos[0].line : undefined;
}
