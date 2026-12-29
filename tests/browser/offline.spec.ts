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
  await expect(p.locator('.card')).toHaveCount(2);
  await p.getByRole('button', { name: 'Add relative · Tree Example', exact: true }).click();
  await p.getByRole('menuitem', { name: 'Add mother' }).click();
  await dialog(p).getByText('Existing person').click();
  await dialog(p).getByRole('searchbox').fill('Parent');
  await dialog(p).locator('.picker-existing button').click();
  await expect(p.locator('.identity small')).toContainText('2 people · Families: 1');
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
  await expect(p.locator('.identity small')).toContainText('2 people · Families: 0');
  await expect(p.locator('.card')).toHaveCount(2);
  await p.locator('.view-picker select').selectOption('family');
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

const interfaceLanguages = ['English', 'Українська', 'Русский', 'Oʻzbekcha'];

for (const locale of ['uk-UA', 'ru-RU', 'uz-UZ', 'kk-KZ']) {
  test.describe('language default for ' + locale, () => {
    test.use({ locale });

    test('starts in English without saving a browser-derived preference', async ({ page: p }) => {
      const language = p.locator('.welcome-language');
      await expect(language).toHaveValue('en');
      await expect(language.locator('option')).toHaveText(interfaceLanguages);
      await expect(p.locator('html')).toHaveAttribute('lang', 'en');
      await expect(p.locator('.welcome h1')).toHaveText('Your family tree');
      expect(await p.evaluate(() => localStorage.getItem('family-tree.v2.language'))).toBeNull();
    });
  });
}

test('remembers all four manual language choices on the welcome screen and in Settings', async ({ page: p }) => {
  const language = p.locator('.welcome-language');
  for (const code of ['uk', 'ru', 'uz', 'en']) {
    await language.selectOption(code);
    await p.reload();
    await expect(language).toHaveValue(code);
    await expect(p.locator('html')).toHaveAttribute('lang', code);
  }
  await p.locator('.welcome .btn-ghost').click();
  await p.locator('.settings>button').click();
  const buttons = p.locator('.settings-options .popover-section').first().locator('button');
  await expect(buttons).toHaveText(interfaceLanguages);
  for (const index of [1, 2, 0, 3]) {
    await buttons.nth(index).click();
    await expect(buttons.nth(index)).toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('html')).toHaveAttribute('lang', ['en', 'uk', 'ru', 'uz'][index]);
  }
  await p.goto('about:blank');
  await p.goto(app);
  await expect(language).toHaveValue('uz');
});

test('a language in an example link does not replace a saved choice', async ({ page: p }) => {
  await p.locator('.welcome-language').selectOption('uk');
  await p.goto('about:blank');
  await p.goto(app + '#demo&lang=ru');
  await expect(p.locator('.card.focus')).toBeVisible();
  await expect(p.locator('html')).toHaveAttribute('lang', 'ru');
  await p.goto('about:blank');
  await p.goto(app);
  await expect(p.locator('.welcome-language')).toHaveValue('uk');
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
  await p.locator('.settings-options').getByText('English').click();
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
  await p.locator('.zoom-controls [title^="Fit to screen"]').click();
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
    await expect(p.locator('html')).toHaveAttribute('lang', lang);
  }
});

const focusControls = (p: Page) => ({
  back: p.locator('.navigation-tools').getByRole('button', { name: 'Back', exact: true }),
  forward: p.locator('.navigation-tools').getByRole('button', { name: 'Forward', exact: true }),
  home: p.locator('.navigation-tools').getByRole('button', { name: 'Center on starting person' }),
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

test('focus history restores both chart positions and zoom across profile resizing and recentering', async ({
  page: p,
}) => {
  await p.locator('.welcome .btn-ghost').click();
  const { back, forward, home, focus, picker, canvas } = focusControls(p);
  await picker.selectOption('closeFamily');
  await expect(back).toHaveAttribute('title', 'Back · Home');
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
  await expect(back).toHaveAttribute('title', 'Back · Home');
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

test('focus history combines a preview with centering, stays independent of undo, and drops the forward path on a new focus', async ({
  page: p,
}) => {
  await p.locator('.welcome .btn-ghost').click();
  const { back, forward, focus, search } = focusControls(p);
  await save(p);
  await p.locator('.card[aria-label^="Serhii "]').click();
  await expect(back).toHaveAttribute('title', /Oleksii/);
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
  await expect(back).toHaveAttribute('title', 'Back · Home');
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
  await expect(back).toHaveAttribute('title', 'Back · Home');
  await undo(p);
  await expect(back).toBeEnabled();
  await back.click();
  await expect(focus).toContainText('Tree');
  await expect(forward).toBeEnabled();
  await p.locator('#add-ged').setInputFiles(gedFile(child.replace('Tree /Example/', 'Second /Example/')));
  await accept(p);
  await expect(focus).toContainText('Second');
  await expect(back).toHaveAttribute('title', 'Back · Home');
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
  await expect(back).toHaveAttribute('title', 'Назад · Головна');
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
  await expect(focus).toContainText('River');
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

async function enableBrowserRecovery(p: Page) {
  await menu(p, /Browser recovery/);
  await accept(p);
  await expect(dialog(p)).toContainText('Restore');
  await p.keyboard.press('Escape');
}

test('recovery stays honest after a file write races an edit and asks for a fresh destination', async ({
  page: p,
}) => {
  await load(p);
  await enableBrowserRecovery(p);
  await p.evaluate(() => {
    let picks = 0;
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      value: async () => {
        document.body.dataset.picks = String(++picks);
        return {
          name: 'Test.familytree',
          createWritable: async () => ({
            write: async () => {
              if (picks === 1) {
                document.body.dataset.writing = 'true';
                await new Promise<void>((resolve) =>
                  document.addEventListener('finish-save', () => resolve(), { once: true }),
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
  await expect(p.locator('body')).toHaveAttribute('data-writing', 'true');
  await p.locator('.tree-name').fill('Later revision');
  await p.evaluate(() => document.dispatchEvent(new Event('finish-save')));
  await expect(button).toBeEnabled();
  await menu(p, /Close archive/);
  await accept(p);
  await expect(p.locator('.recent-item .badge-warn')).toBeVisible();
  await p.locator('.recent-item .btn-primary').click();
  await expect(p.locator('.tree-name')).toHaveValue('Later revision');
  await expect(p.locator('.status-text')).toHaveText('Not saved to file');
  await button.click();
  await expect(p.locator('body')).toHaveAttribute('data-picks', '2');
  await expect(p.locator('.status-text')).toHaveText('Saved');
});

test('a recovery transaction aborted after put success cannot close an unsaved archive', async ({
  page: p,
}) => {
  await load(p);
  await enableBrowserRecovery(p);
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const req = put.call(this, value, key);
      if (this.name === 'trees') req.addEventListener('success', () => this.transaction.abort());
      return req;
    };
  });
  await p.locator('.tree-name').fill('Keep this edit');
  await menu(p, /Close archive/);
  await accept(p);
  await expect(dialog(p)).toContainText('Browser recovery failed');
  await expect(dialog(p).getByRole('button', { name: 'Discard changes' })).not.toBeFocused();
  await p.keyboard.press('Escape');
  await expect(p.locator('.tree-name')).toHaveValue('Keep this edit');
  await expect(p.locator('.status-text')).toHaveText('Not saved to file');
  const result = await save(p);
  expect((await deserializeArchive(result.bytes)).archive.active.name).toBe('Keep this edit');
});

test('a canceled snapshot read cannot overwrite another open archive', async ({ page: p }) => {
  await load(p);
  await enableBrowserRecovery(p);
  await p.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (data) {
      if (data.action === 'read') {
        document.body.dataset.paused = 'true';
        document.addEventListener('resume', () => send.call(this, data), { once: true });
        this.addEventListener('message', () => (document.body.dataset.finished = 'true'));
      } else send.call(this, data);
    };
  });
  await menu(p, /Auto-backups/);
  await dialog(p).getByRole('button', { name: 'Restore' }).first().click();
  await expect(p.locator('body')).toHaveAttribute('data-paused', 'true');
  await p.keyboard.press('Escape');
  await menu(p, /Close archive/);
  await accept(p);
  await p.locator('.welcome .btn-ghost').click();
  await expect(p.locator('.tree-name')).toHaveValue(/Kovalenko/);
  await p.evaluate(() => document.dispatchEvent(new Event('resume')));
  await expect(p.locator('body')).toHaveAttribute('data-finished', 'true');
  await expect(p.locator('.tree-name')).toHaveValue(/Kovalenko/);
});

test('linked GEDZIP documents become downloadable attachments and missing files are reported', async ({
  page: p,
}) => {
  const ged = child
    .replace('1 BIRT', '1 OBJE @O1@\n1 BIRT')
    .replace(
      '0 TRLR',
      '0 @O1@ OBJE\n1 FILE docs/page.pdf\n2 FORM application/pdf\n1 FILE missing.txt\n0 TRLR',
    );
  const bytes = Buffer.from('synthetic file bytes');
  const buffer = Buffer.from(zipSync({ 'gedcom.ged': strToU8(ged), 'docs/page.pdf': bytes }));
  await p.locator('#import-file').setInputFiles({ name: 'Example.gdz', mimeType: 'application/zip', buffer });
  await expect(dialog(p)).toContainText('Attached files: 1');
  await expect(dialog(p)).toContainText('Referenced files not found: 1');
  await accept(p);
  const archive = await save(p);
  await p.reload();
  await open(p, archive.bytes);
  await nav(p, 'Media');
  const file = await download(p, () => p.locator('.file-row button').click());
  expect(file.name).toBe('page.pdf');
  expect(file.bytes).toEqual(bytes);
});

test('redacted branch downloads omit the private name from both filename and GEDCOM header', async ({
  page: p,
}) => {
  await load(p, child.replace('Tree /Example/', 'Private /Example/'));
  await p.locator('.card.focus').click({ button: 'right' });
  await p.getByRole('menuitem', { name: /Save branch/ }).click();
  await dialog(p).locator('[name=branch-format]').last().check();
  const result = await download(p, () => accept(p));
  expect(result.name).toBe('Family Tree.ged');
  expect(result.bytes.toString()).not.toContain('Private');
});

test('report links reveal the person and Home recenters a previously panned root', async ({ page: p }) => {
  await p.locator('.welcome .btn-ghost').click();
  const { home, canvas, focus } = focusControls(p);
  await canvas.press('ArrowLeft');
  await canvas.press('ArrowDown');
  await home.click();
  await expect
    .poll(async () => {
      const { x, y } = await chartPosition(p);
      return Math.abs(x) + Math.abs(y);
    })
    .toBe(0);
  await nav(p, 'Reports');
  await p
    .locator('.report-grid')
    .getByRole('button', { name: /Family statistics/ })
    .click();
  await dialog(p).locator('.link-btn').first().click();
  await expect(focus).toBeVisible();
  await expect(p.locator('.editor')).toBeVisible();
});

test('landscape search keeps the last result in reach', async ({ page: p }) => {
  await p.locator('.welcome .btn-ghost').click();
  for (const [width, height] of [
    [667, 320],
    [860, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await p.locator('.tree-search input').fill('a');
    const last = p.locator('.tree-search .search-results button').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.99 });
    await last.click();
    if (width > 760) await p.locator('.editor-head-actions button').last().click();
  }
});

test('Ukrainian alternate names survive an archive round trip without replacing the main spelling', async ({
  page: p,
}) => {
  await load(p);
  await p.locator('.card.focus').click();
  await p.getByRole('button', { name: /Name in another language/ }).click();
  await expect(p.locator('.name-variant select')).toHaveValue('uk');
  await p.locator('.name-variant input').first().fill('Олексій');
  await p.locator('.name-variant input').last().fill('Гончар');
  const backup = await save(p);
  await p.reload();
  await p.locator('.welcome-language').selectOption('uk');
  await open(p, backup.bytes);
  await expect(p.locator('.card.focus')).toContainText('Олексій');
  await p.locator('.card.focus').click();
  await expect(p.locator('#field-given')).toHaveValue('Tree');
  await expect(p.locator('.name-variant select')).toHaveValue('uk');
  await expect(p.locator('.name-variant input').last()).toHaveValue('Гончар');
});

test('password changes stay unsaved across recovery until the encrypted file is written', async ({
  page: p,
}) => {
  await load(p);
  await save(p);
  await enableBrowserRecovery(p);
  await menu(p, /File password/);
  for (const input of await dialog(p).locator('input[type=password]').all())
    await input.fill('example only 2357');
  await dialog(p).locator('input[type=checkbox]').check();
  await accept(p);
  await expect(p.locator('.status-text')).toHaveText('Not saved to file');
  await menu(p, /Close archive/);
  await accept(p);
  await expect(p.locator('.recent-item .badge-warn')).toBeVisible();
  await p.locator('.recent-item .btn-primary').click();
  await dialog(p).locator('input[type=password]').fill('example only 2357');
  await accept(p);
  await expect(p.locator('.status-text')).toHaveText('Not saved to file');
  const saved = await save(p);
  expect((await deserializeArchive(saved.bytes, 'example only 2357')).key).not.toBeNull();
});

test('a fresh date draft protects the tab even before the field loses focus', async ({ page: p }) => {
  await load(p);
  await p.locator('.card.focus').click();
  await save(p);
  const wouldWarn = () =>
    p.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await wouldWarn()).toBe(false);
  await p.locator('#field-birth-date').fill('13 May 1972');
  await expect.poll(wouldWarn).toBe(true);
});

test('editing a highlighted person clears the obsolete relationship label', async ({ page: p }) => {
  await p.locator('.welcome .btn-ghost').click();
  await p.locator('.card[aria-label^="Serhii "]').click();
  await p.locator('.view-bar-end').getByRole('button', { name: 'Relationship' }).click();
  await p.locator('.kin-path-head button').click();
  await expect(p.locator('.path-chip')).toBeVisible();
  await p.locator('.card.focus').click();
  await p.locator('#field-given').fill('Updated');
  await expect(p.locator('.path-chip')).toHaveCount(0);
  await p.locator('.card[aria-label^="Oleksii "]').dblclick();
  await focusControls(p).back.click();
  await expect(p.locator('.path-chip')).toHaveCount(0);
  await expect(p.locator('.card.focus')).toContainText('Updated');
});

test('a late import from the welcome screen cannot replace a tree started in the meantime', async ({
  page: p,
}) => {
  await p.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      document.body.dataset.reading = 'true';
      await new Promise<void>((resolve) =>
        document.addEventListener('read-file', () => resolve(), { once: true }),
      );
      const buffer = await read.call(this);
      document.body.dataset.reading = 'finished';
      return buffer;
    };
  });
  await p.locator('#import-file').setInputFiles(gedFile(child));
  await expect(p.locator('body')).toHaveAttribute('data-reading', 'true');
  await p.locator('.welcome .btn-ghost').click();
  await p.locator('.tree-name').fill('Current archive');
  await p.evaluate(() => document.dispatchEvent(new Event('read-file')));
  await expect(p.locator('body')).toHaveAttribute('data-reading', 'finished');
  await expect(p.locator('.tree-name')).toHaveValue('Current archive');
  await expect(p.locator('dialog[open]')).toHaveCount(0);
  await expect(p.locator('.tree-selector option')).toHaveCount(2);
});

test('native history and toolbar arrows share routes, with no extra stops for pan or typing', async ({
  page: p,
}) => {
  await expect(p).toHaveURL(app + '#/');
  await p.getByText('Try an example').click();
  await expect(p).toHaveURL(app + '#/tree');
  const { canvas, back, forward } = focusControls(p);
  const count = await p.evaluate(() => history.length);
  await canvas.press('+');
  await canvas.press('ArrowDown');
  const position = await chartPosition(p);
  await p.locator('.tree-search input').fill('Example search');
  await p.locator('.tree-search input').blur();
  expect(await p.evaluate(() => history.length)).toBe(count);
  await nav(p, 'People');
  await expect(p).toHaveURL(app + '#/people');
  const search = p.locator('.people-panel input[type=search]');
  await search.fill('Kovalenko');
  await p.locator('.people-filters select').last().selectOption('year');
  const list = p.locator('.people-list');
  await list.evaluate((node) => (node.scrollTop = 95));
  await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBe(95);
  const row = p.locator('.person-row').nth(6);
  await row.click();
  const person = await p.inputValue('#field-given');
  await expect(p).toHaveURL(/#\/people\/P[a-z0-9]{12}$/);
  await tab(p, /Life/);
  const url = p.url();
  const locationData = await p.evaluate(() => JSON.stringify([location.hash, history.state, document.title]));
  for (const privateText of ['Kovalenko', person, 'Example search'])
    expect(locationData).not.toContain(privateText);
  await nav(p, 'Reports');
  await expect(p).toHaveURL(app + '#/reports');
  await p.goBack();
  await expect(p).toHaveURL(url);
  await expect(p.locator('#field-email')).toBeVisible();
  await expect(search).toHaveValue('Kovalenko');
  await expect(p.locator('.people-filters select').last()).toHaveValue('year');
  await back.click();
  await expect(p).toHaveURL(app + '#/people');
  await expect(p.locator('#field-given')).toHaveCount(0);
  await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBe(95);
  await p.goBack();
  await expect(p).toHaveURL(app + '#/tree');
  await expect.poll(() => chartPosition(p)).toEqual(position);
  await expect(p.locator('.tree-search input')).toHaveValue('Example search');
  await forward.click();
  await expect(p).toHaveURL(app + '#/people');
  await p.goForward();
  await expect(p).toHaveURL(url);
  await tab(p, /Main/);
  await expect(p.locator('#field-given')).toHaveValue(person);
  await nav(p, 'Media');
  await expect(forward).toBeDisabled();
});

test('Home and logo preserve unsaved edits, date drafts, and undo while an untouched example exits immediately', async ({
  page: p,
}) => {
  await p.getByText('Try an example').click();
  const wouldWarn = () =>
    p.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await wouldWarn()).toBe(false);
  await p.getByText('Exit example').click();
  await expect(p.getByText('Try an example')).toBeVisible();
  await load(p);
  await p.locator('.card.focus').click();
  await p.locator('#field-given').fill('First revision');
  await p.locator('.brand').click();
  await expect(p).toHaveURL(app + '#/');
  await expect(p.getByText('Resume', { exact: true })).toBeVisible();
  expect(await wouldWarn()).toBe(true);
  await p.getByText('Resume', { exact: true }).click();
  await expect(p.locator('#field-given')).toHaveValue('First revision');
  await p.locator('#field-birth-date').fill('13 May 1972');
  await p.goBack();
  await expect(p).toHaveURL(app + '#/tree');
  await p.goForward();
  await expect(p.locator('#field-birth-date')).toHaveValue(/1972/);
  await p.getByRole('button', { name: 'Home', exact: true }).click();
  await p.getByText('Close archive').click();
  await expect(dialog(p)).toContainText('Save first');
  await p.keyboard.press('Escape');
  await p.getByText('Resume', { exact: true }).click();
  await undo(p);
  await expect(p.locator('#field-birth-date')).not.toHaveValue(/1972/);
  await expect(p.locator('#field-given')).toHaveValue('First revision');
});

test('after refresh a profile bookmark requests the archive and opens only a matching person', async ({
  page: p,
}) => {
  await load(p, sibling);
  await nav(p, 'People');
  await p.locator('.person-row').filter({ hasText: 'River' }).click();
  const backup = await save(p);
  const url = p.url();
  await p.reload();
  await expect(p.locator('.welcome')).toContainText('Open your archive to continue to People');
  await open(p, backup.bytes);
  await expect(p.locator('#field-given')).toHaveValue('River');
  await expect(p).toHaveURL(url);
  await p.reload();
  await p.locator('#import-file').setInputFiles(gedFile(child));
  await accept(p);
  await expect(p).toHaveURL(app + '#/people');
  await expect(p.locator('.person-row')).toHaveCount(1);
  await expect(p.locator('#field-given')).toHaveCount(0);
});

test('calendar, timeline, media, sources and settings restore their state across browser navigation', async ({
  page: p,
}) => {
  await load(p);
  await nav(p, 'Calendar');
  await p.locator('.cal-month-title + button').click();
  const month = await p.locator('.cal-month-title').innerText();
  await nav(p, 'Timeline');
  await p.locator('.timeline-bar select').selectOption('line');
  await p.locator('.timeline-zoom button').last().click();
  await nav(p, 'Media');
  await p.locator('.collection-search').fill('private search');
  await nav(p, 'Sources');
  await p.locator('.collection-search').fill('Sample');
  await p.locator('.source-card summary').first().click();
  await p.locator('.source-link').first().click();
  await expect(p.locator('.records')).toBeVisible();
  await p.goBack();
  await expect(p).toHaveURL(app + '#/sources');
  await expect(p.locator('.source-link')).toBeVisible();
  await expect(p.locator('.collection-search')).toHaveValue('Sample');
  await p.goBack();
  await expect(p).toHaveURL(app + '#/media');
  await expect(p.locator('.collection-search')).toHaveValue('private search');
  await p.goBack();
  await expect(p).toHaveURL(app + '#/timeline');
  await expect(p.locator('.timeline-bar select')).toHaveValue('line');
  await p.goBack();
  await expect(p).toHaveURL(app + '#/calendar');
  await expect(p.locator('.cal-month-title')).toHaveText(month);
  await p.locator('.settings button').click();
  await expect(p).toHaveURL(app + '#/settings');
  await p.goBack();
  await expect(p.locator('.cal-month-title')).toHaveText(month);
});

test('mobile Back closes a profile before going Home and never discards changes on Exit example', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 375, height: 720 });
  await p.locator('.welcome-language').selectOption('uk');
  await p.locator('.welcome .btn-ghost').click();
  await p.locator('.card.focus').click();
  await p.fill('#field-given', 'Тест');
  await p.goBack();
  await expect(p.locator('.card.focus')).toBeVisible();
  await p.goBack();
  await expect(p).toHaveURL(app + '#/');
  await p.getByText('Продовжити', { exact: true }).click();
  await p.goForward();
  await expect(p.locator('#field-given')).toHaveValue('Тест');
  await p.getByText('Вийти з прикладу').click();
  await expect(dialog(p)).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('#field-given')).toHaveValue('Тест');
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('Back keeps a partially entered relative in its form until the user finishes or cancels', async ({
  page: p,
}) => {
  await load(p);
  await p.locator('.parent-slots .father').click();
  const field = dialog(p).locator('input').first();
  await field.fill('Unfinished');
  await p.goBack();
  await expect(p).toHaveURL(app + '#/tree');
  await expect(field).toHaveValue('Unfinished');
  await accept(p);
  await expect(p.locator('.canvas')).toContainText('Unfinished');
});

test('phone navigation shows the chosen section and restores the profile with browser Back', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 360, height: 700 });
  await p.locator('.welcome .btn-ghost').click();
  await p.locator('.card.focus').click();
  await expect(p.locator('#field-given')).toHaveValue('Oleksii');
  await nav(p, 'People');
  await expect(p.locator('.people-panel')).toBeVisible();
  await expect(p).toHaveURL(app + '#/people');
  await p.goBack();
  await expect(p.locator('#field-given')).toHaveValue('Oleksii');
});

test('an archive with several trees reopens a bookmarked person in the matching tree', async ({
  page: p,
}) => {
  await load(p, sibling);
  await nav(p, 'People');
  await p.locator('.person-row').filter({ hasText: 'River' }).click();
  const bookmark = p.url();
  await menu(p, /Add another tree/);
  await dialog(p).locator('input').fill('Other');
  await accept(p);
  const bytes = (await save(p)).bytes;
  await p.goto('about:blank');
  await p.goto(bookmark);
  await open(p, bytes);
  await expect(p.locator('#field-given')).toHaveValue('River');
  await expect(p.locator('.tree-name')).toHaveValue('Example');
});

async function fullyVisiblePeople(page: Page) {
  return page.locator('.canvas-svg').evaluate((svg) => {
    const bounds = svg.getBoundingClientRect();
    return [...svg.querySelectorAll('.card:not(.duplicate) .card-bg')].filter((card) => {
      const rect = card.getBoundingClientRect();
      return (
        rect.left >= bounds.left &&
        rect.right <= bounds.right &&
        rect.top >= bounds.top &&
        rect.bottom <= bounds.bottom
      );
    }).length;
  });
}

test('Whole tree opens first, fits every person and returns from a double-click in one action', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1366, height: 800 });
  await p.evaluate(() => localStorage.setItem('family-tree.v2.view', JSON.stringify({ chart: 'family' })));
  await p.reload();
  await p.locator('.welcome .btn-ghost').click();
  const { picker, back, forward, focus } = focusControls(p);
  await expect(picker.locator('option').first()).toHaveText('Whole tree');
  await expect(picker).toHaveValue('all');
  await expect.poll(() => fullyVisiblePeople(p)).toBe(32);
  const initial = await chartPosition(p);
  await p.locator('.card[aria-label^="Serhii "]').first().dblclick();
  await expect(focus).toContainText('Serhii');
  await expect(p.locator('#field-given')).toHaveValue('Serhii');
  await expect(dialog(p)).not.toBeVisible();
  await expect.poll(async () => (await chartPosition(p)).scale).toBeGreaterThan(initial.scale);
  await p.getByRole('button', { name: 'Show whole tree' }).click();
  await expect(p.locator('.editor')).toHaveCount(0);
  await expect.poll(() => fullyVisiblePeople(p)).toBe(32);
  await expect.poll(() => chartPosition(p)).toEqual(initial);
  await back.click();
  await expect(p.locator('#field-given')).toHaveValue('Serhii');
  await forward.click();
  await expect.poll(() => fullyVisiblePeople(p)).toBe(32);
  await picker.selectOption('ancestors');
  await p.getByRole('button', { name: 'Fit to screen (0)' }).click();
  expect(await fullyVisiblePeople(p)).toBeLessThan(32);
  await picker.selectOption('all');
  await expect.poll(() => fullyVisiblePeople(p)).toBe(32);
  await p.setViewportSize({ width: 375, height: 720 });
  await expect.poll(() => fullyVisiblePeople(p)).toBe(32);
});

test('Resume preserves the chosen chart but opening a different tree starts with Whole tree', async ({
  page: p,
}) => {
  await p.locator('.welcome .btn-ghost').click();
  const { picker } = focusControls(p);
  await picker.selectOption('family');
  await p.locator('.home-link').click();
  await p.getByText('Resume', { exact: true }).click();
  await expect(picker).toHaveValue('family');
  await p.getByText('Exit example').click();
  await p.locator('.welcome-language').selectOption('uk');
  await load(p, sibling);
  await expect(picker).toHaveValue('all');
  await expect(picker.locator('option').first()).toHaveText('Усе дерево');
  await picker.selectOption('family');
  await p.getByRole('button', { name: 'Показати все дерево' }).click();
  await expect(picker).toHaveValue('all');
  await expect.poll(() => fullyVisiblePeople(p)).toBe(2);
});

test('selecting a person traces every ancestor and descendant without changing focus or records', async ({
  page: p,
}) => {
  await p.locator('.welcome .btn-ghost').click();
  const { focus, picker } = focusControls(p);
  const links = p.locator('.lineage-lines path');
  const ancestors = p.locator('.card.ancestor:not(.duplicate)');
  const descendants = p.locator('.card.descendant:not(.duplicate)');
  await expect(links).toHaveCount(0);
  await focus.click();
  await expect(ancestors).toHaveCount(14);
  await expect(descendants).toHaveCount(2);
  await expect(descendants.filter({ hasText: 'Artem' })).toHaveCount(1);
  await expect(descendants.filter({ hasText: 'Sofiia' })).toHaveCount(1);
  await expect(ancestors.filter({ hasText: 'Serhii' })).toHaveCount(1);
  await expect(ancestors.filter({ hasText: 'Halyna' })).toHaveCount(1);
  await expect(ancestors.filter({ hasText: 'Petro' })).toHaveCount(1);
  await expect(ancestors.filter({ hasText: 'Kira' })).toHaveCount(0);
  await expect(p.locator('.lineage-lines')).toBeVisible();
  expect(
    await links.first().evaluate((el) => {
      const style = getComputedStyle(el);
      return (
        style.pointerEvents === 'none' &&
        style.stroke !== 'none' &&
        style.vectorEffect === 'non-scaling-stroke'
      );
    }),
  ).toBe(true);
  await p.locator('.card[aria-label^="Serhii "]').first().click();
  await expect(focus).toHaveAttribute('aria-label', /^Oleksii /);
  await expect(ancestors).toHaveCount(6);
  await expect(descendants).toHaveCount(7);
  await expect(descendants.filter({ hasText: 'Daryna' })).toHaveCount(1);
  await expect(p.locator('.lineage-lines path[stroke-dasharray]')).toBeAttached();
  await expect(ancestors.filter({ hasText: 'Petro' })).toHaveCount(1);
  await expect(ancestors.filter({ hasText: 'Halyna' })).toHaveCount(0);
  await p.goBack();
  await expect(descendants).toHaveCount(2);
  await expect(ancestors.filter({ hasText: 'Halyna' })).toHaveCount(1);
  await p.locator('.rotate-btn').click();
  await expect(p.locator('.lineage-lines')).toBeVisible();
  await p.locator('.rotate-btn').click();
  for (const kind of ['singleTree', 'family', 'ancestors', 'descendants', 'butterfly']) {
    await picker.selectOption(kind);
    await expect(links.first()).toBeAttached();
  }
  await picker.selectOption('fan');
  await expect(p.locator('.fan-seg.ancestor')).toHaveCount(14);
  await picker.selectOption('circle');
  await expect(p.locator('.fan-seg.descendant')).toHaveCount(2);
  await picker.selectOption('tree:ancestors');
  await expect(p.locator('.art-branch.in-lineage').first()).toBeAttached();
  await picker.selectOption('tree:full');
  await expect(p.locator('.art-root-branch.in-lineage')).toHaveCount(2);
  await picker.selectOption('tree:descendants');
  await expect(p.locator('.art-branch.in-lineage')).toHaveCount(2);
  await picker.selectOption('tree:clan');
  await expect(p.locator('.grove-link.child.on-path')).toHaveCount(9);
  await picker.selectOption('family');
  await p.locator('.editor-head-actions button').last().click();
  await expect(links).toHaveCount(0);
  await expect(ancestors).toHaveCount(0);
  await expect(descendants).toHaveCount(0);
  await expect(p.locator('.toolbar-buttons > button').first()).toBeDisabled();
});

test('whole tree draws the highlighted lines to the last generation in both directions', async ({ page: p }) => {
  await p.locator('.welcome .btn-ghost').click();
  const select = (name: string) => p.locator('.card[aria-label^="' + name + ' "]').first().click();
  // Check the actual SVG stroke just above each card, independently of its outline.
  const incoming = () => p.locator('.card').evaluateAll((cards) => {
    const paths = Array.from(document.querySelectorAll<SVGPathElement>('.lineage-lines path'));
    return cards.filter((card) => {
      const { e, f } = (card as SVGGElement).transform.baseVal.getItem(0).matrix;
      const width = card.querySelector<SVGRectElement>('.card-bg')!.width.baseVal.value;
      // Sample across a dash and its gap for adopted children at the fitted zoom.
      return paths.some((path) => [3, 10, 17, 24].some((dy) => path.isPointInStroke(new DOMPoint(e + width / 2, f - dy))));
    }).map((card) => card.getAttribute('aria-label')!.split(' ')[0]).sort();
  });
  await select('Petro');
  await expect(p.locator('.card.descendant')).toHaveCount(12);
  await expect(p.locator('.card.ancestor')).toHaveCount(0);
  await expect.poll(incoming).toEqual([
    'Artem', 'Daryna', 'Dmytro', 'Iryna', 'Ivan', 'Maksym', 'Oleksii', 'Olha', 'Serhii', 'Sofiia', 'Tetiana', 'Viktor',
  ]);
  await select('Artem');
  await expect(p.locator('.card.ancestor')).toHaveCount(16);
  await expect(p.locator('.card.descendant')).toHaveCount(0);
  await expect.poll(incoming).toEqual(['Artem', 'Halyna', 'Ivan', 'Nina', 'Oleksii', 'Olena', 'Serhii', 'Taras']);
  await expect(p.locator('.card.ancestor[aria-label^="Petro "]')).toHaveCount(1);
  await expect(p.locator('.card.ancestor[aria-label^="Sofiia "]')).toHaveCount(0);
  await p.locator('.canvas-svg').click({ position: { x: 8, y: 8 } });
  await expect(p.locator('.lineage-lines, .card.ancestor, .card.descendant')).toHaveCount(0);
});

test('selection, dismissal and history leave the whole tree geometry unchanged', async ({ page: p }) => {
  await p.locator('.welcome .btn-ghost').click();
  const geometry = () => p.locator('.canvas-svg').evaluate((svg) => ({
    cards: Array.from(svg.querySelectorAll('.card'), (el) => [el.getAttribute('aria-label'), el.getAttribute('transform')]),
    lines: Array.from(svg.querySelectorAll('.links polyline'), (el) => el.getAttribute('points')),
  }));
  const camera = () => p.locator('.canvas-svg > g').first().getAttribute('transform');
  const select = (name: string) => p.locator('.card[aria-label^="' + name + ' "]').first().click();
  const before = await geometry();
  expect(before.cards.length).toBe(32);
  expect(before.lines.length).toBeGreaterThan(0);
  await select('Daryna');
  await expect(p.locator('.card.ancestor')).toHaveCount(16);
  await expect.poll(geometry).toEqual(before);
  const fitted = await camera();
  await select('Serhii');
  await expect(p.locator('.card.descendant')).toHaveCount(7);
  expect(await geometry()).toEqual(before);
  expect(await camera()).toBe(fitted);
  await p.goBack();
  await expect(p.locator('.card.ancestor')).toHaveCount(16);
  expect(await geometry()).toEqual(before);
  await p.goForward();
  await expect(p.locator('.card.descendant')).toHaveCount(7);
  expect(await geometry()).toEqual(before);
  await p.locator('.editor-head-actions button').last().click();
  await expect(p.locator('.lineage-lines')).toHaveCount(0);
  expect(await geometry()).toEqual(before);
  await expect(p.locator('.toolbar-buttons > button').first()).toBeDisabled();
});

test('switching profiles at manual zoom keeps the same camera position', async ({ page: p }) => {
  await p.locator('.welcome .btn-ghost').click();
  const select = (name: string) => p.locator('.card[aria-label^="' + name + ' "]').first().click();
  await select('Serhii');
  await expect(p.locator('.editor')).toBeVisible();
  for (let i = 0; i < 3; i++) await p.locator('.canvas').press('+');
  const camera = p.locator('.canvas-svg > g').first();
  const position = await camera.getAttribute('transform');
  for (const name of ['Iryna', 'Oleksii', 'Serhii']) {
    await select(name);
    await expect(p.locator('#field-given')).toHaveValue(name);
    await expect(camera).toHaveAttribute('transform', position!);
  }
});

test('large overview also distinguishes single-click highlighting from double-click focus', async ({ page: p }) => {
  const data = [
    '0 HEAD',
    ...Array.from({ length: 300 }, (_, i) => '0 @I' + (i + 1) + '@ INDI\n1 NAME Example' + (i + 1) + ' /Test/'),
    ...Array.from({ length: 100 }, (_, i) => {
      const first = 3 * i + 1;
      return '0 @F' + i + '@ FAM\n1 HUSB @I' + first + '@\n1 WIFE @I' + (first + 1) + '@\n1 CHIL @I' + (first + 2) + '@';
    }),
    '0 TRLR',
  ].join('\n');
  await load(p, data);
  const overview = p.locator('.overview[data-cards="300"]');
  const cards = overview.locator('path[fill="var(--accent)"]').first();
  // In the overview all card rectangles are batched into one path.
  const point = () => cards.evaluate((el) => {
    const path = el as SVGPathElement;
    const [x, y] = path.getAttribute('d')!.split('M')[151].split('h')[0].split(' ').map(Number);
    const center = new DOMPoint(x + 90, y + 36).matrixTransform(path.getScreenCTM()!);
    return { x: center.x, y: center.y };
  });
  const first = await point();
  const before = await cards.getAttribute('d');
  await p.mouse.click(first.x, first.y);
  await expect(p.locator('#field-given')).toHaveValue('Example151');
  await expect(cards).toHaveAttribute('d', before!);
  await expect(overview.locator('.lineage-lines')).toBeAttached();
  const second = await point();
  await p.mouse.dblclick(second.x, second.y);
  await expect(p.locator('.card.focus')).toContainText('Example151');
});

test('a tree profile link frames the person and both ancestral branches beside the editor', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1366, height: 800 });
  await p.locator('.welcome .btn-ghost').click();
  await p.locator('.card[aria-label^="Serhii "]').first().click();
  await expect(p.locator('#field-given')).toHaveValue('Serhii');
  const url = p.url();
  const saved = await save(p);
  await p.reload();
  await open(p, saved.bytes);
  await expect(p).toHaveURL(url);
  const relatives = p.locator('.card:is(.ancestor,.selected):not(.duplicate) .card-bg');
  const checkFrame = async () => {
    await expect(p.locator('.card.focus')).toContainText('Serhii');
    await expect
      .poll(() =>
        relatives.evaluateAll(
          (cards) =>
            cards.filter((card) => {
              const box = card.getBoundingClientRect();
              const svg = card.closest('.canvas-svg')!.getBoundingClientRect();
              return (
                box.left >= svg.left &&
                box.top >= svg.top &&
                box.right <= svg.right &&
                box.bottom <= svg.bottom &&
                box.width >= 110
              );
            }).length,
        ),
      )
      .toBe(7);
  };
  await checkFrame();
  await p.getByRole('button', { name: 'Show whole tree' }).click();
  await expect.poll(() => fullyVisiblePeople(p)).toBe(32);
  await p.goBack();
  await checkFrame();
  await expect(p.locator('.toolbar-buttons > button').first()).toBeDisabled();
});
