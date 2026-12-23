import { unzipSync } from 'fflate';
import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type Backups, createBackups } from '../backup/backups';
import { type History, createHistory } from '../history/history';
import { InMemoryPlatform } from '../platform/in-memory-platform';
import { readOnlyFolder } from '../platform/lock';
import { type DataFolder, FileError } from '../platform/platform';
import { SCHEMA_VERSION } from '../schema/manifest';
import { jsonText } from '../json';
import { updateYaml } from '../yaml';
import { deepEqual, migrateFolder, migrateText } from './migrate';
import { MIGRATIONS, type Migration, MigrationError, migrationsFor } from './migration';
import { SAMPLE_V2 } from './testing/sample-v2';

vi.mock('../yaml', async (original) => {
  const real = await original<typeof import('../yaml')>();
  return { ...real, updateYaml: vi.fn(real.updateYaml) };
});

const ROOT = '/data';
const JOB = 'jobs/01M8R9W90068460E9K0C5E11NM/job.yaml';
const OTHER_JOB = 'jobs/01M8R9W90068460E9K0C5E11NP/job.yaml';
const USAGE = 'usage/2026-12.jsonl';
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const MANIFEST_V1 = {
  app: 'career-aid',
  schemaVersion: 1,
  createdAt: '2026-12-01T09:00:00+01:00',
  createdWithAppVersion: '0.2.0',
  profileName: 'Jane Doe',
  defaultDocumentLanguage: 'de',
  locale: 'de-CH',
  defaultThemeId: '01M8R9W90068460E9K0C5E11NM',
};

const JOB_V1 = `# Found at the career fair
title: Working student, data platform
location: Lucerne # hybrid
`;
const USAGE_V1 =
  `${JSON.stringify({ at: '2026-12-02T10:00:00+01:00', model: 'small', local: true })}\n` +
  `${JSON.stringify({ at: '2026-12-03T10:00:00+01:00', model: 'large', local: false })}\n`;

/** An imagined version 3, to check that steps run in order and the manifest can change. */
const SAMPLE_V3: Migration = {
  to: 3,
  description: 'The manifest gains a note; a job location gains a country.',
  manifest: (value) => ({ ...(value as object), note: 'v3' }),
  files: {
    job(value) {
      const job = value as { location?: { place?: string; country?: string } };
      if (typeof job.location?.place !== 'string' || job.location.country) return value;
      return { ...job, location: { ...job.location, country: 'CH' } };
    },
  },
};

let platform: InMemoryPlatform;
let folder: DataFolder;
let history: History;
let backups: Backups;

async function seed(files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    if (path.includes('/')) await folder.mkdir(path.slice(0, path.lastIndexOf('/')));
    await folder.writeAtomic(path, content);
  }
}

const manifest = async () => JSON.parse(await folder.readText('career-aid.json')) as unknown;
const migrate = (migrations: readonly Migration[] = [SAMPLE_V2], target = 2) =>
  migrateFolder(folder, { history, backups, migrations, target });

beforeEach(async () => {
  platform = new InMemoryPlatform({ now: '2026-12-18T10:00:00Z' });
  folder = platform.folder(ROOT);
  history = createHistory(platform, folder);
  backups = createBackups(platform, folder);
  await seed({ 'career-aid.json': jsonText(MANIFEST_V1), [JOB]: JOB_V1, [USAGE]: USAGE_V1 });
});

describe('migrationsFor', () => {
  it('lists one migration per version, in order', () => {
    expect(migrationsFor([SAMPLE_V3, SAMPLE_V2], 1, 3)).toEqual([SAMPLE_V2, SAMPLE_V3]);
    expect(migrationsFor([SAMPLE_V3, SAMPLE_V2], 2, 3)).toEqual([SAMPLE_V3]);
    expect(migrationsFor([], 1, 1)).toEqual([]);
  });

  it('refuses a gap or a duplicate', () => {
    expect(() => migrationsFor([SAMPLE_V3], 1, 3)).toThrow(
      new MigrationError('missing-migration', '2'),
    );
    expect(() => migrationsFor([SAMPLE_V2, SAMPLE_V2], 1, 2)).toThrow(MigrationError);
  });

  it('has a migration for every version the app shipped', () => {
    expect(migrationsFor(MIGRATIONS, 1, SCHEMA_VERSION)).toHaveLength(SCHEMA_VERSION - 1);
  });
});

describe('a current or newer folder', () => {
  it('leaves a current folder alone, without a backup', async () => {
    const before = await folder.readText(JOB);
    expect(await migrate([], 1)).toEqual({ outcome: 'current', version: 1 });
    expect(await folder.readText(JOB)).toBe(before);
    expect(await folder.kindOf('.backups')).toBeNull();
  });

  it('reports a newer folder and writes nothing', async () => {
    await seed({ 'career-aid.json': jsonText({ ...MANIFEST_V1, schemaVersion: 5 }) });
    expect(await migrate()).toEqual({
      outcome: 'newer',
      reason: { kind: 'newer-schema', found: 5, supported: 2 },
    });
    expect(await folder.readText(JOB)).toBe(JOB_V1);
    expect(await folder.kindOf('.backups')).toBeNull();
  });

  it('opens a newer folder read-only with readOnlyFolder', async () => {
    const readOnly = readOnlyFolder(folder);
    expect(await readOnly.readText(JOB)).toBe(JOB_V1);
    await expect(readOnly.writeAtomic(JOB, 'x')).rejects.toEqual(new FileError('read-only', JOB));
    await expect(readOnly.git().init()).rejects.toMatchObject({ code: 'read-only' });
  });
});

describe('an unreadable manifest', () => {
  it.each([
    ['missing', null],
    ['not JSON', '{ "app": '],
    ['another app', jsonText({ ...MANIFEST_V1, app: 'other' })],
    ['no version', jsonText({ ...MANIFEST_V1, schemaVersion: undefined })],
    ['a fractional version', jsonText({ ...MANIFEST_V1, schemaVersion: 1.5 })],
    ['version 0', jsonText({ ...MANIFEST_V1, schemaVersion: 0 })],
  ])('fails with invalid-manifest when %s', async (_, content) => {
    if (content === null) {
      platform = new InMemoryPlatform();
      folder = platform.folder(ROOT);
    } else {
      await seed({ 'career-aid.json': content });
    }
    await expect(
      migrateFolder(folder, { history: createHistory(platform, folder), backups }),
    ).rejects.toMatchObject({ name: 'MigrationError', code: 'invalid-manifest' });
  });

  it('fails with invalid-manifest when the manifest is not UTF-8', async () => {
    await folder.writeAtomicBytes('career-aid.json', new Uint8Array([0xff]));
    await expect(migrate()).rejects.toMatchObject({ code: 'invalid-manifest' });
  });

  it('reads an older manifest that no longer fits today’s schema', async () => {
    const old: Partial<typeof MANIFEST_V1> = { ...MANIFEST_V1 };
    delete old.locale;
    await seed({ 'career-aid.json': jsonText({ ...old, oldField: 1 }) });
    expect(await migrate()).toMatchObject({ outcome: 'migrated', from: 1, to: 2 });
    expect(await manifest()).toEqual({ ...old, oldField: 1, schemaVersion: 2 });
  });
});

describe('migrating with zip backups', () => {
  it('backs up first, then migrates every file of the kinds named', async () => {
    const result = await migrate();
    expect(result).toEqual({
      outcome: 'migrated',
      from: 1,
      to: 2,
      backup: { kind: 'zip', name: '2026-12-18T100000Z-before-migration.zip' },
      steps: [{ to: 2, changed: [JOB, USAGE, 'career-aid.json'], unreadable: [] }],
      after: null,
    });

    const zip = unzipSync(
      await folder.readBytes('.backups/2026-12-18T100000Z-before-migration.zip'),
    );
    expect(text(zip[JOB] ?? new Uint8Array())).toBe(JOB_V1);
    expect(text(zip['career-aid.json'] ?? new Uint8Array())).toBe(jsonText(MANIFEST_V1));

    expect(await folder.readText(JOB)).toBe(`# Found at the career fair
title: Working student, data platform
location:
  place: Lucerne
  # hybrid
`);
    expect(
      (await folder.readText(USAGE))
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as unknown),
    ).toEqual([
      { at: '2026-12-02T10:00:00+01:00', model: 'small', runsOn: 'local' },
      { at: '2026-12-03T10:00:00+01:00', model: 'large', runsOn: 'cloud' },
    ]);
    expect(await manifest()).toEqual({ ...MANIFEST_V1, schemaVersion: 2 });
    expect(await folder.kindOf('.git')).toBeNull();
  });

  it('leaves a file that needs no change as it is, comments and all', async () => {
    const already = '# mine\ntitle: x # keep\nlocation:\n  place: Zug\n';
    await seed({ [OTHER_JOB]: already });
    const result = await migrate();
    expect(result).toMatchObject({ steps: [{ changed: [JOB, USAGE, 'career-aid.json'] }] });
    expect(await folder.readText(OTHER_JOB)).toBe(already);
  });

  it('leaves a file that does not parse as it is, and lists it', async () => {
    const broken = 'title: [unclosed\n';
    await seed({ [OTHER_JOB]: broken, [USAGE]: '{ not json\n' });
    const result = await migrate();
    expect(result).toMatchObject({
      steps: [{ changed: [JOB, 'career-aid.json'], unreadable: [OTHER_JOB, USAGE] }],
    });
    expect(await folder.readText(OTHER_JOB)).toBe(broken);
    expect(await folder.readText(USAGE)).toBe('{ not json\n');
  });

  it('lists a file that is not UTF-8 as unreadable', async () => {
    await folder.mkdir('jobs/01M8R9W90068460E9K0C5E11NP');
    await folder.writeAtomicBytes(OTHER_JOB, new Uint8Array([0xff, 0xfe]));
    expect(await migrate()).toMatchObject({ steps: [{ unreadable: [OTHER_JOB] }] });
  });

  it('refuses a manifest transform that returns no object', async () => {
    const broken: Migration = { to: 2, description: 'broken', manifest: () => null };
    await expect(migrate([broken])).rejects.toThrow('Migration to 2 broke the manifest');
  });

  it('migrates the lines of a JSON Lines file that parse, and keeps the others', async () => {
    await seed({ [USAGE]: `${USAGE_V1}{ "at": "half-writ` });
    const result = await migrate();
    expect(result).toMatchObject({
      steps: [{ changed: [JOB, USAGE, 'career-aid.json'], unreadable: [USAGE] }],
    });
    const lines = (await folder.readText(USAGE)).split('\n');
    expect(lines[0]).toContain('"runsOn":"local"');
    expect(lines[1]).toContain('"runsOn":"cloud"');
    expect(lines[2]).toBe('{ "at": "half-writ');
  });

  it('refuses a transform that returns nothing, before writing that file', async () => {
    const dropping: Migration = { to: 2, description: 'drops', files: { usage: () => undefined } };
    await expect(migrate([dropping])).rejects.toThrow(
      `Migration to 2 returned nothing for ${USAGE}`,
    );
    expect(await folder.readText(USAGE)).toBe(USAGE_V1);
    expect(await manifest()).toEqual(MANIFEST_V1);
  });

  it('lists a YAML file the writer refuses though the reader took it', async () => {
    // No input is known where the two libraries disagree; the guard stands in case one turns up.
    vi.mocked(updateYaml).mockImplementationOnce(() => {
      throw Object.assign(new Error('refused'), { name: 'YAMLParseError' });
    });
    const result = await migrate();
    expect(result).toMatchObject({
      steps: [{ changed: [USAGE, 'career-aid.json'], unreadable: [JOB] }],
    });
    expect(await folder.readText(JOB)).toBe(JOB_V1);
  });

  it('rewrites a JSON file as indented JSON, and leaves an unparsable one', async () => {
    const STATE = 'searches/watchlist-state.json';
    const rename: Migration = {
      to: 2,
      description: 'checked → lastChecked',
      files: {
        'watchlist-state': (v) => {
          const { checked, ...rest } = v as Record<string, unknown>;
          return checked === undefined ? v : { ...rest, lastChecked: checked };
        },
      },
    };
    await seed({ [STATE]: '{"checked":"2026-12-01"}' });
    expect(await migrate([rename])).toMatchObject({
      steps: [{ changed: [STATE, 'career-aid.json'] }],
    });
    expect(await folder.readText(STATE)).toBe(jsonText({ lastChecked: '2026-12-01' }));

    await seed({ 'career-aid.json': jsonText(MANIFEST_V1), [STATE]: '{ broken' });
    expect(await migrate([rename])).toMatchObject({ steps: [{ unreadable: [STATE] }] });
    expect(await folder.readText(STATE)).toBe('{ broken');
  });

  it('leaves a JSON Lines file with blank lines alone when no line changes', async () => {
    const migrated = `${JSON.stringify({ runsOn: 'local' })}\n\n${JSON.stringify({ runsOn: 'cloud' })}`;
    await seed({ [USAGE]: migrated });
    const result = await migrate();
    expect(result).toMatchObject({
      steps: [{ changed: [JOB, 'career-aid.json'], unreadable: [] }],
    });
    expect(await folder.readText(USAGE)).toBe(migrated);
  });

  it('runs several steps in order, raising the version after each', async () => {
    const result = await migrate([SAMPLE_V3, SAMPLE_V2], 3);
    expect(result).toMatchObject({
      from: 1,
      to: 3,
      steps: [
        { to: 2, changed: [JOB, USAGE, 'career-aid.json'] },
        { to: 3, changed: [JOB, 'career-aid.json'] },
      ],
    });
    expect(await folder.readText(JOB)).toContain('place: Lucerne\n  country: CH\n');
    expect(await manifest()).toEqual({ ...MANIFEST_V1, note: 'v3', schemaVersion: 3 });
  });

  it('can run a step again after a crash before the version was raised', async () => {
    await migrate();
    const job = await folder.readText(JOB);
    const usage = await folder.readText(USAGE);
    // As if the app stopped after the files and before the manifest.
    await seed({ 'career-aid.json': jsonText(MANIFEST_V1) });
    expect(await migrate()).toMatchObject({ steps: [{ changed: ['career-aid.json'] }] });
    expect(await folder.readText(JOB)).toBe(job);
    expect(await folder.readText(USAGE)).toBe(usage);
  });

  it('migrates nothing if the backup fails', async () => {
    const readOnly = readOnlyFolder(folder);
    await expect(
      migrateFolder(readOnly, {
        history: createHistory(platform, readOnly),
        backups: createBackups(platform, readOnly),
        migrations: [SAMPLE_V2],
        target: 2,
      }),
    ).rejects.toMatchObject({ name: 'FileError', code: 'read-only' });
    expect(await folder.readText(JOB)).toBe(JOB_V1);
    expect(await manifest()).toEqual(MANIFEST_V1);
  });

  it('refuses a gap before backing up', async () => {
    await expect(migrate([SAMPLE_V3], 3)).rejects.toMatchObject({ code: 'missing-migration' });
    expect(await folder.kindOf('.backups')).toBeNull();
  });
});

describe('migrating with version history', () => {
  beforeEach(async () => {
    await history.enable();
  });

  it('commits before and after, and makes no zip', async () => {
    await seed({ [OTHER_JOB]: 'title: edited by hand\n' });
    const result = await migrate();
    expect(result).toMatchObject({
      outcome: 'migrated',
      backup: { kind: 'commit', commit: { subject: 'Changes made outside the app' } },
      after: { subject: 'Migrated data folder from version 1 to 2' },
    });
    expect(await folder.kindOf('.backups')).toBeNull();
    const log = await folder.git().log();
    expect(log.map((c) => c.subject)).toEqual([
      'Migrated data folder from version 1 to 2',
      'Changes made outside the app',
      'Turned on version history',
    ]);
    expect(text(await folder.git().readAt(log[1]?.id ?? '', JOB))).toBe(JOB_V1);
  });

  it('reports a failed commit after migrating, with the data migrated', async () => {
    const failing: History = {
      ...history,
      afterMigration: () => Promise.reject(new Error('index.lock')),
    };
    const result = await migrateFolder(folder, {
      history: failing,
      backups,
      migrations: [SAMPLE_V2],
      target: 2,
    });
    expect(result).toMatchObject({
      outcome: 'migrated',
      after: null,
      commitError: new Error('index.lock'),
    });
    expect(await manifest()).toMatchObject({ schemaVersion: 2 });
  });

  it('uses the last commit as the backup if nothing changed', async () => {
    const [last] = await folder.git().log();
    const result = await migrate();
    expect(result).toMatchObject({ backup: { kind: 'commit', commit: { id: last?.id } } });
  });

  it('falls back to a zip while git is unavailable', async () => {
    const noGit = new InMemoryPlatform({ gitVersion: null, now: '2026-12-18T10:00:00Z' });
    noGit.shareFilesWith(platform);
    const f = noGit.folder(ROOT);
    const result = await migrateFolder(f, {
      history: createHistory(noGit, f),
      backups: createBackups(noGit, f),
      migrations: [SAMPLE_V2],
      target: 2,
    });
    expect(result).toMatchObject({ backup: { kind: 'zip' }, after: null });
  });
});

describe('the sample migration', () => {
  const transforms = Object.values(SAMPLE_V2.files ?? {});

  it('is idempotent on any value', () => {
    const job = fc.record({ title: fc.string(), location: fc.oneof(fc.string(), fc.anything()) });
    const line = fc.record({ model: fc.string(), local: fc.oneof(fc.boolean(), fc.anything()) });
    for (const transform of transforms) {
      fc.assert(
        fc.property(fc.oneof(fc.anything(), job, line), (value) => {
          const once = transform(value);
          expect(deepEqual(transform(once), once)).toBe(true);
        }),
      );
    }
  });
});

describe('deepEqual', () => {
  it.each([
    [{ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }, true],
    [{ a: 1, b: undefined }, { a: 1 }, true],
    [[1, 2], [2, 1], false],
    [{ a: 1 }, { a: '1' }, false],
    [[], {}, false],
    [null, {}, false],
    [Number.NaN, Number.NaN, true],
  ])('%j equals %j: %s', (a, b, expected) => {
    expect(deepEqual(a, b)).toBe(expected);
  });
});

describe('migrateText', () => {
  const JOB_PATH = 'jobs/01JF0000000000000000000001/job.yaml';
  const JOB = 'title: Working student\nlocation: Lucerne # hybrid\n';

  it("runs each step's transform for the file's kind, keeping comments", () => {
    const next = migrateText(JOB_PATH, JOB, {
      migrations: [SAMPLE_V2, SAMPLE_V3],
      from: 1,
      target: 3,
    });
    expect(next).toContain('# hybrid');
    expect(next).toMatch(/place: Lucerne/);
    expect(next).toMatch(/country: CH/);
  });

  it('starts at the version given and leaves text no step changes as it is', () => {
    expect(migrateText(JOB_PATH, JOB, { migrations: [SAMPLE_V2], from: 2, target: 2 })).toBe(JOB);
    expect(
      migrateText(JOB_PATH, 'title: [x', { migrations: [SAMPLE_V2], from: 1, target: 2 }),
    ).toBe('title: [x');
    expect(
      migrateText('career-aid.json', '{}', { migrations: [SAMPLE_V2], from: 1, target: 2 }),
    ).toBe('{}');
  });

  it('throws on a gap in the migrations', () => {
    expect(() =>
      migrateText(JOB_PATH, JOB, { migrations: [SAMPLE_V3], from: 1, target: 3 }),
    ).toThrow(MigrationError);
  });
});
