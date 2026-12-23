// "Open in system editor" and "Show in file manager" from the Repair Center (decision 0043). Core
// names a file relative to the open data folder; it is opened only if it really lies inside that
// folder once links are followed, and "open" only for the text formats data files use, so a
// folder's content can never make the app start a program.
import { realpath } from 'node:fs/promises';
import { extname, isAbsolute, join, relative } from 'node:path';

/** The extensions data files, posting texts and their conflict copies have. */
const OPENABLE = new Set(['.yaml', '.json', '.jsonl', '.md']);

/**
 * The real absolute path of `path`, relative to `root` with `/` separators, if it exists and lies
 * inside `root` after following links; for `open`, also only a text format data files use. Null
 * otherwise.
 */
export async function revealPathFor(
  root: string,
  path: string,
  how: 'open' | 'show',
): Promise<string | null> {
  const segments = path.split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..' || s.includes('\\'))) return null;
  if (how === 'open' && !OPENABLE.has(extname(path).toLowerCase())) return null;
  let realRoot: string;
  let target: string;
  try {
    [realRoot, target] = await Promise.all([realpath(root), realpath(join(root, ...segments))]);
  } catch {
    return null;
  }
  const inside = relative(realRoot, target);
  if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) return null;
  if (how === 'open' && !OPENABLE.has(extname(target).toLowerCase())) return null;
  return target;
}
