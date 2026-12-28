import { test, expect, type Page, type Locator } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CHART_KINDS } from '../../src/app/state/viewKinds';
import { deserializeArchive } from '../../src/app/file/format';
import { zipSync, strToU8 } from 'fflate';

const app = pathToFileURL(resolve('dist/FamilyTree.html')).href;
const child =
  '0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Tree /Example/\n2 _MARNM Sample\n1 BIRT\n2 DATE 8 FEB 1980\n2 PLAC Testville\n2 SOUR @S1@\n3 PAGE 8\n1 NOTE Add father\n0 @S1@ SOUR\n1 TITL Sample source\n0 TRLR';
const sibling = child.replace(
  '0 TRLR',
  '0 @I2@ INDI\n1 NAME River /Example/\n1 FAMC @F1@\n0 @F1@ FAM\n1 CHIL @I1@\n0 TRLR',
);
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);
const portrait = { name: 'portrait.png', mimeType: 'image/png', buffer: png };
const gedFile = (data: string) => ({
  name: 'Example.ged',
  mimeType: 'text/plain',
  buffer: Buffer.from(data),
});
const dialog = (p: Page) => p.locator('dialog[open]').last();
const accept = (p: Page) => dialog(p).locator('.btn-primary').last().click();
const nav = (p: Page, name: string) => p.locator('.view-bar').getByRole('tab', { name, exact: true }).click();
const tab = (p: Page, name: RegExp) => p.locator('.editor').getByRole('tab', { name }).click();
const undo = (p: Page) => p.locator('.toolbar-buttons > button').first().click();
const redo = (p: Page) => p.locator('.redo-btn').click();
const menu = async (p: Page, name: RegExp) => {
  await p.locator('.toolbar-buttons .menu > button').click();
  await p.locator('.menu-list').getByRole('menuitem', { name }).click();
};
async function load(p: Page, data = child) {
  await p.locator('#import-file').setInputFiles(gedFile(data));
  await accept(p);
  await expect(p.locator('.canvas-svg')).toBeVisible();
}
async function open(p: Page, bytes: Buffer, name = 'Sample.familytree') {
  const pick = p.waitForEvent('filechooser');
  await p.locator('.welcome .btn-primary').click();
  await (await pick).setFiles({ name, buffer: bytes, mimeType: 'application/octet-stream' });
}
async function download(p: Page, action: () => Promise<unknown>) {
  const pending = p.waitForEvent('download');
  await action();
  const d = await pending;
  return { bytes: readFileSync(await d.path()), name: d.suggestedFilename() };
}
const save = (p: Page) => download(p, () => p.locator('.toolbar-buttons .btn-primary').click());
const addRelative = async (p: Page, button: Locator, name: string) => {
  await button.click();
  await dialog(p).locator('input').first().fill(name);
  await accept(p);
};

test.use({ offline: true, viewport: { width: 1440, height: 900 }, locale: 'en-US', actionTimeout: 5000 });
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (err) => {
    throw err;
  });
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) throw Error('Unexpected request');
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined });
  });
  await page.goto(app);
  await expect(page.locator('.welcome')).toBeVisible();
});

test('one workspace, ten charts, shared selection, reports and calendar export', async ({ page: p }) => {
  await expect(p.locator('body')).not.toContainText(/studio|kinmap/i);
  await p.locator('.welcome .btn-ghost').click();
  for (const kind of CHART_KINDS.flatMap((k) =>
    k === 'tree' ? ['tree:ancestors', 'tree:descendants', 'tree:full', 'tree:clan'] : [k],
  )) {
    await p.locator('.view-picker select').selectOption(kind);
    await expect(p.locator('.canvas-svg')).toBeVisible();
  }
  await p.locator('.view-picker select').selectOption('family');
  await p.locator('.card.focus').click();
  const value = await p.inputValue('#field-given');
  for (const name of ['People', 'Timeline', 'Calendar', 'Tree']) {
    await nav(p, name);
    await expect(p.locator('#field-given')).toHaveValue(value);
  }
  await nav(p, 'Calendar');
  await p.getByRole('button', { name: 'Add to phone calendar' }).click();
  const ics = await download(p, () => accept(p));
  expect(ics.name).toMatch(/\.ics$/);
  expect(ics.bytes.toString()).toContain('BEGIN:VEVENT');
  await nav(p, 'Reports');
  for (const item of [
    /Family statistics/,
    /Family book/,
    /Relationship/,
    /Data check/,
    /Merge with another tree/,
    /Print & PDF/,
  ]) {
    await p.locator('.report-grid').getByRole('button', { name: item }).click();
    await expect(dialog(p)).toBeVisible();
    await p.keyboard.press('Escape');
  }
});

test('create, add father and mother, edit, delete, undo and redo', async ({ page: p }) => {
  await p.locator('.welcome-tools button').first().click();
  await dialog(p).locator('input').fill('Example');
  await accept(p);
  await dialog(p).locator('input').first().fill('Robin');
  await accept(p);
  await expect(p.locator('.parent-slots [role=button]')).toHaveCount(2);
  await addRelative(p, p.locator('.parent-slots .father'), 'Sam');
  await expect(p.locator('[aria-label="Add father · Robin"]')).toHaveCount(0);
  await addRelative(p, p.locator('[aria-label="Add mother · Robin"]'), 'Jo');
  await expect(p.locator('.card')).toHaveCount(3);
  await p.locator('[aria-label="Edit person · Sam"]').click();
  await p.fill('#field-given', 'Samuel');
  await p.locator('.editor-head-actions .icon-btn-danger').click();
  await dialog(p).locator('.btn-danger').click();
  await expect(p.locator('.card')).toHaveCount(2);
  await undo(p);
  await expect(p.locator('.card')).toHaveCount(3);
  await expect(p.locator('.canvas')).toContainText('Samuel');
  await redo(p);
  await expect(p.locator('.card')).toHaveCount(2);
  await undo(p);
  const result = await save(p);
  expect(result.name).toBe('Example.familytree');
  await p.reload();
  await open(p, result.bytes);
  await expect(p.locator('.card')).toHaveCount(3);
  await expect(p.locator('.canvas')).toContainText('Samuel');
});

test('link an existing parent once, retain names and share one history across views', async ({ page: p }) => {
  await load(p, child.replace('0 TRLR', '0 @I2@ INDI\n1 NAME Parent /Test/\n1 SEX F\n0 TRLR'));
  await p.locator('.card-tools [aria-label^="Add relative"]').click();
  await p.getByRole('menuitem', { name: 'Add mother' }).click();
  await dialog(p).getByText('Existing person').click();
  await dialog(p).getByRole('searchbox').fill('Parent');
  await dialog(p).locator('.picker-existing button').click();
  await expect(p.locator('.identity small')).toContainText('2 people');
  await expect(p.locator('.card')).toHaveCount(2);
  await nav(p, 'Sources');
  await expect(p.locator('.collection')).toContainText('Citations · 1');
  await p.locator('.source-card summary').first().click();
  await p.locator('.source-link').click();
  await expect(p.locator('.records')).toContainText('Sample source');
  await tab(p, /Main/);
  await expect(p.locator('#field-married')).toHaveValue('Sample');
  await p.fill('#field-given', 'Updated');
  await nav(p, 'Tree');
  await expect(p.locator('.canvas')).toContainText('Updated');
  await undo(p);
  await expect(p.locator('#field-given')).toHaveValue('Tree');
  await undo(p);
  await expect(p.locator('.card')).toHaveCount(1);
});

test('original portrait, ZIP attachment, contacts, source and standalone HTML survive a full round trip', async ({
  page: p,
}, info) => {
  await load(p);
  await p.locator('.card-tools [aria-label*="photo"]').first().click();
  await p.locator('.photos input[type=file]').setInputFiles(portrait);
  await expect(p.locator('.photo-thumb')).toHaveCount(1);
  await tab(p, /Records/);
  const album = Buffer.from(zipSync({ 'note.txt': strToU8('example') }));
  await p
    .locator('.records input')
    .setInputFiles({ name: 'album.zip', mimeType: 'application/zip', buffer: album });
  await expect(p.locator('.file-row')).toContainText('album.zip');
  await tab(p, /Life/);
  await p.fill('#field-email', 'test@example.org');
  await p.fill('#field-address', 'Example place');
  await nav(p, 'Media');
  const original = await download(p, () => p.locator('.media-strip a').click());
  expect(original.bytes).toEqual(png);
  const attached = await download(p, () => p.locator('.file-row button').click());
  expect(attached.bytes).toEqual(album);
  const { bytes } = await save(p);
  const { archive, media } = await deserializeArchive(bytes);
  const person = Object.values(archive.active.people)[0];
  expect(person.email).toBe('test@example.org');
  expect(person.address).toBe('Example place');
  expect(Buffer.from(media[person.photos![0].id])).toEqual(png);
  expect(Buffer.from(media[person.attachments![0].id])).toEqual(album);
  const html = await download(p, () => menu(p, /standalone HTML/));
  const path = info.outputPath('copy.html');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(path, html.bytes);
  await p.goto(pathToFileURL(path).href);
  await expect(p.locator('.tree-name')).toHaveValue('Example');
  await nav(p, 'Media');
  await expect(p.locator('.file-row')).toContainText('album.zip');
  await expect(p.locator('.media-strip img')).toHaveAttribute('src', /^blob:/);
  await nav(p, 'Sources');
  await expect(p.locator('.collection')).toContainText('Sample source');
});

test('multiple trees, shared history, save as and selection after reopening', async ({ page: p }) => {
  await load(p);
  await menu(p, /Add another tree/);
  await dialog(p).locator('input').fill('Second');
  await accept(p);
  await expect(p.locator('.tree-name')).toHaveValue('Second');
  await undo(p);
  await expect(p.locator('.tree-name')).toHaveValue('Example');
  await redo(p);
  await expect(p.locator('.tree-name')).toHaveValue('Second');
  await p.locator('.tree-selector select').selectOption({ label: 'Example' });
  await expect(p.locator('.card')).toHaveCount(1);
  const backup = await download(p, () => menu(p, /Save as/));
  await p.reload();
  await open(p, backup.bytes);
  await expect(p.locator('.tree-name')).toHaveValue('Example');
  await p.locator('.tree-selector select').selectOption({ label: 'Second' });
  await expect(p.locator('.tree-name')).toHaveValue('Second');
  await expect(p.locator('.workspace-empty')).toBeVisible();
});

test('encrypted archives and standalone files retry an incorrect password', async ({ page: p }, info) => {
  await load(p);
  await menu(p, /File password/);
  for (const input of await dialog(p).locator('input[type=password]').all())
    await input.fill('test only 2345');
  await dialog(p).locator('input[type=checkbox]').check();
  await accept(p);
  const backup = await save(p);
  expect(backup.bytes.includes(Buffer.from('manifest.json'))).toBeFalsy();
  const html = await download(p, () => menu(p, /standalone HTML/));
  const path = info.outputPath('protected.html');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(path, html.bytes);
  for (const standalone of [true, false]) {
    await p.goto(standalone ? pathToFileURL(path).href : app);
    if (!standalone) await open(p, backup.bytes);
    await dialog(p).locator('input[type=password]').fill('incorrect');
    await accept(p);
    await expect(dialog(p)).toContainText('Wrong password');
    await dialog(p).locator('input[type=password]').fill('test only 2345');
    await accept(p);
    await expect(p.locator('.tree-name')).toHaveValue('Example');
  }
});

test('only current archives can open and earlier files are never converted', async ({ page: p }) => {
  const bytes = Buffer.from(
    zipSync({ 'manifest.json': strToU8(JSON.stringify({ format: 'family-archive', version: 1 })) }),
  );
  await open(p, bytes);
  await expect(p.getByText('This version of the archive is unsupported.', { exact: false })).toBeVisible();
  await expect(p.locator('.welcome')).toBeVisible();
  await expect(p.locator('.view-bar')).toHaveCount(0);
  await load(p);
  const result = await save(p);
  expect(result.name).toBe('Example.familytree');
});

test('Ukrainian preference, help and interface text stay separate from genealogy records', async ({
  page: p,
}) => {
  await p.locator('.welcome-language').selectOption('uk');
  await p.reload();
  await expect(p.locator('.welcome h1')).toContainText('Ваше родинне дерево');
  await load(p);
  await p.locator('.parent-slots .father').click();
  await expect(dialog(p)).toContainText('Додати батька');
  await p.keyboard.press('Escape');
  await p.locator('.card.focus').click();
  await expect(p.locator('#field-given')).toHaveValue('Tree');
  await tab(p, /Життя/);
  await expect(p.locator('.tab-panel textarea').last()).toHaveValue('Add father');
  await menu(p, /Клавіші/);
  await expect(dialog(p)).toContainText('.familytree');
  await p.keyboard.press('Escape');
  await p.locator('.settings>button').click();
  await p.locator('.settings-popover').getByText('English').click();
  await p.keyboard.press('Escape');
  await expect(p.locator('.tab-panel textarea').last()).toHaveValue('Add father');
  await nav(p, 'Media');
  await expect(p.locator('.collection')).toContainText('No matches');
});

test('a shared parent is attached to every sibling and undo removes it', async ({ page: p }) => {
  await load(p, sibling);
  await p.locator('[aria-label="Add father · Tree Example"]').click();
  await expect(dialog(p)).toContainText('River Example');
  await dialog(p).locator('input').first().fill('Rowan');
  await accept(p);
  const backup = await save(p);
  const { archive } = await deserializeArchive(backup.bytes);
  const family = Object.values(archive.active.families)[0];
  expect(family.partners).toHaveLength(1);
  expect(family.children).toHaveLength(2);
  await undo(p);
  await expect(p.locator('.identity small')).toContainText('2 people');
});

test('unresolved links suppress misleading shortcuts', async ({ page: p }) => {
  await load(p, sibling.replace('1 CHIL @I1@', '1 CHIL @I1@\n1 HUSB @I9@'));
  await expect(p.locator('.parent-slots')).toHaveCount(0);
  await p.locator('.card.focus').click();
  await tab(p, /Records/);
  await expect(p.locator('.records')).toContainText('unresolved');
});

test('mobile chart, drag, context menu and editor tabs', async ({ page: p }) => {
  await p.setViewportSize({ width: 375, height: 760 });
  await load(p);
  await expect(p.locator('.redo-btn')).toBeVisible();
  const target = p.locator('.card.focus');
  const box = await target.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(180);
  await p.mouse.move(box!.x + 40, box!.y + 25);
  await p.mouse.down();
  await p.mouse.move(box!.x + 55, box!.y + 25, { steps: 5 });
  await p.mouse.up();
  await expect(p.locator('.editor')).toHaveCount(0);
  await target.click({ button: 'right' });
  await expect(p.getByRole('menuitem', { name: 'Add mother' })).toBeVisible();
  await p.keyboard.press('Escape');
  await target.click();
  await tab(p, /Records/);
  await expect(p.locator('.records')).toBeVisible();
  await p.locator('.editor-head-actions button').last().click();
  await expect(p.locator('.card.focus')).toBeInViewport();
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('browser recovery is opt-in and restores an entire archive with undo', async ({ page: p }) => {
  await load(p);
  await menu(p, /Browser recovery/);
  await accept(p);
  await expect(dialog(p)).toContainText('Restore');
  await p.keyboard.press('Escape');
  await p.locator('.card.focus').click();
  await p.fill('#field-given', 'Modified');
  await menu(p, /Auto-backups/);
  await dialog(p).getByRole('button', { name: 'Restore' }).first().click();
  await expect(p.locator('#field-given')).toHaveValue('Tree');
  await undo(p);
  await expect(p.locator('#field-given')).toHaveValue('Modified');
  await menu(p, /Close archive/);
  await accept(p);
  await expect(p.locator('.recent-item')).toHaveCount(1);
  await p.locator('.recent-item .btn-primary').click();
  await expect(p.locator('.canvas')).toContainText('Modified');
});

test('export a branch, exchange GEDCOM and open a merge preview', async ({ page: p }) => {
  await load(p);
  await p.locator('.card.focus').click({ button: 'right' });
  await p.getByRole('menuitem', { name: /Save branch/ }).click();
  const branch = await download(p, () => accept(p));
  expect(branch.name).toMatch(/\.familytree$/);
  const { archive } = await deserializeArchive(branch.bytes);
  expect(Object.keys(archive.active.people)).toHaveLength(1);
  await menu(p, /Export to GEDCOM/);
  const privacy = dialog(p).locator('input[type=checkbox]').first();
  await privacy.uncheck();
  const ged = await download(p, () => accept(p));
  expect(ged.bytes.toString()).toContain('2 SOUR @S1@');
  await menu(p, /Merge with another tree/);
  const pick = p.waitForEvent('filechooser');
  await dialog(p)
    .getByRole('button', { name: /Choose a file/ })
    .click();
  await (await pick).setFiles(gedFile(child.replace('Tree /Example/', 'New /Sample/')));
  await expect(dialog(p).locator('.merge-summary')).toBeVisible();
  await accept(p);
  await expect(p.locator('.identity')).toContainText('2 people');
});

test('bounded large-tree overview and searchable, paged people list', async ({ page: p }) => {
  const data = [
    '0 HEAD',
    ...Array.from(
      { length: 1100 },
      (_, i) => '0 @I' + (i + 1) + '@ INDI\n1 NAME Example' + (i + 1) + ' /Test/',
    ),
    '0 TRLR',
  ].join('\n');
  await load(p, data);
  await p.locator('.view-picker select').selectOption('singleTree');
  expect(await p.locator('.card').count()).toBeLessThan(80);
  await p.locator('.zoom-controls [title^="Show all"]').click();
  await expect(p.locator('.overview')).toBeVisible();
  await nav(p, 'People');
  await expect(p.locator('.people-list .person-row')).toHaveCount(100);
  await p.locator('.pagination button').last().click();
  await expect(p.locator('.pagination')).toContainText('2 / 11');
  await p.locator('.people-panel .search').fill('Example1038');
  await expect(p.locator('.people-list .person-row')).toHaveCount(1);
  await p.locator('.people-filters select').first().selectOption('photos');
  await expect(p.locator('.people-list .person-row')).toHaveCount(0);
});

test('keyboard actions commit a focused date, respect modal dialogs and preserve a save point', async ({
  page: p,
}) => {
  await load(p);
  await p.locator('.card.focus').press('Enter');
  await p.locator('#field-birth-date').fill('12 March 1970');
  const first = await download(p, () => p.keyboard.press('Control+s'));
  const { archive } = await deserializeArchive(first.bytes);
  expect(Object.values(archive.active.people)[0].birth?.date?.date).toEqual({ y: 1970, m: 3, d: 12 });
  await p.locator('#field-given').fill('Before');
  await save(p);
  await p.locator('#field-given').fill('After');
  await undo(p);
  await expect(p.locator('#field-given')).toHaveValue('Before');
  await p.locator('.card.focus').press('Shift+F10');
  await p.getByRole('menuitem', { name: 'Add mother' }).click();
  const files: string[] = [];
  p.on('download', (d) => files.push(d.suggestedFilename()));
  await p.keyboard.press('Control+s');
  await expect(dialog(p)).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('.status-text')).toHaveText('Not saved to file');
  expect(files).toEqual([]);
});

test('direct saves handle cancellation and edits during a pending write', async ({ page: p }) => {
  await load(p);
  await p.evaluate(() => {
    let attempt = 0;
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      value: async () => {
        if (++attempt === 1) throw new DOMException('Cancel', 'AbortError');
        if (attempt > 2) throw new Error('Already selected a file');
        return {
          name: 'Test.familytree',
          queryPermission: async () => 'granted',
          createWritable: async () => ({
            write: async (data: Uint8Array) => {
              if (!data.length) throw new Error('Empty file');
              if (attempt === 2) {
                attempt++;
                document.body.dataset.writing = 'true';
                await new Promise<void>((resolve) =>
                  document.addEventListener('complete-write', () => resolve(), { once: true }),
                );
              }
            },
            close: async () => {},
            abort: async () => {},
          }),
        };
      },
    });
  });
  const button = p.locator('.toolbar-buttons .btn-primary');
  await button.click();
  await expect(button).toBeEnabled();
  await expect(p.locator('.status-text')).toHaveText('Not saved to file');
  await button.click();
  await expect(button).toBeDisabled();
  await p.locator('.tree-name').fill('Second revision');
  await expect(p.locator('body')).toHaveAttribute('data-writing', 'true');
  await p.evaluate(() => document.dispatchEvent(new Event('complete-write')));
  await expect(button).toBeEnabled();
  await expect(p.locator('.status-text')).toHaveText('Not saved to file');
  await button.click();
  await expect(p.locator('.status-text')).toHaveText('Saved');
});

test('importing GEDZIP retains the exact image bytes and previews the original', async ({ page: p }) => {
  const ged = child
    .replace('1 BIRT', '1 OBJE @O1@\n1 BIRT')
    .replace('0 TRLR', '0 @O1@ OBJE\n1 FILE img/portrait.png\n2 FORM image/png\n0 TRLR');
  const buffer = Buffer.from(zipSync({ 'gedcom.ged': strToU8(ged), 'img/portrait.png': png }));
  await p.locator('#import-file').setInputFiles({ name: 'Example.gdz', mimeType: 'application/zip', buffer });
  await accept(p);
  await nav(p, 'Media');
  const image = p.locator('.media-strip img');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
  const { archive, media } = await deserializeArchive((await save(p)).bytes);
  const photo = Object.values(archive.active.people)[0].photos![0];
  expect(Buffer.from(media[photo.id])).toEqual(png);
});

test('a failed direct write leaves the archive editable and a retry writes the latest revision', async ({
  page: p,
}) => {
  await load(p);
  await p.evaluate(() => {
    let attempt = 0;
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      value: async () => ({
        name: 'Test.familytree',
        createWritable: async () => ({
          write: async () => {
            if (!attempt++) throw new Error('Failed to write');
          },
          close: async () => {},
          abort: async () => {
            document.body.dataset.aborted = 'true';
          },
        }),
      }),
    });
  });
  const button = p.locator('.toolbar-buttons .btn-primary');
  await button.click();
  await expect(p.locator('.status-text')).toHaveText('Save failed');
  await expect(p.locator('body')).toHaveAttribute('data-aborted', 'true');
  await p.locator('.tree-name').fill('Revised');
  await button.click();
  await expect(p.locator('.status-text')).toHaveText('Saved');
  await expect(p.locator('.tree-name')).toHaveValue('Revised');
});

test('GEDZIP preserves an undecodable image as a downloadable attachment', async ({ page: p }) => {
  const ged = child.replace('1 BIRT', '1 OBJE\n2 FILE img/unreadable.jpg\n1 BIRT');
  const original = new Uint8Array([0, 5, 8, 7]);
  const buffer = Buffer.from(zipSync({ 'gedcom.ged': strToU8(ged), 'img/unreadable.jpg': original }));
  await p.locator('#import-file').setInputFiles({ name: 'Example.gdz', mimeType: 'application/zip', buffer });
  await expect(dialog(p)).toContainText('as attachments');
  await accept(p);
  await nav(p, 'Media');
  const file = await download(p, () => p.locator('.file-row button').click());
  expect(file.name).toBe('unreadable.jpg');
  expect(file.bytes).toEqual(Buffer.from(original));
});

for (const sample of [
  {
    lang: 'en',
    tree: 'The Kovalenko family (fictional)',
    given: 'Oleksii',
    surname: 'Kovalenko',
    place: 'Vinnytsia',
    work: 'Software developer',
    city: 'Kyiv',
  },
  {
    lang: 'uk',
    tree: 'Родина Коваленків (вигадана)',
    given: 'Олексій',
    surname: 'Коваленко',
    place: 'Вінниця',
    work: 'Розробник програмного забезпечення',
    city: 'Київ',
  },
]) {
  test(
    'the built-in family uses ' + sample.lang + ' in the chart, editable profile, events and saved file',
    async ({ page: p }) => {
      await p.locator('.welcome-language').selectOption(sample.lang);
      await p.locator('.welcome .btn-ghost').click();
      await expect(p.locator('.tree-name')).toHaveValue(sample.tree);
      await expect(p.locator('.card.focus')).toContainText(sample.surname);
      await p.locator('.card.focus').click();
      await expect(p.locator('#field-given')).toHaveValue(sample.given);
      await expect(p.locator('#field-birth-place')).toHaveValue(sample.place);
      await tab(p, /Life|Життя/);
      await expect(p.locator('.editor')).toContainText(sample.work);
      const { archive } = await deserializeArchive((await save(p)).bytes);
      const tree = archive.active;
      const root = tree.people[tree.rootPersonId!];
      expect(Object.keys(tree.people)).toHaveLength(32);
      expect(Object.keys(tree.families)).toHaveLength(13);
      expect(root.events).toContainEqual(
        expect.objectContaining({ type: 'work', place: sample.city, title: sample.work }),
      );
      const data = JSON.stringify(tree);
      expect(data).not.toMatch(/Демидов|Самарканд|Программист|Алексей/);
      if (sample.lang === 'en') expect(data).not.toMatch(/\p{Script=Cyrillic}/u);
      else expect(data).not.toMatch(/[ыёэъ]/iu);
    },
  );
}
test('example deep links choose Ukrainian or fall back to English', async ({ page: p }) => {
  for (const [lang, given] of [
    ['uk', 'Олексій'],
    ['en', 'Oleksii'],
    ['ru', 'Oleksii'],
    ['uz', 'Oleksii'],
  ]) {
    await p.goto('about:blank');
    await p.goto(app + '#demo&card&lang=' + lang);
    await expect(p.locator('#field-given')).toHaveValue(given);
  }
});

const focusControls = (p: Page) => ({
  back: p.locator('.navigation-tools').getByRole('button', { name: 'Back', exact: true }),
  forward: p.locator('.navigation-tools').getByRole('button', { name: 'Forward', exact: true }),
  home: p.locator('.navigation-tools').getByRole('button', { name: 'Home person' }),
  focus: p.locator('.card.focus'),
  picker: p.locator('.view-picker select'),
  search: p.locator('.tree-search input'),
  canvas: p.locator('.canvas'),
});

async function chartPosition(p: Page) {
  return p.locator('.card.focus').evaluate((card) => {
    const canvas = card.closest('.canvas-svg')!.getBoundingClientRect();
    const rect = card.querySelector('.card-bg')!.getBoundingClientRect();
    return {
      x: Math.round(rect.left + rect.width / 2 - canvas.left - canvas.width / 2),
      y: Math.round(rect.top + rect.height / 2 - canvas.top - canvas.height / 2),
      scale: Math.round(rect.width * 100) / 100,
    };
  });
}

test('focus history restores both chart positions and zoom across profile resizing and Home', async ({
  page: p,
}) => {
  await p.locator('.welcome .btn-ghost').click();
  const { back, forward, home, focus, picker, canvas } = focusControls(p);
  await picker.selectOption('closeFamily');
  await expect(back).toBeDisabled();
  await expect(forward).toBeDisabled();
  await canvas.press('+');
  await canvas.press('ArrowDown');
  await canvas.press('ArrowLeft');
  const first = await chartPosition(p);
  await p.locator('.card[aria-label^="Serhii "]').click({ button: 'right' });
  await p.getByRole('menuitem', { name: 'Center chart' }).click();
  await expect(focus).toContainText('Serhii');
  await expect(back).toHaveAttribute('title', /Oleksii/);
  await canvas.press('-');
  await canvas.press('ArrowRight');
  const second = await chartPosition(p);
  expect(second.scale).not.toEqual(first.scale);
  await back.click();
  await expect(focus).toContainText('Oleksii');
  await expect(p.locator('.editor')).toHaveCount(0);
  await expect.poll(() => chartPosition(p)).toEqual(first);
  await expect(back).toBeDisabled();
  await expect(forward).toHaveAttribute('title', /Serhii/);
  await forward.click();
  await expect(focus).toContainText('Serhii');
  await expect(p.locator('#field-given')).toHaveValue('Serhii');
  await expect.poll(() => chartPosition(p)).toEqual(second);
  await expect(forward).toBeDisabled();
  await home.click();
  await expect(picker).toHaveValue('family');
  await expect(focus).toContainText('Oleksii');
  await back.click();
  await expect(picker).toHaveValue('closeFamily');
  await expect.poll(() => chartPosition(p)).toEqual(second);
});

test('focus history skips selection, stays independent of undo, and drops the forward path on a new focus', async ({
  page: p,
}) => {
  await p.locator('.welcome .btn-ghost').click();
  const { back, forward, focus, search } = focusControls(p);
  await save(p);
  await p.locator('.card[aria-label^="Serhii "]').click();
  await expect(back).toBeDisabled();
  await p.locator('.editor-head-actions [aria-label="Center chart"]').click();
  await expect(focus).toContainText('Serhii');
  await p.locator('.card[aria-label^="Ivan "]').first().dblclick();
  await expect(focus).toContainText('Ivan');
  await expect(p.locator('.status-text')).toHaveText('Saved');
  await expect(p.locator('.toolbar-buttons > button').first()).toBeDisabled();
  await p.locator('#field-given').fill('Edited');
  await back.click();
  await expect(focus).toContainText('Serhii');
  await expect(forward).toHaveAttribute('title', /Edited/);
  await undo(p);
  await expect(forward).toHaveAttribute('title', /Ivan/);
  await expect(focus).toContainText('Serhii');
  await search.fill('Serhii');
  await p.locator('.search-results button').first().click();
  await expect(forward).toBeEnabled();
  await search.fill('Olena');
  await p.locator('.search-results button').first().click();
  await expect(focus).toContainText('Olena');
  await expect(forward).toBeDisabled();
  await back.click();
  await expect(focus).toContainText('Serhii');
  await back.click();
  await expect(focus).toContainText('Oleksii');
  await expect(back).toBeDisabled();
  await redo(p);
  await expect(focus).toContainText('Oleksii');
});

test('focus history skips deleted people, respects undo and resets on switching trees', async ({
  page: p,
}) => {
  await load(p, sibling);
  const { back, forward, focus } = focusControls(p);
  await p.locator('.card[aria-label^="River "]').dblclick();
  await expect(focus).toContainText('River');
  await p.locator('.card[aria-label^="Tree "]').click();
  await p.locator('.editor-head-actions .icon-btn-danger').click();
  await dialog(p).locator('.btn-danger').click();
  await expect(back).toBeDisabled();
  await undo(p);
  await expect(back).toBeEnabled();
  await back.click();
  await expect(focus).toContainText('Tree');
  await expect(forward).toBeEnabled();
  await p.locator('#add-ged').setInputFiles(gedFile(child.replace('Tree /Example/', 'Second /Example/')));
  await accept(p);
  await expect(focus).toContainText('Second');
  await expect(back).toBeDisabled();
  await expect(forward).toBeDisabled();
  await p.locator('.tree-selector select').selectOption({ index: 1 });
  await expect(focus).toContainText('Tree');
  await expect(forward).toBeDisabled();
});

test('mobile focus history in Ukrainian restores a dragged chart and stays out of saved archives', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 375, height: 760 });
  await p.locator('.welcome-language').selectOption('uk');
  await load(p, sibling);
  const { focus } = focusControls(p);
  const back = p.locator('.navigation-tools').getByRole('button', { name: 'Назад', exact: true });
  const forward = p.locator('.navigation-tools').getByRole('button', { name: 'Вперед', exact: true });
  await expect(back).toBeDisabled();
  const box = await p.locator('.card[aria-label^="River "]').boundingBox();
  const x = box!.x + box!.width / 2;
  const y = box!.y + box!.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x - 40, y + 53, { steps: 6 });
  await p.mouse.up();
  const first = await chartPosition(p);
  await p.locator('.card[aria-label^="River "]').click({ button: 'right' });
  await p.getByRole('menuitem', { name: 'У центр схеми' }).click();
  await expect(focus).toBeVisible();
  await expect(focus).toContainText('River');
  await back.click();
  await expect(focus).toContainText('Tree');
  await expect.poll(() => chartPosition(p)).toEqual(first);
  await forward.click();
  await expect(focus).toBeVisible();
  await expect(focus).toContainText('River');
  const result = await save(p);
  await p.reload();
  await open(p, result.bytes);
  await expect(focus).toContainText('Tree');
  await expect(back).toBeDisabled();
  await expect(forward).toBeDisabled();
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('focus history restores a relationship path centered between two people', async ({ page: p }) => {
  await p.locator('.welcome .btn-ghost').click();
  const { focus, back } = focusControls(p);
  await p.locator('.card[aria-label^="Serhii "]').click();
  await p.locator('.view-bar-end').getByRole('button', { name: 'Relationship' }).click();
  await p.locator('.kin-path-head button').click();
  await expect(focus).toContainText('Serhii');
  await expect(p.locator('.path-chip')).toBeVisible();
  const pathView = await chartPosition(p);
  await p.locator('.card[aria-label^="Oleksii "]').dblclick();
  await expect(focus).toContainText('Oleksii');
  await expect(p.locator('.path-chip')).toHaveCount(0);
  await back.click();
  await expect(focus).toContainText('Serhii');
  await expect.poll(() => chartPosition(p), { timeout: 1000 }).toEqual(pathView);
  await expect(p.locator('.path-chip')).toBeVisible();
});
