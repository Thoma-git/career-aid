// Readable commit messages for version history (spec §4 "Backups", decision 0033): one save gets
// its own subject ("Updated CV variant 'AI Engineer DE'"), a batch a count and one body line per
// item. Messages are English, like git's own; the UI shows them as they are.
import { WRITING_STYLE_PATH, matchPath } from '../repository/paths';
import { DATA_FILES, type DataFileKindName } from '../schema/files';

/** A save the app made, noted for the next commit. */
export interface SavedChange {
  /** The data-folder path written. */
  path: string;
  action: 'created' | 'updated';
  /** The item's name as the user knows it: a job title, a variant name. */
  title?: string;
}

const LABELS: Record<DataFileKindName, string> = {
  manifest: 'folder settings',
  profile: 'master profile',
  criteria: 'search criteria',
  theme: 'CV theme',
  'cv-variant': 'CV variant',
  letter: 'letter',
  company: 'company',
  job: 'job',
  evaluation: 'job evaluation',
  application: 'application',
  contacts: 'contacts',
  document: 'document',
  'saved-searches': 'saved searches',
  watchlist: 'watchlist',
  'watchlist-state': 'watchlist state',
  'run-log': 'search run log',
  usage: 'AI usage log',
};

const KINDS = Object.keys(DATA_FILES) as DataFileKindName[];

/** What a path holds, in words: its file kind, or the path itself for other files. */
export function describePath(path: string): string {
  if (path === WRITING_STYLE_PATH) return 'writing style';
  const kind = KINDS.find((k) => matchPath(k, path) !== null);
  return kind === undefined ? path : LABELS[kind];
}

const MAX_TITLE = 60;

/** A title as one line of at most {@link MAX_TITLE} characters. */
function oneLine(title: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are what this removes
  const line = title.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim();
  return line.length <= MAX_TITLE ? line : `${line.slice(0, MAX_TITLE - 1).trimEnd()}…`;
}

const VERBS = { created: 'Created', updated: 'Updated' } as const;

export function describeChange({ path, action, title }: SavedChange): string {
  const name = title === undefined ? '' : oneLine(title);
  const what = `${VERBS[action]} ${describePath(path)}`;
  return name === '' ? what : `${what} '${name}'`;
}

/** The same path noted twice is one change: created if it was created, with its last title. */
function merge(noted: readonly SavedChange[]): SavedChange[] {
  const byPath = new Map<string, SavedChange>();
  for (const change of noted) {
    const earlier = byPath.get(change.path);
    byPath.set(change.path, {
      ...change,
      action: earlier?.action === 'created' ? 'created' : change.action,
    });
  }
  return [...byPath.values()];
}

/**
 * The message for a commit of `changed` (the paths git sees as changed), given the saves the app
 * noted. Saves that changed nothing are left out; changed paths nobody noted were made outside
 * the app. `subject` replaces the summary line (for the commit before a migration or restore).
 * Null if nothing changed.
 */
export function commitMessage(
  noted: readonly SavedChange[],
  changed: readonly string[],
  subject?: string,
): string | null {
  if (changed.length === 0) return null;
  const isChanged = new Set(changed);
  const saves = merge(noted).filter((c) => isChanged.has(c.path));
  const saved = new Set(saves.map((c) => c.path));
  const outside = changed.filter((p) => !saved.has(p));
  const list = (lines: string[]) => lines.map((line) => `- ${line}\n`).join('');

  if (saves.length === 0) {
    return `${subject ?? 'Changes made outside the app'}\n\n${list(outside)}`;
  }
  const head =
    subject ??
    (saves.length === 1 && saves[0]
      ? describeChange(saves[0])
      : `${batchVerb(saves)} ${String(saves.length)} items`);
  const body = [
    ...(subject !== undefined || saves.length > 1 ? [list(saves.map(describeChange))] : []),
    ...(outside.length > 0 ? [`Also changed outside the app:\n${list(outside)}`] : []),
  ];
  return body.length === 0 ? head : `${head}\n\n${body.join('\n')}`;
}

function batchVerb(saves: readonly SavedChange[]): string {
  const [first] = saves;
  return first && saves.every((c) => c.action === first.action) ? VERBS[first.action] : 'Saved';
}

/** A time for a message: UTC, to the minute ("2026-12-15 09:05 UTC"). */
export function stamp(at: Date): string {
  return `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}
