// The profile service (spec §6 "Profile editor", decision 0045): reads `profile/profile.yaml` fresh
// for every edit, applies it, writes it back through the open folder's repository and notes the save
// for version history. Edits run one at a time; listeners hear what changed, by item id.
import { z } from 'zod';

import type { History } from '../history/history';
import { type Platform, newId } from '../platform/platform';
import { createSerial } from '../platform/serial';
import { RepositoryError, type Repository, type SchemaIssue } from '../repository/repository';
import { pathFor } from '../repository/paths';
import { MasterProfile } from '../schema/profile';
import {
  PROFILE_EDIT_ERROR_CODES,
  ProfileChange,
  type ProfileEdit,
  ProfileEditError,
  applyProfileEdit,
} from './operations';

/** The open folder, as the service needs it. */
export interface ProfileTarget {
  /** On the lock's folder; the watcher's, so the index stays in step. */
  repository: Repository;
  history: Pick<History, 'noteSave'>;
  /** False without the write lock: edits are refused. */
  writable: boolean;
}

export interface ProfileServiceDeps {
  platform: Pick<Platform, 'now' | 'randomBytes'>;
  /** The open folder; null when none is open. Asked again for every call. */
  target: () => ProfileTarget | null;
  /** Runs each call in the caller's queue (the session's), so a folder can't close mid-edit. */
  queue?: <T>(work: () => Promise<T>) => Promise<T>;
  /** A listener threw; the edit was saved all the same. Log the error's class only. */
  onError?: (error: unknown) => void;
}

export const ProfileRefusal = z.enum([
  ...PROFILE_EDIT_ERROR_CODES,
  /** No data folder is open. */
  'no-folder',
  /** The folder is open read-only. */
  'read-only',
  /** `profile.yaml` can't be parsed or doesn't fit the schema: the Repair Center has it. */
  'unreadable',
]);
export type ProfileRefusal = z.infer<typeof ProfileRefusal>;

export const ProfileReadResult = z.discriminatedUnion('outcome', [
  /** `profile` is null while the folder has none yet. */
  z.strictObject({ outcome: z.literal('loaded'), profile: MasterProfile.nullable() }),
  z.strictObject({ outcome: z.literal('refused'), code: z.enum(['no-folder', 'unreadable']) }),
]);
export type ProfileReadResult = z.infer<typeof ProfileReadResult>;

/** A schema issue as it crosses IPC: the field path, Zod's code and message, never the value. */
const Issue = z.strictObject({
  path: z.array(z.union([z.string(), z.number()])),
  code: z.string(),
  message: z.string(),
});

export const ProfileEditResult = z.discriminatedUnion('outcome', [
  z.strictObject({
    outcome: z.literal('saved'),
    profile: MasterProfile,
    changes: z.array(ProfileChange),
  }),
  /** The edit changed nothing, so nothing was written. */
  z.strictObject({ outcome: z.literal('unchanged'), profile: MasterProfile }),
  z.strictObject({ outcome: z.literal('refused'), code: ProfileRefusal, issues: z.array(Issue) }),
]);
export type ProfileEditResult = z.infer<typeof ProfileEditResult>;

export interface ProfileService {
  get(): Promise<ProfileReadResult>;
  edit(edit: ProfileEdit): Promise<ProfileEditResult>;
  /** Hear every saved edit's changes, e.g. to mark CV variants (spec §10). Returns the unsubscribe. */
  onChange(listener: (changes: ProfileChange[]) => void): () => void;
}

const PATH = pathFor('profile', {});

export function createProfileService({
  platform,
  target,
  queue = createSerial(),
  onError = () => undefined,
}: ProfileServiceDeps): ProfileService {
  const listeners = new Set<(changes: ProfileChange[]) => void>();
  const refused = (code: ProfileRefusal, issues: SchemaIssue[] = []): ProfileEditResult => ({
    outcome: 'refused',
    code,
    // Zod paths are keys and list positions; a symbol can't cross IPC.
    issues: issues.map((issue) => ({
      ...issue,
      path: issue.path.map((key) => (typeof key === 'symbol' ? String(key) : key)),
    })),
  });

  return {
    get: () =>
      queue(async () => {
        const open = target();
        if (!open) return { outcome: 'refused', code: 'no-folder' };
        const read = await readProfile(open.repository);
        return read === 'unreadable'
          ? { outcome: 'refused', code: 'unreadable' }
          : { outcome: 'loaded', profile: read };
      }),

    edit: (edit) =>
      queue(async () => {
        const open = target();
        if (!open) return refused('no-folder');
        if (!open.writable) return refused('read-only');
        const before = await readProfile(open.repository);
        if (before === 'unreadable') return refused('unreadable');
        let after;
        try {
          after = applyProfileEdit(before, edit, {
            newId: () => newId(platform),
            now: () => platform.now().toISOString(),
          });
        } catch (error) {
          if (error instanceof ProfileEditError) return refused(error.code, error.issues);
          throw error;
        }
        if (after.changes.length === 0) return { outcome: 'unchanged', profile: after.profile };
        await open.repository.write('profile', {}, after.profile);
        open.history.noteSave({ path: PATH, action: before === null ? 'created' : 'updated' });
        for (const listener of listeners) {
          try {
            listener(after.changes);
          } catch (error) {
            onError(error);
          }
        }
        return { outcome: 'saved', ...after };
      }),

    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The profile, null if there is none, or `unreadable` if it can't be parsed or checked. */
async function readProfile(repository: Repository): Promise<MasterProfile | null | 'unreadable'> {
  try {
    return await repository.read('profile', {});
  } catch (error) {
    if (!(error instanceof RepositoryError)) throw error;
    return error.code === 'not-found' ? null : 'unreadable';
  }
}
