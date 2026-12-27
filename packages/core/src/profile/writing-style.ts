// The writing style (spec §6, decision 0048): `profile/writing-style.md`, tone notes and sample
// letters as the person wrote them. The app never takes the text apart, so a save replaces all of
// it, and only if the file still holds the text the edit began with.
import { z } from 'zod';

import { createSerial } from '../platform/serial';
import { FileError, mkdirParent } from '../platform/platform';
import { WRITING_STYLE_PATH as PATH } from '../repository/paths';
import { RepositoryError, type Repository, readText } from '../repository/repository';
import type { FileServiceDeps } from './criteria-service';

/** Far beyond a few letters; keeps one call's size bounded. */
const MAX_LENGTH = 1_000_000;

export const WritingStyleRefusal = z.enum([
  /** No data folder is open. */
  'no-folder',
  /** The folder is open read-only. */
  'read-only',
  /** The file isn't text, or something else is in its place. */
  'unreadable',
  /** The file no longer holds the text the edit began with. */
  'changed',
]);
export type WritingStyleRefusal = z.infer<typeof WritingStyleRefusal>;

export const WritingStyleReadResult = z.discriminatedUnion('outcome', [
  /** `text` is null while the folder has no such file. */
  z.strictObject({ outcome: z.literal('loaded'), text: z.string().nullable() }),
  z.strictObject({
    outcome: z.literal('refused'),
    code: WritingStyleRefusal.extract(['no-folder', 'unreadable']),
  }),
]);
export type WritingStyleReadResult = z.infer<typeof WritingStyleReadResult>;

export const WritingStyleEdit = z.strictObject({
  text: z.string().max(MAX_LENGTH),
  /** The file's text when the edit began; null if there was no file. */
  base: z.string().nullable(),
});
export type WritingStyleEdit = z.infer<typeof WritingStyleEdit>;

export const WritingStyleSaveResult = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('saved') }),
  /** The file holds this text already, so nothing was written. */
  z.strictObject({ outcome: z.literal('unchanged') }),
  z.strictObject({ outcome: z.literal('refused'), code: WritingStyleRefusal }),
]);
export type WritingStyleSaveResult = z.infer<typeof WritingStyleSaveResult>;

export interface WritingStyleService {
  get(): Promise<WritingStyleReadResult>;
  save(edit: WritingStyleEdit): Promise<WritingStyleSaveResult>;
}

export function createWritingStyleService({
  target,
  queue = createSerial(),
}: FileServiceDeps): WritingStyleService {
  return {
    get: () =>
      queue(async () => {
        const open = target();
        if (!open) return { outcome: 'refused', code: 'no-folder' };
        const read = await readStyle(open.repository);
        return read === UNREADABLE
          ? { outcome: 'refused', code: 'unreadable' }
          : { outcome: 'loaded', text: read };
      }),

    save: ({ text, base }) =>
      queue(async () => {
        const open = target();
        if (!open) return { outcome: 'refused', code: 'no-folder' };
        if (!open.writable) return { outcome: 'refused', code: 'read-only' };
        const before = await readStyle(open.repository);
        if (before === UNREADABLE) return { outcome: 'refused', code: 'unreadable' };
        if (text === (before ?? '')) return { outcome: 'unchanged' };
        if (before !== base) return { outcome: 'refused', code: 'changed' };
        const { folder } = open.repository;
        await mkdirParent(folder, PATH);
        await folder.writeAtomic(PATH, text);
        open.history.noteSave({ path: PATH, action: before === null ? 'created' : 'updated' });
        return { outcome: 'saved' };
      }),
  };
}

const UNREADABLE = Symbol('unreadable');

async function readStyle({ folder }: Repository): Promise<string | null | typeof UNREADABLE> {
  try {
    return await readText(folder, PATH);
  } catch (error) {
    const broken =
      error instanceof RepositoryError ||
      (error instanceof FileError && error.code === 'not-a-file');
    if (broken) return UNREADABLE;
    throw error;
  }
}
