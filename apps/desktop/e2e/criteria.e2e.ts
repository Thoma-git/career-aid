// The criteria and the writing style (spec §6, decision 0048) on a copy of Jane Doe's folder: the
// wizard with nothing set, the page with everything, and text changed outside the app.
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ElectronApplication, Page } from '@playwright/test';

import { accessibilityViolations, answerFolderDialog, expect, goTo, test } from './fixtures';

test.use({ workspace: 'none' });

const JANE = join(import.meta.dirname, '../../../examples/jane-doe');

let scratch = '';
let folder = '';
test.beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'career-aid-e2e-criteria-'));
  folder = join(scratch, 'jane');
  await cp(JANE, folder, { recursive: true });
});
test.afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

const criteriaFile = () => join(folder, 'profile/criteria.yaml');
const styleFile = () => join(folder, 'profile/writing-style.md');
const criteria = () => readFile(criteriaFile(), 'utf8');
const style = () => readFile(styleFile(), 'utf8').catch(() => null);

async function open(app: ElectronApplication, page: Page, path: string) {
  await answerFolderDialog(app, folder);
  await page.getByRole('button', { name: 'Open folder…' }).click();
  await page.locator('nav').first().waitFor();
  await goTo(page, path);
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
}

test('the wizard asks in three groups, saves as it goes and ends on the whole form', async ({
  app,
  page,
}) => {
  await rm(criteriaFile());
  await open(app, page, '/profile/criteria');
  await page.getByRole('button', { name: 'Set up criteria' }).click();
  await expect(page.getByRole('heading', { name: '1 · Role' })).toBeFocused();
  await page.getByLabel('Roles').fill('Data Analyst, ML Engineer');
  await page.getByRole('checkbox', { name: 'Student job' }).click();
  await expect.poll(() => criteria().catch(() => '')).toContain('seniority: [ student ]');
  expect(await accessibilityViolations(page)).toEqual([]);

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: '2 · Where and when' })).toBeFocused();
  await expect(page.getByText('Data Analyst, ML Engineer · Student job')).toBeVisible();

  // Half a range is not complained about until the person leaves both fields.
  const from = page.getByRole('textbox', { name: 'Workload from, in percent' });
  const to = page.getByRole('textbox', { name: 'Workload to, in percent' });
  await from.fill('40');
  await from.press('Tab');
  await expect(to).toBeFocused();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter both numbers, from 0 to 100.');
  await to.fill('60');
  await page.getByRole('checkbox', { name: /^If the fit is strong/ }).click();
  await expect.poll(criteria).toContain('strongFitMaxPercent: 80');
  await page.getByLabel(/^Commute from/).fill('Luzern, Pilatusplatz');
  await page.getByRole('button', { name: 'Hybrid OK' }).click();
  await expect.poll(criteria).toContain('remote: hybrid-ok');
  await expect(page.getByText('Your master profile has no languages yet.')).toHaveCount(0);
  expect(await accessibilityViolations(page)).toEqual([]);

  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Amount').fill("80'000");
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'What are you looking for?' })).toBeFocused();
  await expect(page.getByLabel('Roles')).toHaveValue('Data Analyst, ML Engineer');
  expect(await criteria()).toContain('minimum: 80000');
});

test('the page edits one field and keeps the rest, comments included', async ({ app, page }) => {
  await open(app, page, '/profile/criteria');
  await expect(page.getByLabel('Amount')).toHaveValue('30');
  expect(await accessibilityViolations(page)).toEqual([]);

  // By keyboard on the slider: one step of 5 minutes.
  await page.getByRole('slider', { name: /^At most, by public transport/ }).press('ArrowLeft');
  await expect.poll(criteria).toContain('maxCommuteMinutes: 55');
  expect(await criteria()).toMatch(/^# What Jane Doe is looking for/);
  expect(await criteria()).toContain('origin: Luzern, Pilatusplatz');

  const amount = page.getByLabel('Amount');
  await amount.fill('');
  await amount.press('Tab');
  await expect.poll(criteria).not.toContain('salary');

  await page.getByText('Advanced: what counts how much').click();
  const skills = page.getByLabel('Skills', { exact: true });
  await skills.fill('60');
  await skills.press('Tab');
  await expect.poll(criteria).toContain('skills: 60');
  expect(await accessibilityViolations(page)).toEqual([]);
  // What keeps the form from being saved shows with the section closed too.
  const advanced = page.getByText('Advanced: what counts how much');
  await skills.fill('');
  await skills.press('Tab');
  await advanced.click();
  await expect(page.getByText(/^A number under “Advanced”/)).toBeVisible();
  await advanced.click();
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await expect(skills).toHaveValue('30');
  await expect.poll(criteria).toContain('skills: 30');
});

test('unsaved text outlives the file being removed outside the app', async ({ app, page }) => {
  await open(app, page, '/profile/criteria');
  const words = page.getByLabel('In your own words');
  await words.fill('Real analyses');
  await rm(criteriaFile());
  await expect(page.getByLabel('Roles')).toHaveValue('');
  await expect(words).toHaveValue('Real analyses');
  await words.blur();
  await expect.poll(() => criteria().catch(() => '')).toContain('freeText: Real analyses');
});

test('text that does not fit is asked about before leaving', async ({ app, page }) => {
  await open(app, page, '/profile/criteria');
  await page.getByLabel('Earliest start').fill('soon');
  await page.keyboard.press('Control+2');
  const dialog = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByLabel('Earliest start')).toHaveValue('soon');
  await page.keyboard.press('Control+2');
  await dialog.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
  expect(await criteria()).toContain('earliestStart: 2027-02-01');
});

test.describe('writing style', () => {
  // A refused save is logged, by the mutation's name only.
  test.use({ allowPageErrors: true });

  test('the writing style is the file, and an outside change is never overwritten', async ({
    app,
    page,
  }) => {
    await open(app, page, '/profile/writing-style');
    const text = page.getByRole('textbox', { name: 'Writing style' });
    expect(await accessibilityViolations(page)).toEqual([]);
    await text.fill('Short sentences.');
    await text.blur();
    await expect.poll(style).toBe('Short sentences.');

    await page.getByRole('button', { name: 'Add a sample letter' }).click();
    await expect(text).toBeFocused();
    await page.keyboard.type('Dear Ms Beispiel');
    await text.blur();
    await expect.poll(style).toBe('Short sentences.\n\n## Sample letter\n\nDear Ms Beispiel');

    // Nothing unsaved: the page follows the file.
    await writeFile(styleFile(), 'Outside');
    await expect(text).toHaveValue('Outside');

    // Unsaved text: the person chooses.
    await text.fill('Mine');
    await writeFile(styleFile(), 'Outside again');
    await text.blur();
    const conflict = page.getByText('The file was changed outside this page');
    await expect(conflict).toBeVisible();
    expect(await style()).toBe('Outside again');
    await page.getByRole('button', { name: 'Keep my text' }).click();
    await expect.poll(style).toBe('Mine');
    await expect(conflict).toHaveCount(0);

    await text.fill('Mine too');
    // Windows line endings: the page shows plain ones, and taking the file's text writes nothing.
    await writeFile(styleFile(), 'Outside\r\nonce more');
    await text.blur();
    await page.getByRole('button', { name: "Use the file's text" }).click();
    await expect(text).toHaveValue('Outside\nonce more');
    expect(await style()).toBe('Outside\r\nonce more');
  });
});
