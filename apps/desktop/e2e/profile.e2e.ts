// The profile editor (spec §6, decision 0046) on a copy of Jane Doe's folder: it saves on leaving a
// field, asks before unsaved text is lost, reorders by keyboard, and starts a profile from a name.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ElectronApplication, Page } from '@playwright/test';

import { accessibilityViolations, answerFolderDialog, expect, goTo, test } from './fixtures';

test.use({ workspace: 'none' });

const JANE = join(import.meta.dirname, '../../../examples/jane-doe');

let scratch = '';
let folder = '';
test.beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'career-aid-e2e-profile-'));
  folder = join(scratch, 'jane');
});
test.afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

const stored = () => readFile(join(folder, 'profile/profile.yaml'), 'utf8');

/** Chooses a page: in the rail, or in the select that replaces it below 1100 px (CI's window is wider). */
async function openPage(page: Page, name: RegExp) {
  const rail = page.getByRole('navigation', { name: 'Profile sections' });
  const select = page.getByRole('combobox', { name: 'Profile sections' });
  await expect(rail.or(select)).toBeVisible();
  if (await rail.isVisible()) {
    await rail.getByRole('link', { name }).click();
    return;
  }
  await select.click();
  await page.getByRole('option', { name }).click();
}

/** Opens a copy of Jane's folder, changed by `edit` first, on `section`. */
async function openJane(
  app: ElectronApplication,
  page: Page,
  section: string,
  edit: (yaml: string) => string = (yaml) => yaml,
) {
  await cp(JANE, folder, { recursive: true });
  await writeFile(join(folder, 'profile/profile.yaml'), edit(await stored()));
  await answerFolderDialog(app, folder);
  await page.getByRole('button', { name: 'Open folder…' }).click();
  await page.locator('nav').first().waitFor();
  await goTo(page, `/profile/${section}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
}

const saved = (page: Page) => page.getByText('Saved', { exact: true });
const items = (page: Page, section: string) =>
  page.getByRole('list', { name: section }).getByRole('link');

test('an edit is saved on leaving the field; text that does not fit is kept and asked about', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'experience');
  const detail = page.getByRole('article');
  const employer = detail.getByLabel(/^Employer/);
  await expect(employer).toHaveValue('Universität Reusstal');
  expect(await accessibilityViolations(page)).toEqual([]);

  // Only the page's own area scrolls, never the window around it.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);

  await employer.fill('Universität Aaregg');
  await employer.press('Tab');
  await expect(saved(page)).toBeVisible();
  await expect.poll(stored).toContain('organisation: Universität Aaregg');

  const start = detail.getByLabel(/^Start/);
  await start.fill('last summer');
  await start.press('Tab');
  await expect(detail.getByRole('alert')).toHaveText('Enter month and year, such as 02.2026.');
  await items(page, 'Experience').nth(1).click();
  const dialog = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
  await expect(dialog.getByRole('button', { name: 'Keep editing' })).toBeFocused();
  expect(await accessibilityViolations(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await expect(start).toHaveValue('last summer');

  await items(page, 'Experience').nth(1).click();
  await dialog.getByRole('button', { name: 'Discard changes' }).click();
  await expect(employer).toHaveValue('Quellwerk Software AG');
  expect(await stored()).not.toContain('last summer');
});

test('a new job is stored once its required fields are filled, typing goes on, and it is confirmed', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'experience');
  await page.getByRole('button', { name: 'Add experience' }).click();
  const detail = page.getByRole('article');
  await expect(detail.getByLabel(/^Employer/)).toBeFocused();
  await page.keyboard.type('Kletterhalle Luzern');
  await detail.getByRole('textbox', { name: 'Job title (English)' }).fill('Route setter');
  await detail.getByLabel(/^Start/).fill('3/2026');
  await page.keyboard.press('Tab');
  // The form stays the same one when the entry gets its id: the focus is where Tab put it.
  await expect(saved(page)).toBeVisible();
  await expect(detail.getByLabel(/^End/)).toBeFocused();
  await expect(items(page, 'Experience')).toHaveCount(4);
  await expect(items(page, 'Experience').first()).toContainText('Route setter');
  await expect(detail.getByText('Not confirmed')).toHaveCount(0);
  await expect.poll(stored).toContain('start: 2026-03');

  await detail.getByRole('button', { name: 'Add a bullet' }).click();
  await page.keyboard.type('Set 12 routes a month.');
  await detail.getByLabel(/^Results in numbers/).fill('12 routes a month');
  await detail.getByRole('button', { name: 'Done' }).click();
  await expect(detail.getByText('Set 12 routes a month.')).toBeVisible();
  await expect.poll(stored).toContain('metrics: [ 12 routes a month ]');
});

test('an unconfirmed entry stays so when edited, until Confirm; a copy starts unconfirmed', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'projects', (yaml) =>
    yaml.replace(
      /(id: 01M8R9W9Z8JANE000000000401\n\s+provenance: ).*/,
      '$1{ source: cv-import, verified: false }',
    ),
  );
  const detail = page.getByRole('article');
  await expect(detail.getByText('Not confirmed')).toBeVisible();
  await detail.getByLabel(/^Technologies/).fill('Python, pandas');
  await page.keyboard.press('Tab');
  await expect(saved(page)).toBeVisible();
  await expect(detail.getByText('Not confirmed')).toBeVisible();
  await detail.getByRole('button', { name: 'Confirm' }).click();
  await expect(detail.getByText('Not confirmed')).toHaveCount(0);
  await expect.poll(stored).toContain('source: cv-import, verified: true');

  await detail.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect(items(page, 'Projects')).toHaveCount(3);
  await expect(detail.getByText('Not confirmed')).toBeVisible();
});

test('entries are reordered by keyboard, and deleting says which skills lose their evidence', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'experience');
  const list = items(page, 'Experience');
  await list.first().focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(list.nth(1)).toContainText('Teaching assistant');
  await expect(list.nth(1)).toBeFocused();
  await expect(page.getByText(/^“Teaching assistant.*” is now in place 2 of 3\.$/)).toBeAttached();

  const handle = page.getByRole('button', { name: /^Move “Working student/ });
  await handle.focus();
  await page.keyboard.press('Space');
  await expect(page.getByText(/^“Working student.*” is over place 3 of 3\.$/)).toBeAttached();
  // dnd-kit listens for the arrows a moment after the lift, so a key pressed at once can get lost. A
  // second key only follows if the first did nothing: had it been slow, this would end on place 1.
  await expect(async () => {
    await page.keyboard.press('ArrowUp');
    await expect(page.getByText(/^“Working student.*” is over place 2 of 3\.$/)).toBeAttached({
      timeout: 1500,
    });
  }).toPass({ timeout: 6000 });
  await page.keyboard.press('Space');
  await expect(list.nth(1)).toContainText('Working student');
  await expect
    .poll(async () => {
      const yaml = await stored();
      return yaml.indexOf('Hochschule Aaregg') < yaml.indexOf('Universität Reusstal');
    })
    .toBe(true);

  await list.filter({ hasText: 'Software engineering intern' }).click();
  const detail = page.getByRole('article', { name: 'Software engineering intern' });
  await detail.getByRole('button', { name: 'Delete…', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(/^Delete “Software engineering intern”\?\d+ skills lose it/);
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(list).toHaveCount(2);
  await expect(list.first()).toBeFocused();
  await expect.poll(stored).not.toContain('Software engineering intern');
});

test('courses, a type from the list, and the other language by its shortcut', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'education');
  const detail = page.getByRole('article');
  await expect(
    detail.getByRole('list', { name: 'Courses' }).getByRole('listitem').first(),
  ).toContainText('Statistical Learning');
  const degree = detail.getByRole('textbox', { name: 'Degree (English)' });
  await degree.press('Control+Alt+ArrowLeft');
  await expect(detail.getByRole('textbox', { name: 'Degree (Deutsch)' })).toBeFocused();

  await goTo(page, '/profile/experience');
  await detail.getByRole('combobox', { name: 'Type' }).click();
  await page.getByRole('option', { name: 'Part-time' }).click();
  await expect.poll(stored).toContain('employmentType: part-time');
  await detail.getByRole('checkbox', { name: 'Private' }).click();
  await expect(detail.getByText('Private entries are never sent')).toBeVisible();
  await expect.poll(stored).toMatch(/visibility: \[ ?cv, private ?\]/);
});

test('text in the field still focused is saved when another page opens', async ({ app, page }) => {
  await openJane(app, page, 'experience');
  await page
    .getByRole('article')
    .getByLabel(/^Place/)
    .fill('Zug');
  await page.keyboard.press('Control+1');
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await expect.poll(stored).toContain('location: Zug');
});

test('an edit outside the app shows, around text not saved yet', async ({ app, page }) => {
  await openJane(app, page, 'experience');
  const detail = page.getByRole('article');
  await detail.getByLabel(/^Employer/).fill('Typing');
  await writeFile(
    join(folder, 'profile/profile.yaml'),
    (await stored()).replace('location: Luzern', 'location: Zug'),
  );
  await expect(detail.getByLabel(/^Place/)).toHaveValue('Zug');
  await expect(detail.getByLabel(/^Employer/)).toHaveValue('Typing');
});

test('a new workspace starts its profile from a name', async ({ app, page }) => {
  await mkdir(folder);
  await answerFolderDialog(app, folder);
  await page.getByRole('button', { name: 'Choose folder…' }).click();
  await page.locator('nav').first().waitFor();
  await goTo(page, '/profile');
  await page.getByLabel('First name').fill('Jane');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page.getByRole('alert')).toHaveText('Fill this in to save the entry.');
  expect(await accessibilityViolations(page)).toEqual([]);
  await page.getByLabel('Last name').fill('Doe');
  await page.getByRole('button', { name: 'Create profile' }).click();
  // Personal is the first page.
  const detail = page.getByRole('article', { name: 'Personal' });
  await expect(detail.getByLabel(/^Last name/)).toHaveValue('Doe');
  expect(await stored()).toContain('lastName: Doe');
  await openPage(page, /^Headline · 0/);
  await expect(page.getByText('No headline yet')).toBeVisible();
  await page.getByRole('button', { name: 'Add a summary' }).click();
  await expect(page.getByRole('article', { name: 'New summary' })).toBeVisible();
  await page.keyboard.type('Computer science student.');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('list', { name: 'Summaries' }).getByRole('link')).toHaveCount(1);
  await expect(page.getByText('No headline yet')).toBeVisible();
  await expect.poll(stored).toContain('en: Computer science student.');
});

test('two bullets in a row: each gets its own form, and a save never moves the focus', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'projects');
  const detail = page.getByRole('article');
  const add = detail.getByRole('button', { name: 'Add a bullet' });
  const text = detail.getByRole('textbox', { name: 'Text (English)' });
  await add.click();
  await page.keyboard.type('First');
  await detail.getByLabel(/^Results in numbers/).click();
  await expect(saved(page)).toBeVisible();
  await page.keyboard.type('3 weeks');
  await expect(detail.getByLabel(/^Results in numbers/)).toHaveValue('3 weeks');
  await expect(text).toHaveValue('First');

  await add.click();
  await expect(text).toBeFocused();
  await expect(text).toHaveValue('');
  await page.keyboard.type('Second');
  await detail.getByRole('button', { name: 'Done' }).click();
  const bullets = detail.getByRole('list', { name: 'Bullets' }).locator('> li');
  await expect(bullets).toHaveCount(3);
  await expect(bullets.nth(1)).toContainText('First');
  await expect(bullets.nth(2)).toContainText('Second');
});

test('fast moves add up, and the open entry stays open with its unsaved text', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'experience');
  const start = page.getByRole('article').getByLabel(/^Start/);
  await start.fill('last summer');
  await page.getByRole('button', { name: /^Move “Teaching assistant/ }).focus();
  await page.keyboard.press('Alt+ArrowDown');
  await page.keyboard.press('Alt+ArrowDown');
  await expect(items(page, 'Experience').nth(2)).toContainText('Teaching assistant');
  await expect
    .poll(async () => {
      const yaml = await stored();
      return yaml.indexOf('Hochschule Aaregg') < yaml.indexOf('Universität Reusstal');
    })
    .toBe(true);
  await expect(items(page, 'Experience').nth(2)).toContainText('Teaching assistant');
  await expect(start).toHaveValue('last summer');
});

test('a thesis grade without a title says what is missing', async ({ app, page }) => {
  await openJane(app, page, 'education');
  const detail = page.getByRole('article');
  await detail.getByLabel('Thesis grade').fill('5.5');
  await page.keyboard.press('Tab');
  await expect(detail.getByRole('alert')).toContainText('in at least one language');
});

test('a profile broken outside keeps the text on the page, and saves it once fixed', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'experience');
  const good = await stored();
  const place = page.getByRole('article').getByLabel(/^Place/);
  await place.fill('Zug');
  await writeFile(join(folder, 'profile/profile.yaml'), 'person: [');
  await expect(page.getByText(/^career-aid can't read profile\.yaml any more/)).toBeVisible();
  await expect(place).toHaveValue('Zug');
  await writeFile(join(folder, 'profile/profile.yaml'), good);
  await expect(page.getByText(/^career-aid can't read profile\.yaml any more/)).toHaveCount(0);
  await place.press('Enter');
  await expect.poll(stored).toContain('location: Zug');
});

test('opening another workspace asks before unsaved text goes', async ({ app, page }) => {
  await openJane(app, page, 'experience');
  const start = page.getByRole('article').getByLabel(/^Start/);
  await start.fill('last summer');
  await page.getByRole('button', { name: /Switch or manage workspaces/ }).click();
  await answerFolderDialog(app, null);
  await page.getByRole('menuitem', { name: 'Open another folder…' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await expect(start).toHaveValue('last summer');
});

test('personal details are saved, a wrong email says so, and the photo stays', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'personal', (yaml) =>
    yaml.replace('lastName: Doe', 'lastName: Doe\n  photo: photo.jpg'),
  );
  const detail = page.getByRole('article', { name: 'Personal' });
  expect(await accessibilityViolations(page)).toEqual([]);
  await detail.getByLabel('Town').fill('Zug');
  await page.keyboard.press('Tab');
  await expect.poll(stored).toContain('city: Zug');
  expect(await stored()).toContain('photo: photo.jpg');

  await detail.getByLabel('Date of birth').fill('3/5/2001');
  await page.keyboard.press('Tab');
  await expect(detail.getByRole('alert')).toContainText('Enter day, month and year');
  await detail.getByLabel('Date of birth').fill('3.5.2001');
  await page.keyboard.press('Tab');
  await expect.poll(stored).toContain('birthDate: 2001-05-03');

  await detail.getByLabel('Email').fill('jane');
  await page.keyboard.press('Tab');
  await expect(detail.getByRole('alert')).toContainText('Enter an email address');
  expect(await stored()).toContain('email: jane.doe@example.com');
});

test('a skill without evidence says so; ticking an entry links it, also an unconfirmed one', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'skills', (yaml) =>
    yaml
      .replace(/(name: Python[\s\S]*?evidence: )\[.*\]/, '$1[]')
      .replace(
        /(id: 01M8R9W9Z8JANE000000000401\n\s+provenance: ).*/,
        '$1{ source: cv-import, verified: false }',
      ),
  );
  const python = items(page, 'Skills').filter({ hasText: 'Python' });
  await expect(python).toContainText('No evidence linked');
  await expect(items(page, 'Skills').filter({ hasText: 'SQL' })).not.toContainText('No evidence');
  const detail = page.getByRole('article', { name: 'Python' });
  await detail.getByRole('button', { name: 'Link evidence…' }).click();
  const dialog = page.getByRole('dialog', { name: 'What proves “Python”?' });
  await dialog.getByRole('searchbox').fill('dashboard');
  await expect(dialog.getByRole('checkbox')).toHaveCount(1);
  await expect(dialog.getByText('Not confirmed')).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);
  const dashboard = dialog.getByRole('checkbox', { name: 'Transit delay dashboard' });
  // Ticked and unticked in one go: the second click undoes the first.
  await dashboard.dblclick();
  await expect(dashboard).not.toBeChecked();
  await dashboard.click();
  await expect(dashboard).toBeChecked();
  await expect
    .poll(stored)
    .toMatch(/name: Python[\s\S]*?evidence: \[ ?01M8R9W9Z8JANE000000000401 ?\]/);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(python).not.toContainText('No evidence linked');

  await detail.getByRole('button', { name: 'Unlink “Transit delay dashboard”' }).click();
  await expect(python).toContainText('No evidence linked');
  await expect(detail.getByRole('heading', { name: 'Evidence' })).toBeFocused();
});

test('a new skill waits for its category, and an imported language for Confirm', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'skills', (yaml) =>
    yaml.replace(
      /(id: 01M8R9W9Z8JANE000000000602\n\s+provenance: ).*/,
      '$1{ source: cv-import, verified: false }',
    ),
  );
  const badge = page.getByRole('link', { name: /^Profile/ });
  await expect(badge).toContainText('1 entry not confirmed');
  await page.getByRole('button', { name: 'Add a skill' }).click();
  await page.keyboard.type('Kotlin');
  const detail = page.getByRole('article');
  await openPage(page, /^Languages/);
  const dialog = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await expect(detail.getByRole('alert')).toHaveText('Fill this in to save the entry.');
  await detail.getByRole('combobox', { name: /^Category/ }).click();
  await page.getByRole('option', { name: 'Programming language' }).click();
  await expect(items(page, 'Skills')).toHaveCount(14);

  await openPage(page, /^Languages/);
  await items(page, 'Languages').filter({ hasText: 'English' }).click();
  await detail.getByRole('button', { name: 'Confirm' }).click();
  await expect(detail.getByText('Not confirmed')).toHaveCount(0);
  await expect(badge).not.toContainText('not confirmed');
});

test('hints say what would make an entry stronger, and go once it is there', async ({
  app,
  page,
}) => {
  await openJane(app, page, 'projects');
  await items(page, 'Projects').filter({ hasText: 'Climbing' }).click();
  const detail = page.getByRole('article', { name: 'Climbing gym booking app' });
  await expect(detail.getByText(/^No link yet/)).toBeVisible();
  await expect(detail.getByText(/^No result or number yet/)).toBeVisible();
  await detail.getByLabel('Website (link)').fill('climbing.example.com');
  await page.keyboard.press('Tab');
  await expect(detail.getByText(/^No link yet/)).toHaveCount(0);
});

test('every page opens without accessibility problems', async ({ app, page }) => {
  await openJane(app, page, 'personal');
  for (const name of [
    'headline',
    'experience',
    'education',
    'projects',
    'skills',
    'languages',
    'certificates',
    'awards',
    'volunteering',
    'publications',
    'references',
    'interests',
    'links',
  ]) {
    await goTo(page, `/profile/${name}`);
    const empty = name === 'volunteering' || name === 'publications';
    await expect(empty ? page.getByText(/^No .* yet$/) : page.getByRole('article')).toBeVisible();
    expect(await accessibilityViolations(page), name).toEqual([]);
  }
});
