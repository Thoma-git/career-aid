// Typed reads and writes per data-file kind (spec §4, §5; decision 0031). A write is checked
// against its schema before anything touches the disk; a read is parsed and checked, and fails
// with a RepositoryError that names the file and the fields, never their content.
import type { z } from 'zod';

import { type DataFolder, FileError, readTextIfExists } from '../platform/platform';
import { DATA_FILES, type DataFileKindName, formatOf } from '../schema/files';
import { parseYaml, stringifyYaml, updateYaml } from '../yaml';
import { type FileKey, matchPath, pathFor, templateOf } from './paths';

type Schema<K extends DataFileKindName> = (typeof DATA_FILES)[K]['schema'];
type IsLines<K extends DataFileKindName> = (typeof DATA_FILES)[K]['path'] extends `${string}.jsonl`
  ? true
  : false;

/** What a file of this kind holds: one value, or one per line for JSON Lines. */
export type FileValue<K extends DataFileKindName> =
  IsLines<K> extends true ? z.output<Schema<K>>[] : z.output<Schema<K>>;
/** What a write accepts: the schema's input, before defaults. */
export type FileInput<K extends DataFileKindName> =
  IsLines<K> extends true ? z.input<Schema<K>>[] : z.input<Schema<K>>;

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

  constructor(
    readonly code: RepositoryErrorCode,
    readonly path: string,
    readonly details: {
      /** 1-based line of a parse error, or of the bad entry in a JSON Lines file. */
      line?: number | undefined;
      issues?: SchemaIssue[];
    } = {},
  ) {
    super(`${code}: ${path}${details.line === undefined ? '' : `:${String(details.line)}`}`);
  }

  get line(): number | undefined {
    return this.details.line;
  }

  get issues(): SchemaIssue[] {
    return this.details.issues ?? [];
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
      const text = await readText(folder, path);
      if (text === null) throw new RepositoryError('not-found', path);
      return decode(kind, path, text);
    },

    async write(kind, key, value) {
      const path = pathFor(kind, key);
      const checked = check(kind, path, value);
      let text: string;
      switch (formatOf(path)) {
        case 'json':
          text = `${JSON.stringify(checked, null, 2)}\n`;
          break;
        case 'jsonl':
          text = (checked as unknown[]).map((line) => `${JSON.stringify(line)}\n`).join('');
          break;
        case 'yaml': {
          const existing = await readText(folder, path);
          text = existing === null ? stringifyYaml(checked) : mergeInto(path, existing, checked);
        }
      }
      if (path.includes('/')) await folder.mkdir(path.slice(0, path.lastIndexOf('/')));
      await folder.writeAtomic(path, text);
    },

    async list(kind) {
      const { segments } = templateOf(kind);
      let dirs = [''];
      for (const [i, segment] of segments.entries()) {
        const last = i === segments.length - 1;
        const next: string[] = [];
        for (const dir of dirs) {
          if ((await folder.kindOf(dir)) !== 'directory') continue;
          for (const entry of await folder.list(dir)) {
            if (entry.kind !== (last ? 'file' : 'directory') || !segment.test(entry.name)) continue;
            next.push(dir === '' ? entry.name : `${dir}/${entry.name}`);
          }
        }
        dirs = next;
      }
      return dirs.flatMap((path) => matchPath(kind, path) ?? []);
    },
  };
}

/** A file's text, or null if missing; bytes that aren't UTF-8 are a parse error. */
async function readText(folder: DataFolder, path: string): Promise<string | null> {
  try {
    return await readTextIfExists(folder, path);
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-utf8') {
      throw new RepositoryError('parse', path);
    }
    throw error;
  }
}

/** Only a file that fails to parse is a parse error; a failure of the merge itself is a bug. */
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

function decode<K extends DataFileKindName>(kind: K, path: string, text: string): FileValue<K> {
  const schema: z.ZodType = DATA_FILES[kind].schema;
  switch (formatOf(path)) {
    case 'yaml':
      return validate(
        schema,
        path,
        parse(path, () => parseYaml(text)),
      ) as FileValue<K>;
    case 'json':
      return validate(
        schema,
        path,
        parse(path, () => JSON.parse(text) as unknown),
      ) as FileValue<K>;
    case 'jsonl':
      return text.split('\n').flatMap((line, i) => {
        if (line.trim() === '') return [];
        return [
          validate(
            schema,
            path,
            parse(path, () => JSON.parse(line) as unknown, i + 1),
            i + 1,
          ),
        ];
      }) as FileValue<K>;
  }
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
