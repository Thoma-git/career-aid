import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { folderToShow, revealPathFor } from './reveal';

let base: string;
let root: string;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'career-aid-reveal-'));
  root = join(base, 'data');
  await mkdir(join(root, 'jobs', 'a'), { recursive: true });
  await writeFile(join(root, 'jobs', 'a', 'job.yaml'), 'title: x\n');
  await writeFile(join(base, 'outside.yaml'), 'x');
  await writeFile(join(root, 'run.sh'), 'echo');
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

describe('revealPathFor', () => {
  it('gives the absolute path of a data file inside the folder', async () => {
    await expect(revealPathFor(root, 'jobs/a/job.yaml', 'open')).resolves.toMatch(
      /jobs[/\\]a[/\\]job\.yaml$/,
    );
    await expect(revealPathFor(root, 'jobs/a', 'show')).resolves.toMatch(/jobs[/\\]a$/);
  });

  it('refuses paths that climb out, are missing, or are the folder itself', async () => {
    await expect(revealPathFor(root, '../outside.yaml', 'open')).resolves.toBeNull();
    await expect(revealPathFor(root, 'jobs/b/job.yaml', 'open')).resolves.toBeNull();
    await expect(revealPathFor(root, '', 'show')).resolves.toBeNull();
    await expect(revealPathFor(root, 'jobs//a', 'show')).resolves.toBeNull();
    await expect(revealPathFor(root, 'jobs/a/nul.md', 'open')).resolves.toBeNull();
  });

  it('opens only text formats data files use, but shows anything inside', async () => {
    await expect(revealPathFor(root, 'run.sh', 'open')).resolves.toBeNull();
    await expect(revealPathFor(root, 'run.sh', 'show')).resolves.not.toBeNull();
  });

  it.skipIf(process.platform === 'win32')(
    'refuses a link that leads outside the folder',
    async () => {
      await symlink(join(base, 'outside.yaml'), join(root, 'jobs', 'a', 'link.yaml'));
      await expect(revealPathFor(root, 'jobs/a/link.yaml', 'open')).resolves.toBeNull();
    },
  );

  it.skipIf(process.platform === 'win32')(
    'refuses a link to a program, whatever its name',
    async () => {
      await symlink(join(root, 'run.sh'), join(root, 'jobs', 'a', 'job2.yaml'));
      await expect(revealPathFor(root, 'jobs/a/job2.yaml', 'open')).resolves.toBeNull();
    },
  );
});

describe('folderToShow', () => {
  it('gives the real path of a folder', async () => {
    await expect(folderToShow(root)).resolves.toMatch(/data$/);
  });

  it('refuses a file and a missing path, so it never starts a program', async () => {
    await expect(folderToShow(join(root, 'run.sh'))).resolves.toBeNull();
    await expect(folderToShow(join(base, 'gone'))).resolves.toBeNull();
  });
});
