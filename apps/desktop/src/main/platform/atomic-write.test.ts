import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  type AtomicWriteOps,
  RENAME_RETRY_DELAYS_MS,
  moveFile,
  writeFileAtomic,
} from './atomic-write';

const errno = (code: string) => Object.assign(new Error(code), { code });

/** Ops that record each call; `renameFailures` makes the first renames fail with those codes. */
function recordingOps(renameFailures: string[] = [], writeFails = false, syncDirError?: string) {
  const calls: string[] = [];
  const ops: AtomicWriteOps = {
    writeAndSync: (path) => {
      calls.push(`write ${path}`);
      return writeFails ? Promise.reject(errno('ENOSPC')) : Promise.resolve();
    },
    rename: (from, to) => {
      calls.push(`rename ${from} -> ${to}`);
      const code = renameFailures.shift();
      return code ? Promise.reject(errno(code)) : Promise.resolve();
    },
    syncDir: (dir) => {
      calls.push(`syncDir ${dir}`);
      return syncDirError ? Promise.reject(errno(syncDirError)) : Promise.resolve();
    },
    remove: (path) => {
      calls.push(`remove ${path}`);
      return Promise.resolve();
    },
    sleep: (ms) => {
      calls.push(`sleep ${String(ms)}`);
      return Promise.resolve();
    },
  };
  return { calls, ops };
}

const target = '/data/jobs/job.yaml';
const temp = '/data/jobs/job.yaml.tmp-01J0000000000000000000000A';

describe('writeFileAtomic', () => {
  it('writes and syncs the temp file, renames it over the target, then syncs the folder', async () => {
    const { calls, ops } = recordingOps();
    await writeFileAtomic(target, temp, 'x', { os: 'linux', ops });
    expect(calls).toEqual([`write ${temp}`, `rename ${temp} -> ${target}`, 'syncDir /data/jobs']);
  });

  it('skips the folder sync on Windows, where folders cannot be opened for it', async () => {
    const { calls, ops } = recordingOps();
    await writeFileAtomic(target, temp, 'x', { os: 'win32', ops });
    expect(calls).not.toContainEqual(expect.stringMatching(/^syncDir/));
  });

  it.each(['EINVAL', 'ENOTSUP', 'EISDIR'])(
    'counts the write as done when the filesystem cannot sync folders (%s)',
    async (code) => {
      const { ops } = recordingOps([], false, code);
      await expect(
        writeFileAtomic(target, temp, 'x', { os: 'linux', ops }),
      ).resolves.toBeUndefined();
    },
  );

  it('reports any other folder sync failure', async () => {
    const { ops } = recordingOps([], false, 'EIO');
    await expect(writeFileAtomic(target, temp, 'x', { os: 'linux', ops })).rejects.toMatchObject({
      code: 'EIO',
    });
  });

  it.each(['EPERM', 'EBUSY', 'EACCES'])(
    'retries the rename on Windows after %s, with growing waits',
    async (code) => {
      const { calls, ops } = recordingOps([code, code]);
      await writeFileAtomic(target, temp, 'x', { os: 'win32', ops });
      expect(calls.filter((c) => c.startsWith('rename'))).toHaveLength(3);
      expect(calls.filter((c) => c.startsWith('sleep'))).toEqual(['sleep 10', 'sleep 20']);
    },
  );

  it('gives up after the last retry, removes its temp file and reports the error', async () => {
    const { calls, ops } = recordingOps(Array(20).fill('EBUSY') as string[]);
    await expect(writeFileAtomic(target, temp, 'x', { os: 'win32', ops })).rejects.toMatchObject({
      code: 'EBUSY',
    });
    expect(calls.filter((c) => c.startsWith('rename'))).toHaveLength(
      RENAME_RETRY_DELAYS_MS.length + 1,
    );
    expect(calls.at(-1)).toBe(`remove ${temp}`);
  });

  it('does not retry elsewhere or for other errors', async () => {
    for (const [os, code] of [
      ['linux', 'EBUSY'],
      ['win32', 'ENOENT'],
    ] as const) {
      const { calls, ops } = recordingOps([code]);
      await expect(writeFileAtomic(target, temp, 'x', { os, ops })).rejects.toMatchObject({ code });
      expect(calls.filter((c) => c.startsWith('rename'))).toHaveLength(1);
      expect(calls.at(-1)).toBe(`remove ${temp}`);
    }
  });

  it('removes the temp file and never renames when writing it fails', async () => {
    const { calls, ops } = recordingOps([], true);
    await expect(writeFileAtomic(target, temp, 'x', { os: 'linux', ops })).rejects.toMatchObject({
      code: 'ENOSPC',
    });
    expect(calls).toEqual([`write ${temp}`, `remove ${temp}`]);
  });
});

describe('moveFile', () => {
  const to = '/data/.quarantine/s/jobs/job.yaml';

  it('renames, then syncs the destination and the source folder', async () => {
    const { calls, ops } = recordingOps();
    await moveFile(target, to, { os: 'linux', ops });
    expect(calls).toEqual([
      `rename ${target} -> ${to}`,
      'syncDir /data/.quarantine/s/jobs',
      'syncDir /data/jobs',
    ]);
  });

  it('retries on Windows and skips the folder syncs there', async () => {
    const { calls, ops } = recordingOps(['EBUSY']);
    await moveFile(target, to, { os: 'win32', ops });
    expect(calls).toEqual([`rename ${target} -> ${to}`, 'sleep 10', `rename ${target} -> ${to}`]);
  });

  it('accepts a filesystem without folder sync, and reports other sync errors', async () => {
    await expect(
      moveFile(target, to, { os: 'linux', ops: recordingOps([], false, 'ENOTSUP').ops }),
    ).resolves.toBeUndefined();
    await expect(
      moveFile(target, to, { os: 'linux', ops: recordingOps([], false, 'EIO').ops }),
    ).rejects.toMatchObject({ code: 'EIO' });
  });
});

describe('writeFileAtomic on a real folder', () => {
  let dir = '';
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('replaces the content and leaves only the target', async () => {
    dir = await mkdtemp(join(tmpdir(), 'career-aid-atomic-'));
    const file = join(dir, 'profile.yaml');
    await writeFile(file, 'old\n');
    await writeFileAtomic(file, `${file}.tmp-1`, 'new ✓\n');
    expect(await readFile(file, 'utf8')).toBe('new ✓\n');
    expect(await readdir(dir)).toEqual(['profile.yaml']);
  });

  it('refuses to reuse an existing temp file, and keeps the target intact', async () => {
    dir = await mkdtemp(join(tmpdir(), 'career-aid-atomic-'));
    const file = join(dir, 'profile.yaml');
    await writeFile(file, 'old\n');
    await writeFile(`${file}.tmp-1`, 'someone else');
    await expect(writeFileAtomic(file, `${file}.tmp-1`, 'new\n')).rejects.toMatchObject({
      code: 'EEXIST',
    });
    expect(await readFile(file, 'utf8')).toBe('old\n');
    expect(await readFile(`${file}.tmp-1`, 'utf8')).toBe('someone else');
  });
});
