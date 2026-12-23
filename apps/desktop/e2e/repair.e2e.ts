// The Repair Center (spec §4, decision 0043): a copy of a corruption fixture opens on it, a fix
// clears the issue and the sidebar entry, and discard asks first. Fixtures are never opened in
// place: each test works on a copy in a temporary folder.
import { access, cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { accessibilityViolations, answerFolderDialog, expect, test } from './fixtures';

test.use({ workspace: 'none' });

const FIXTURES = join(import.meta.dirname, '../../../tests/fixtures/corruption');

let scratch = '';
test.beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'career-aid-e2e-repair-'));
});
test.afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

/** Copies a fixture into the scratch folder and returns the copy's path. */
async function copyOf(fixture: string): Promise<string> {
  const folder = join(scratch, fixture);
  await cp(join(FIXTURES, fixture), folder, { recursive: true });
  return folder;
}

test('a wrong field type: the job is set aside, corrected, revalidated, and the issue is gone', async ({
  app,
  page,
}) => {
  const folder = await copyOf('wrong-field-type');
  const job = 'jobs/01JFC0RRAPT10N000000000001/job.yaml';
  await answerFolderDialog(app, folder);
  await page.getByRole('button', { name: 'Open folder…' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Repair Center' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: /Repair Center.*1 issue left/ })).toBeVisible();
  const issue = page.getByRole('listitem', { name: 'A file is invalid and was set aside' });
  await expect(issue.getByText(job, { exact: true })).toBeVisible();
  await expect(issue.getByText('«niceToHave» has the wrong type.')).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);

  // What the person does in their editor: correct the copy in the quarantine.
  const [run = ''] = await readdir(join(folder, '.quarantine'));
  const copy = join(folder, '.quarantine', run, job);
  await writeFile(
    copy,
    (await readFile(copy, 'utf8')).replace('niceToHave: none', 'niceToHave: []'),
  );

  await issue.getByRole('button', { name: 'Revalidate' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'The file is valid again and back in place. No issues left.',
  );
  await expect(page.getByText('No issues', { exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: /Repair Center/ })).toHaveCount(0);
  await access(join(folder, job));
});

test('a sync conflict copy is discarded only after the dialog, into the quarantine', async ({
  app,
  page,
}) => {
  const folder = await copyOf('sync-conflict-copy');
  const name = 'jobs/01JFC0RRAPT10N000000000001/job (conflicted copy).yaml';
  await answerFolderDialog(app, folder);
  await page.getByRole('button', { name: 'Open folder…' }).click();

  const issue = page.getByRole('listitem', { name: 'A sync conflict copy was found' });
  await expect(issue.getByText(name, { exact: true })).toBeVisible();

  await issue.getByRole('button', { name: 'Discard…' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Discard this issue?' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  expect(await accessibilityViolations(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(issue).toBeVisible();
  await access(join(folder, name));

  await issue.getByRole('button', { name: 'Discard…' }).click();
  await dialog.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Discarded. No issues left.');
  await expect(access(join(folder, name))).rejects.toThrow();
  expect(await readdir(join(folder, '.quarantine'))).toHaveLength(1);
});
