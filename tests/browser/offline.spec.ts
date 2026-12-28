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
  await page
    .locator('#attachmentInput')
    .setInputFiles({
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
  await page
    .locator('#archiveFile')
    .setInputFiles({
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
      await page
        .locator('#archiveFile')
        .setInputFiles({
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
