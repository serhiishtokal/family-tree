import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { read } from '../../src/formats/archive';
import { CHART_KINDS } from '../../src/studio/state/viewKinds';

const app = pathToFileURL(resolve('dist/FamilyTree.html')).href;
const ged =
  '0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Casey /Example/\n2 GIVN Casey\n2 SURN Example\n2 _MARNM Sample\n1 BIRT\n2 DATE ABT 1980\n2 SOUR @S1@\n1 FAMS @F1@\n0 @I2@ INDI\n1 NAME Robin /Example/\n1 FAMC @F1@\n0 @F1@ FAM\n1 HUSB @I1@\n1 CHIL @I2@\n0 @S1@ SOUR\n1 TITL Sample source\n0 TRLR';
const act = (page: Page, name: string) => page.locator('[data-act="' + name + '"]:visible').first();
const submit = (page: Page) => page.locator('#form [type="submit"]').click();
async function load(page: Page, data = ged) {
  await act(page, 'import').click();
  await page
    .locator('#gedFile')
    .setInputFiles({ name: 'Example.ged', mimeType: 'text/plain', buffer: Buffer.from(data) });
  await submit(page);
  await expect(page.locator('#brand')).toBeVisible();
}
async function download(page: Page, action: string) {
  const event = page.waitForEvent('download');
  await act(page, action).click();
  return await event;
}

test.use({ offline: true, viewport: { width: 1440, height: 900 }, locale: 'en-US', actionTimeout: 5000 });
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (err) => {
    throw err;
  });
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) throw Error('Network access');
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text().slice(0, 200));
  });
  await page.goto(app);
  await expect(page.locator('#welcome')).toBeVisible();
});

test('create, link, edit, delete and undo', async ({ page }) => {
  await act(page, 'newTree').click();
  await page.locator('#f_title').fill('Test');
  await submit(page);
  await act(page, 'add').click();
  await page.locator('#f_given').fill('Sam');
  await submit(page);
  await act(page, 'relative').click();
  await page.locator('#f_given').fill('Jo');
  await submit(page);
  await expect(page.locator('.card')).toHaveCount(2);
  await act(page, 'edit').click();
  await page.locator('#f_given').fill('Joey');
  await submit(page);
  await expect(page.locator('.card.selected')).toContainText('Joey');
  await act(page, 'more').click();
  await act(page, 'delete').click();
  await submit(page);
  await expect(page.locator('.card')).toHaveCount(1);
  await act(page, 'undo').click();
  await expect(page.locator('.card')).toHaveCount(2);
  await act(page, 'undo').click();
  await expect(page.locator('#inspector h2')).toHaveText('Jo');
});

test('imports GEDCOM, edits in Studio, keeps original media and reopens standalone', async ({
  page,
}, info) => {
  await load(page);
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  );
  await act(page, 'more').click();
  await act(page, 'addPhoto').click();
  await page.locator('#upload').setInputFiles({ name: 'original.png', buffer: png, mimeType: 'image/png' });
  await submit(page);
  await expect(page.locator('#inspector img').first()).toHaveAttribute('src', /^blob:/);
  await page.locator('[data-id="Records"]').click();
  await act(page, 'attach').click();
  await page.locator('#attachmentInput').setInputFiles({
    name: 'album.zip',
    buffer: Buffer.from('test attachment'),
    mimeType: 'application/zip',
  });
  await submit(page);
  await page.locator('#nav [data-id="studio"]').click();
  await submit(page);
  await expect(page.locator('.tree-name')).toHaveValue('Example');
  await page.locator('#field-given').fill('Morgan');
  await page.locator('.archiveReturn').click();
  await page.locator('.studio-transfer .btn-primary').click();
  await expect(page.locator('#inspector h2')).toContainText('Morgan');
  const backup = await download(page, 'exportArchive');
  expect(backup.suggestedFilename()).toBe('Example.familytree');
  const db = await read(new Uint8Array(readFileSync(await backup.path())));
  expect(db.trees[0].ged).toContain('2 _MARNM Sample');
  expect(db.trees[0].ged).toContain('2 SOUR @S1@');
  expect(db.trees[0].ged).toContain('1 CHIL @I2@');
  expect(Buffer.from(Object.values(db.binaries)[0].bytes)).toEqual(png);
  expect(Buffer.from(db.trees[0].attachments[0].bytes).toString()).toBe('test attachment');
  await act(page, 'files').click();
  const copy = await download(page, 'save');
  const file = info.outputPath('copy.html');
  await copy.saveAs(file);
  await page.goto(pathToFileURL(file).href);
  await expect(page.locator('#inspector h2')).toContainText('Morgan');
  await page.locator('[data-id="Records"]').click();
  await expect(page.locator('.attached')).toContainText('album.zip');
  await expect(page.locator('#inspector img').first()).toHaveAttribute('src', /^blob:/);
  await page.goto(app);
  await page.locator('#archiveFile').setInputFiles({
    name: 'older.family.zip',
    buffer: readFileSync(await backup.path()),
    mimeType: 'application/zip',
  });
  await expect(page.locator('#brand')).toContainText('2 people');
});

test('archive password protects both export formats and wrong passwords allow retry', async ({
  page,
}, info) => {
  await load(page);
  await act(page, 'files').click();
  await act(page, 'protect').click();
  for (const field of ['password', 'again'])
    await page.locator('[name="' + field + '"]').fill('test only 2345');
  await submit(page);
  const backup = await download(page, 'exportArchive');
  const encrypted = readFileSync(await backup.path());
  expect(encrypted.includes(Buffer.from('manifest.json'))).toBe(false);
  await act(page, 'files').click();
  const copy = await download(page, 'save');
  const file = info.outputPath('protected.html');
  await copy.saveAs(file);
  for (const standalone of [true, false]) {
    await page.goto(standalone ? pathToFileURL(file).href : app);
    if (!standalone)
      await page.locator('#archiveFile').setInputFiles({
        name: 'Example.familytree',
        buffer: encrypted,
        mimeType: 'application/octet-stream',
      });
    await page.locator('[name="password"]').fill('incorrect');
    await submit(page);
    await expect(page.locator('#error')).toContainText('password');
    await page.locator('[name="password"]').fill('test only 2345');
    await submit(page);
    await expect(page.locator('#brand')).toContainText('2 people');
  }
});

test('Studio charts, calendar, timeline, reports and the example tree run offline', async ({ page }) => {
  await page.goto(app + '#demo&lang=en');
  await page.reload();
  await expect(page.locator('.tree-name')).toBeVisible();
  for (const kind of CHART_KINDS.flatMap((k) =>
    k === 'tree' ? ['tree:ancestors', 'tree:descendants', 'tree:full', 'tree:clan'] : [k],
  )) {
    const picker = page.locator('.view-picker select');
    await picker.selectOption(kind);
    await expect(picker).toHaveValue(kind);
    await expect(page.locator('.canvas-svg').first()).toBeVisible();
  }
  for (const name of ['Calendar', 'Timeline', 'List', 'Tree']) {
    const tab = page.locator('.segmented').getByRole('tab', { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('menuitem')).toHaveCount(10);
  await page.getByRole('menuitem', { name: /Family book/i }).click();
  await expect(page.locator('dialog[open]').first()).toBeVisible();
});
test('small screens retain both editors and a working return path', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await fits();
  await load(page);
  const close = act(page, 'closePanel');
  if (await close.isVisible()) await close.click();
  await fits();
  await page.locator('#nav [data-id="studio"]').click();
  await submit(page);
  await expect(page.locator('.archiveReturn')).toBeInViewport();
  await expect(page.locator('.toolbar-buttons .menu > button')).toBeInViewport();
  await fits();
  await page.locator('.archiveReturn').click();
  await expect(page.locator('#brand')).toContainText('2 people');
});

test('an unlinked Studio tree, calendar export, reports and merge tools', async ({ page }) => {
  await page.goto(app + '#demo&lang=en');
  await page.reload();
  await page.locator('.segmented').getByRole('tab', { name: 'Calendar' }).click();
  await page.getByRole('button', { name: 'Add to phone calendar' }).click();
  const calendar = page.waitForEvent('download');
  await page.locator('dialog[open] .btn-primary').click();
  expect(readFileSync(await (await calendar).path(), 'utf8')).toContain('BEGIN:VEVENT');
  await page.locator('.segmented').getByRole('tab', { name: 'Tree' }).click();
  await page.locator('button[title="Relationship"]').click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.keyboard.press('Escape');
  for (const option of [
    /Family statistics/,
    /Print & PDF/,
    /Merge with another tree/,
    /Export to GEDCOM/,
    /Auto-backups/,
  ]) {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name: option }).click();
    await expect(page.locator('dialog[open]').first()).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await page.locator('.archiveReturn').click();
  await page.locator('.studio-transfer .btn-primary').click();
  await expect(page.locator('#brand')).toContainText('people');
  const saved = await download(page, 'exportArchive');
  const library = await read(new Uint8Array(readFileSync(await saved.path())));
  expect(library.trees).toHaveLength(1);
  expect(library.trees[0].ged).toContain(' INDI');
});

test('large trees use a bounded number of cards, support overview, searching and pagination', async ({
  page,
}) => {
  const people = Array.from(
    { length: 1040 },
    (_, i) => '0 @I' + i + '@ INDI\n1 NAME Person /Example' + i + '/',
  );
  await load(page, ['0 HEAD', ...people, '0 TRLR'].join('\n'));
  await page.locator('#viewTools [data-id="all"]').click();
  await expect(page.locator('.counter')).toContainText('1040 of 1040');
  expect(await page.locator('.card').count()).toBeLessThan(35);
  await act(page, 'fit').click();
  await expect(page.locator('.overview')).toBeVisible();
  await page.locator('#search').fill('Example1038');
  await page.locator('#results .personRow').first().click();
  await expect(page.locator('.card.selected')).toContainText('Example1038');
  await page.locator('#nav [data-id="people"]').click();
  await expect(page.locator('.directory .personRow')).toHaveCount(100);
  await act(page, 'nextPage').click();
  await expect(page.locator('.pageNav').first()).toContainText('101–200');
  await page.locator('#search').fill('Example1038');
  await expect(page.locator('.directory .personRow')).toHaveCount(1);
});

const standalonePerson =
  '0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Tree /Example/\n1 NOTE Add father\n0 TRLR';
const card = (page: Page, id: string) => page.locator('#paper .card[data-id="' + id + '"]');

test('add parents from a card, link an existing person once and reopen the archive', async ({ page }) => {
  const data = standalonePerson.replace('0 TRLR', '0 @I2@ INDI\n1 NAME Parent /Test/\n1 SEX F\n0 TRLR');
  await load(page, data);
  const child = card(page, 'I1');
  await expect(child.locator('.parentSlot')).toHaveCount(2);
  await child.locator('.father').click();
  await expect(page.locator('#f_sex')).toHaveValue('M');
  await page.fill('#f_given', 'Alex');
  await submit(page);
  await expect(child.locator('.father')).toHaveCount(0);
  await expect(child.locator('.mother')).toBeVisible();
  await child.locator('.cardAdd').click();
  await page.locator('#menu [data-act="mother"]').click();
  await page.selectOption('#f_which', 'existing');
  await submit(page);
  await expect(page.locator('#error')).toContainText('Select the existing');
  await page.selectOption('#f_person', 'I2');
  await submit(page);
  await expect(page.locator('#brand')).toContainText('3 people · 1 family');
  await expect(child.locator('.parentSlot')).toHaveCount(0);
  await child.locator('.cardEdit').click();
  await expect(page.locator('#f_given')).toHaveValue('Tree');
  await page.fill('#f_given', 'Дитина');
  await submit(page);
  await child.locator('.cardPhoto').click();
  await page.locator('#upload').setInputFiles({
    name: 'portrait.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await submit(page);
  await expect(child.locator('img')).toHaveAttribute('src', /^blob:/);
  const backup = await download(page, 'exportArchive');
  const bytes = readFileSync(await backup.path());
  const db = await read(new Uint8Array(bytes));
  for (const field of ['1 HUSB @I3@', '1 WIFE @I2@', '1 CHIL @I1@', '1 FAMC @F1@'])
    expect(db.trees[0].ged.split(field)).toHaveLength(2);
  await page.reload();
  await page
    .locator('#archiveFile')
    .setInputFiles({ name: 'Example.familytree', mimeType: 'application/octet-stream', buffer: bytes });
  await expect(child).toContainText('Дитина');
  await expect(child.locator('.parentSlot')).toHaveCount(0);
  await expect(page.locator('#brand')).toContainText('3 people · 1 family');
  await expect(child.locator('img')).toHaveAttribute('src', /^blob:/);
});

test('one-way sibling links, role changes and undo refresh every affected card', async ({ page }) => {
  const data = ged
    .replace('1 NAME Casey /Example/', '1 NAME Casey /Example/\n1 SEX M')
    .replace('0 @F1@ FAM', '0 @I3@ INDI\n1 NAME River /Example/\n1 FAMC @F1@\n0 @F1@ FAM');
  await load(page, data);
  const child = card(page, 'I2');
  await child.locator('.mother').click();
  await expect(page.locator('#sharedParent')).toContainText('River');
  await page.fill('#f_given', 'Morgan');
  await submit(page);
  await expect(card(page, 'I3').locator('.parentSlot')).toHaveCount(0);
  await act(page, 'undo').click();
  await expect(child.locator('.mother')).toBeVisible();
  await card(page, 'I1').locator('.cardEdit').click();
  await page.selectOption('#f_sex', 'F');
  await submit(page);
  await expect(child.locator('.father')).toBeVisible();
  await expect(child.locator('.mother')).toHaveCount(0);
  await child.locator('.father').click();
  await page.fill('#f_given', 'Morgan');
  await submit(page);
  const backup = await download(page, 'exportArchive');
  const db = await read(new Uint8Array(readFileSync(await backup.path())));
  expect(db.trees[0].ged).toContain('1 WIFE @I1@');
  expect(db.trees[0].ged).toContain('1 HUSB @I4@');
});

test('dragging a card skips the click, and a narrow screen keeps the parent and sibling controls usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await load(page, standalonePerson);
  const root = card(page, 'I1');
  const hit = await root.locator('.personHit').boundingBox();
  await page.mouse.move(hit!.x + 70, hit!.y + 40);
  await page.mouse.down();
  await page.mouse.move(hit!.x + 100, hit!.y + 40, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#inspector')).toBeHidden();
  await root.locator('.mother').click();
  await page.fill('#f_given', 'Parent');
  await submit(page);
  await root.locator('.cardAdd').click();
  await page.locator('#menu [data-act=sibling]').click();
  await expect(page.locator('#f_kind')).toHaveValue('sibling');
  await page.fill('#f_given', 'Sibling');
  await submit(page);
  await expect(page.locator('#paper .card')).toHaveCount(3);
  await expect(root.locator('.father')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('Ukrainian archive editing and Studio share the preference and preserve user text', async ({ page }) => {
  await page.selectOption('#welcome .language', 'uk');
  await page.reload();
  await expect(page.locator('#welcomeTitle')).toHaveText('Родинний архів');
  await load(page, standalonePerson);
  await expect(page.locator('#brand')).toContainText('1 особа');
  await expect(page.locator('#inspector h2')).toHaveText('Tree Example');
  await expect(page.locator('.prose')).toHaveText('Add father');
  await card(page, 'I1').locator('.father').click();
  await expect(page.locator('#form h2')).toHaveText('Додати батька');
  await submit(page);
  await expect(page.locator('#error')).toContainText('Введіть ім’я');
  await act(page, 'cancel').click();
  await act(page, 'files').click();
  await act(page, 'help').click();
  await expect(page.locator('.guide')).toContainText('Додати матір');
  await act(page, 'cancel').click();
  await page.locator('#nav [data-id=people]').click();
  await page.selectOption('#filter', 'Unlinked');
  await expect(page.locator('.directory')).toContainText('Tree Example');
  await page.locator('#nav [data-id=studio]').click();
  await submit(page);
  await expect(page.locator('.archiveReturn')).toHaveAttribute('aria-label', 'Архів');
  await page.locator('.view-picker select').selectOption('family');
  const slots = page.locator('.parent-slots');
  await expect(slots.locator('[role=button]')).toHaveCount(2);
  await page.locator('.canvas-svg .card').first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Додати батька' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Додати матір' })).toBeVisible();
  await page.keyboard.press('Escape');
  await slots.locator('.mother').click();
  const picker = page.locator('dialog[open]');
  await picker.locator('input').first().fill('Мати');
  await picker.locator('button[type=submit]').click();
  await expect(slots.locator('[aria-label="Додати матір · Tree Example"]')).toHaveCount(0);
  await expect(slots.locator('[aria-label="Додати батька · Tree Example"]')).toBeVisible();
  await page.locator('.settings > button').click();
  await page.locator('.settings-popover').getByText('English').click();
  await expect(page.locator('.archiveReturn')).toHaveAttribute('aria-label', 'Archive');
  await page.locator('.archiveReturn').click();
  await page.locator('.studio-transfer .btn-primary').click();
  await expect(page.locator('#tools .language')).toHaveValue('en');
  await expect(page.locator('#paper')).toContainText('Мати');
  await expect(page.locator('#inspector h2')).toHaveText('Tree Example');
  await page.selectOption('#tools .language', 'uk');
  await expect(card(page, 'I1').locator('.father')).toHaveText('Додати батька');
  const backup = await download(page, 'exportArchive');
  const db = await read(new Uint8Array(readFileSync(await backup.path())));
  expect(db.trees[0].ged).toContain('1 NOTE Add father');
  expect(db.trees[0].ged).toContain('1 NAME Tree /Example/');
});

test('unresolved links stay unresolved when adding someone to another branch', async ({ page }) => {
  const data = standalonePerson.replace(
    '0 TRLR',
    '0 @I3@ INDI\n1 NAME Other\n1 FAMC @F2@\n0 @F2@ FAM\n1 CHIL @I3@\n1 HUSB @I2@\n0 TRLR',
  );
  await load(page, data);
  await page.locator('#viewTools [data-id=all]').click();
  await expect(card(page, 'I3').locator('.parentSlot')).toHaveCount(0);
  await card(page, 'I1').locator('.mother').click();
  await page.fill('#f_given', 'Parent');
  await submit(page);
  await expect(card(page, 'I3').locator('.parentSlot')).toHaveCount(0);
  await expect(card(page, 'I4')).toBeVisible();
  const backup = await download(page, 'exportArchive');
  const db = await read(new Uint8Array(readFileSync(await backup.path())));
  expect(db.trees[0].ged).toContain('1 HUSB @I2@');
  expect(db.trees[0].ged).not.toContain('0 @I2@ INDI');
});

test('a shared parent cannot be a descendant of a sibling', async ({ page }) => {
  const data = [
    '0 HEAD',
    '0 @I1@ INDI',
    '1 NAME One',
    '0 @I2@ INDI',
    '1 NAME Two',
    '0 @I3@ INDI',
    '1 NAME Three',
    '0 @F1@ FAM',
    '1 CHIL @I1@',
    '1 CHIL @I2@',
    '0 @F2@ FAM',
    '1 WIFE @I2@',
    '1 CHIL @I3@',
    '0 TRLR',
  ].join('\n');
  await load(page, data);
  await card(page, 'I1').locator('.father').click();
  await page.selectOption('#f_which', 'existing');
  await page.selectOption('#f_person', 'I3');
  await submit(page);
  await expect(page.locator('#error')).toContainText('own ancestor');
  await act(page, 'cancel').click();
  await expect(card(page, 'I1').locator('.parentSlot')).toHaveCount(2);
  await expect(page.locator('#brand')).toContainText('3 people · 2 families');
});
