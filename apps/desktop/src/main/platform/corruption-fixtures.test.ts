// Roadmap M1.13, spec §4 "Validation on open": the ten corruption fixtures in tests/fixtures/
// corruption/, each opened on a real disk from a temporary copy, with its expected outcome. Every
// test also checks that no file was deleted or overwritten: each one is where it was, or in the
// quarantine, with the same bytes. The fixtures themselves are never opened in place.
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

import { type Migration, type OpenResult, type Platform, openDataFolder } from '@career-aid/core';
import { readReason } from '@career-aid/core/testing';
import { afterAll, describe, expect, it, onTestFinished } from 'vitest';

import { createNodePlatform } from './node-platform';

/** These tests never use the app's config folder. */
const UNUSED_CONFIG_DIR = '/nonexistent/career-aid-config';

const FIXTURES = join(import.meta.dirname, '../../../../../tests/fixtures/corruption');

/** The host and pid of the stale lock in `stale-lock/.lock`. */
const LOCK_HOST = 'jane-laptop';
const DEAD_PID = 999999;

const JOB = '01JFC0RRAPT10N000000000001';
const APP = '01JFC0RRAPT10N000000000002';
const SENT = '01JFC0RRAPT10N000000000003';

/**
 * The app's data format is still version 1, so no shipped migration exists yet: the older-version
 * fixture opens as if the app were at version 2, with a migration that changes only the manifest.
 */
const TO_V2: Migration = { to: 2, description: 'fixture', manifest: (m) => m };

const nodePlatform = () => createNodePlatform({ appDirs: [], appConfigDir: UNUSED_CONFIG_DIR });

/** NodePlatform on the stale lock's host, where its process no longer runs, on any machine. */
function onLockHost(): Platform {
  const node = nodePlatform();
  return {
    ...node,
    process: () => ({ ...node.process(), hostname: LOCK_HOST }),
    isProcessAlive: (pid) => pid !== DEAD_PID && node.isProcessAlive(pid),
  };
}

/** Every file under `root`, by its path relative to it with forward slashes, as a SHA-256. */
async function hashes(root: string): Promise<Map<string, string>> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile());
  const pairs = await Promise.all(
    files.map(async (entry) => {
      const path = join(entry.parentPath, entry.name);
      const hash = createHash('sha256')
        .update(await readFile(path))
        .digest('hex');
      return [relative(root, path).replaceAll(sep, '/'), hash] as const;
    }),
  );
  return new Map(pairs);
}

const before = await hashes(FIXTURES);
const tested = new Set<string>();
afterAll(async () => {
  // Every fixture folder has a test, and the fixtures in the repository are as they were.
  const folders = (await readdir(FIXTURES, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  expect([...tested].sort()).toEqual(folders.sort());
  expect(await hashes(FIXTURES)).toEqual(before);
});

interface Opened<R extends OpenResult = OpenResult> {
  dir: string;
  /** The copy's files before opening. */
  original: Map<string, string>;
  result: R;
}

interface OpenOptions {
  platform?: Platform;
  migrations?: Migration[];
  target?: number;
}

/** Open a temporary copy of the fixture `name`; lock and copy go when the test finishes. */
async function open(name: string, { platform = nodePlatform(), ...options }: OpenOptions = {}) {
  tested.add(name);
  const dir = await mkdtemp(join(tmpdir(), `career-aid-${name}-`));
  // Filled in once opened; the cleanup releases the lock before removing the copy.
  const opened: { result?: OpenResult } = {};
  onTestFinished(async () => {
    const { result } = opened;
    if (result?.outcome === 'opened' && result.lock.mode === 'write') await result.lock.release();
    await rm(dir, { recursive: true, force: true });
  });
  await cp(join(FIXTURES, name), dir, { recursive: true });
  const original = await hashes(dir);
  const result = await openDataFolder(platform, dir, options);
  opened.result = result;
  return { dir, original, result };
}

type OpenedFolder = Extract<OpenResult, { outcome: 'opened' }>;

/** {@link open}, for a fixture that must open. */
async function openOpened(name: string, options?: OpenOptions): Promise<Opened<OpenedFolder>> {
  const opened = await open(name, options);
  const { result } = opened;
  if (result.outcome !== 'opened') throw new Error(`Expected opened, got ${result.outcome}`);
  return { ...opened, result };
}

/**
 * Every file of the copy is still in place, or moved to the quarantine, unchanged; `changed` names
 * those the outcome may change or remove, each checked by its test.
 */
async function expectNothingLost(
  { dir, original, result }: Opened<OpenedFolder>,
  changed: string[] = [],
): Promise<void> {
  const after = await hashes(dir);
  const moved = new Map(result.issues.map((issue) => [issue.path, issue.quarantinedTo]));
  for (const [path, hash] of original) {
    if (changed.includes(path)) continue;
    expect(after.get(moved.get(path) ?? path), path).toBe(hash);
  }
}

describe('corruption fixtures (spec §4)', () => {
  it('missing manifest: offers to recreate it, and writes nothing', async () => {
    const { dir, original, result } = await open('missing-manifest');
    expect(result).toEqual({ outcome: 'manifest-missing' });
    expect(await hashes(dir)).toEqual(original);
  });

  it('invalid YAML: quarantines the file with reason.json, and opens', async () => {
    const path = 'profile/criteria.yaml';
    const opened = await openOpened('invalid-yaml');
    const { dir, result } = opened;
    const quarantine = result.quarantine?.dir ?? '';
    expect(result.issues).toMatchObject([
      { path, code: 'parse', quarantinedTo: `${quarantine}/${path}` },
    ]);
    const reason = await readReason(nodePlatform().folder(dir), quarantine);
    expect(reason.files).toMatchObject([{ path, error: 'parse', schemaVersion: 1 }]);
    expect(await readdir(join(dir, 'profile'))).not.toContain('criteria.yaml');
    await expectNothingLost(opened);
  });

  it('wrong field type: quarantines the file with the field named, and opens', async () => {
    const path = `jobs/${JOB}/job.yaml`;
    const opened = await openOpened('wrong-field-type');
    expect(opened.result.issues).toMatchObject([{ path, code: 'schema' }]);
    expect(JSON.stringify(opened.result.issues[0])).toContain('niceToHave');
    expect(opened.result.index.jobs.size).toBe(0);
    await expectNothingLost(opened);
  });

  it('newer schemaVersion: opens read-only and asks for an update, without a lock', async () => {
    const { dir, original, result } = await open('newer-schema-version');
    expect(result).toMatchObject({
      outcome: 'newer',
      reason: { kind: 'newer-schema', found: 99, supported: 1 },
    });
    expect(await hashes(dir)).toEqual(original);
  });

  it('older schemaVersion: makes a backup, then migrates', async () => {
    const opened = await openOpened('older-schema-version', { migrations: [TO_V2], target: 2 });
    expect(opened.result.migration).toMatchObject({ outcome: 'migrated', from: 1, to: 2 });
    expect(opened.result.manifest.schemaVersion).toBe(2);
    expect(await readdir(join(opened.dir, '.backups'))).toHaveLength(1);
    await expectNothingLost(opened, ['career-aid.json']);
  });

  it('missing directory: recreates it empty', async () => {
    const opened = await openOpened('missing-directory');
    expect(opened.result.createdDirs).toEqual(['jobs']);
    expect(await readdir(join(opened.dir, 'jobs'))).toEqual([]);
    expect(opened.result.issues).toEqual([]);
    await expectNothingLost(opened);
  });

  it('dangling reference: lists the application whose job is missing, with a fix', async () => {
    const opened = await openOpened('dangling-reference');
    expect(opened.result.issues).toEqual([]);
    expect(opened.result.references).toEqual([
      {
        kind: 'missing-job',
        path: `applications/${APP}/application.yaml`,
        jobId: JOB,
        fix: { kind: 'restore-file', path: `jobs/${JOB}/job.yaml` },
      },
    ]);
    await expectNothingLost(opened);
  });

  it('tampered snapshot: reports the changed file with a restore, and leaves it', async () => {
    const path = `applications/${APP}/snapshots/${SENT}/letter.md`;
    const opened = await openOpened('tampered-snapshot');
    expect(opened.result.issues).toEqual([]);
    expect(opened.result.references).toEqual([
      {
        kind: 'snapshot-file-changed',
        path,
        application: `applications/${APP}/application.yaml`,
        submissionId: SENT,
        sha256: '794cf5e51165a3186e464ba7f05c280a7b4eba6d659ea9003b1ed18f030328f7',
        fix: { kind: 'restore-file', path },
      },
    ]);
    await expectNothingLost(opened);
  });

  it('stale lock: clears it, reports whose it was, and takes the lock', async () => {
    const opened = await openOpened('stale-lock', { platform: onLockHost() });
    expect(opened.result.lock).toMatchObject({
      mode: 'write',
      cleared: { why: 'dead-process', holder: { pid: DEAD_PID, hostname: LOCK_HOST } },
    });
    expect(opened.result.issues).toEqual([]);
    await expectNothingLost(opened, ['.lock']);
  });

  it('sync conflict copy: lists it beside its original, and changes neither', async () => {
    const opened = await openOpened('sync-conflict-copy');
    expect(opened.result.conflicts).toEqual([
      {
        kind: 'conflict-copy',
        path: `jobs/${JOB}/job (conflicted copy).yaml`,
        original: `jobs/${JOB}/job.yaml`,
      },
    ]);
    expect(opened.result.issues).toEqual([]);
    expect(opened.result.index.jobs.size).toBe(1);
    await expectNothingLost(opened);
  });
});
