// "Open in system editor" and "Show in file manager" from the Repair Center (decision 0043). Core
// names a file relative to the open data folder; it is opened only if it really lies inside that
// folder once links are followed, and "open" only for the text formats data files use, so a
// folder's content can never make the app start a program. Settings → Workspaces shows a known
// data folder itself, only while it is a folder.
import { realpath, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';

import { type RevealHow, dataPathSegments } from '@career-aid/core';

import { isInside } from './node-platform';

/** The extensions data files, posting texts and their conflict copies have. */
const OPENABLE = new Set(['.yaml', '.json', '.jsonl', '.md']);

const openable = (path: string) => OPENABLE.has(extname(path).toLowerCase());

/**
 * The real absolute path of `path`, a data-folder path relative to `root`, if it exists and lies
 * inside `root` after following links; for `open`, also only a text format data files use. Null
 * otherwise.
 */
export async function revealPathFor(
  root: string,
  path: string,
  how: RevealHow,
): Promise<string | null> {
  if (how === 'open' && !openable(path)) return null;
  try {
    const [realRoot, target] = await Promise.all([
      realpath(root),
      realpath(join(root, ...dataPathSegments(path))),
    ]);
    if (target === realRoot || !isInside(realRoot, target)) return null;
    return how === 'open' && !openable(target) ? null : target;
  } catch {
    // An invalid path, or nothing there.
    return null;
  }
}

/** The real path of `root` if it is a folder, else null: opening a file could start a program. */
export async function folderToShow(root: string): Promise<string | null> {
  try {
    const real = await realpath(root);
    return (await stat(real)).isDirectory() ? real : null;
  } catch {
    return null;
  }
}
