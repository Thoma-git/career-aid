// Conflict copies (spec §4 "Sync clients", decision 0039): when two computers change one file, a
// sync client keeps both and renames one, such as `profile (conflicted copy).yaml` or
// `profile-DESKTOP-1.yaml`. A conflict copy is a file whose path no data file has, but which ends
// in a sync client's suffix that, once removed, leaves the path of one. They are listed for the
// Repair Center and never changed here.
import { type DataFolder, compareCodeUnits } from '../platform/platform';
import { matchPath, matchPostingTextPath, templateOf } from '../repository/paths';
import { DATA_FILES, type DataFileKindName } from '../schema/files';
import { ULID_PATTERN } from '../schema/shared';

export interface ConflictCopy {
  kind: 'conflict-copy';
  /** The copy, relative to the data folder. */
  path: string;
  /** The data file it is a copy of; it may or may not exist. */
  original: string;
}

const KINDS = Object.keys(DATA_FILES) as DataFileKindName[];

/** A path a data file or a posting text has. */
const isDataPath = (path: string): boolean =>
  matchPostingTextPath(path) !== null || KINDS.some((kind) => matchPath(kind, path) !== null);

/** What sync clients add to the name, before the extension, to the end of the name. */
const SUFFIXES: readonly RegExp[] = [
  // Dropbox, Nextcloud, Google Drive: "(conflicted copy)", "(Jane's conflicted copy 2026-12-19)",
  // "(1)", and the same in the user's language.
  /^ \(.+\)$/,
  // iCloud: "profile 2.yaml".
  /^ \d+$/,
  // OneDrive: the computer's name, which Windows keeps in capitals, with "-1", "-2" for more.
  /^-[A-Z0-9][A-Z0-9-]*$/,
  // Syncthing: ".sync-conflict-<date>-<time>-<device>".
  /^\.sync-conflict-\d{8}-\d{6}-[A-Z0-9]{7}$/,
];

/**
 * The data file a path is a conflict copy of, or null: for a data file itself, and for anything
 * whose name doesn't reduce to one. The longest matching name wins, so a copy of a copy maps to
 * the data file too.
 */
export function conflictOriginalOf(path: string): string | null {
  if (isDataPath(path)) return null;
  const slash = path.lastIndexOf('/');
  const dir = path.slice(0, slash + 1);
  const name = path.slice(slash + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return null;
  const stem = name.slice(0, dot);
  const ext = name.slice(dot);
  for (let i = stem.length - 1; i > 0; i--) {
    if (!' -.'.includes(stem.charAt(i))) continue;
    const suffix = stem.slice(i);
    if (!SUFFIXES.some((pattern) => pattern.test(suffix))) continue;
    const original = `${dir}${stem.slice(0, i)}${ext}`;
    if (isDataPath(original)) return original;
  }
  return null;
}

/** One regex per path segment of every data-file path, posting texts included. */
const SEGMENTS: readonly (readonly RegExp[])[] = [
  ...KINDS.map((kind) => templateOf(kind).segments),
  [/^jobs$/, new RegExp(`^${ULID_PATTERN}$`), /^posting$/, /^text\.md$/],
];

/**
 * Every conflict copy in the folder, sorted by path. Only folders some data-file path runs
 * through are searched, so snapshots, images, `.git/`, `.backups/` and `.quarantine/` are skipped,
 * and so are copies of whole folders (`jobs/<id> (1)/`).
 */
export async function findConflictCopies(folder: DataFolder): Promise<ConflictCopy[]> {
  const found: ConflictCopy[] = [];

  async function walk(dir: string, depth: number, templates: readonly (readonly RegExp[])[]) {
    for (const entry of await folder.list(dir)) {
      const path = dir === '' ? entry.name : `${dir}/${entry.name}`;
      if (entry.kind === 'file') {
        const original = conflictOriginalOf(path);
        if (original !== null) found.push({ kind: 'conflict-copy', path, original });
      } else if (entry.kind === 'directory') {
        const next = templates.filter(
          (segments) => segments.length > depth + 1 && segments[depth]?.test(entry.name),
        );
        if (next.length > 0) await walk(path, depth + 1, next);
      }
    }
  }

  await walk('', 0, SEGMENTS);
  return found.sort((a, b) => compareCodeUnits(a.path, b.path));
}
