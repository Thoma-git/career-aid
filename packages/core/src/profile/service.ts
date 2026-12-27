// The profile service (spec §6 "Profile editor", decision 0045): reads `profile/profile.yaml` fresh
// for every edit, applies it, writes it back through the open folder's repository and notes the save
// for version history. Edits run one at a time; listeners hear what changed, by item id.
import { z } from 'zod';

import type { History } from '../history/history';
import { type Platform, newId } from '../platform/platform';
import { createSerial } from '../platform/serial';
import { type FileValue, RepositoryError, type Repository } from '../repository/repository';
import { type FileKey, pathFor } from '../repository/paths';
import { MasterProfile } from '../schema/profile';
import { FailureIssue, failureIssues } from '../validation/quarantine';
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

/** What a service for one file of the open folder needs. */
export interface FileServiceDeps {
  /** The open folder; null when none is open. Asked again for every call. */
  target: () => ProfileTarget | null;
  /** Runs each call in the caller's queue (the session's), so a folder can't close mid-save. */
  queue?: <T>(work: () => Promise<T>) => Promise<T>;
}

export interface ProfileServiceDeps extends FileServiceDeps {
  platform: Pick<Platform, 'now' | 'randomBytes'>;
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
  z.strictObject({
    outcome: z.literal('refused'),
    code: ProfileRefusal.extract(['no-folder', 'unreadable']),
  }),
]);
export type ProfileReadResult = z.infer<typeof ProfileReadResult>;

export const ProfileEditResult = z.discriminatedUnion('outcome', [
  z.strictObject({
    outcome: z.literal('saved'),
    profile: MasterProfile,
    changes: z.array(ProfileChange),
  }),
  /** The edit changed nothing, so nothing was written. */
  z.strictObject({ outcome: z.literal('unchanged'), profile: MasterProfile }),
  z.strictObject({
    outcome: z.literal('refused'),
    code: ProfileRefusal,
    issues: z.array(FailureIssue),
  }),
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
  const refused = (
    code: ProfileRefusal,
    issues: ProfileEditError['issues'] = [],
  ): ProfileEditResult => ({
    outcome: 'refused',
    code,
    issues: failureIssues(issues),
  });

  return {
    get: () =>
      queue(async () => {
        const open = target();
        if (!open) return { outcome: 'refused', code: 'no-folder' };
        const read = await readOrNull(open.repository, 'profile');
        return read === 'unreadable'
          ? { outcome: 'refused', code: 'unreadable' }
          : { outcome: 'loaded', profile: read };
      }),

    edit: (edit) =>
      queue(async () => {
        const open = target();
        if (!open) return refused('no-folder');
        if (!open.writable) return refused('read-only');
        const before = await readOrNull(open.repository, 'profile');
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

/** The record of a kind with one file, null without a file, `unreadable` if it is broken. */
export async function readOrNull<K extends 'profile' | 'criteria'>(
  repository: Repository,
  kind: K,
): Promise<FileValue<K> | null | 'unreadable'> {
  try {
    return await repository.read(kind, {} as FileKey<K>);
  } catch (error) {
    if (!(error instanceof RepositoryError)) throw error;
    return error.code === 'not-found' ? null : 'unreadable';
  }
}
