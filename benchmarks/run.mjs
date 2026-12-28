import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { strict as assert } from 'node:assert';

function genealogy(n) {
  const rows = ['0 HEAD', '1 CHAR UTF-8'];
  for (let i = 1; i <= n; i++)
    rows.push('0 @I' + i + '@ INDI', '1 NAME Example /Person' + i + '/', '1 BIRT', '2 DATE 1 JAN 1900');
  const parents = [1];
  let next = 2;
  for (const id of parents) {
    if (next > n) break;
    rows.push('0 @F' + id + '@ FAM', '1 HUSB @I' + id + '@', '1 WIFE @I' + next++ + '@');
    for (let i = 0; i < 2 && next <= n; i++) {
      parents.push(next);
      rows.push('1 CHIL @I' + next++ + '@');
    }
  }
  return Buffer.from([...rows, '0 TRLR'].join('\n'));
}
const browser = await chromium.launch();
try {
  const results = [];
  for (const n of [181, 1000, 5000, 10000]) {
    const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } });
    await page.goto(pathToFileURL(resolve('dist/FamilyTree.html')).href);
    await page.locator('#welcome [data-act="import"]').click();
    await page
      .locator('#gedFile')
      .setInputFiles({ name: 'Trial.ged', mimeType: 'text/plain', buffer: genealogy(n) });
    await page.locator('#form [type="submit"]').click();
    await page.locator('#mapTools .counter').waitFor();
    const measurements = await page.evaluate(() => {
      const run = (mode) => {
        const start = performance.now();
        document.querySelector('#viewTools [data-id="' + mode + '"]').click();
        document.querySelector('#paper').lastElementChild.getBoundingClientRect();
        return performance.now() - start;
      };
      const samples = [];
      for (let i = -2; i < 7; i++) {
        run('family');
        const time = run('all');
        if (i >= 0) samples.push(time);
      }
      return {
        medianMs: +samples.sort((a, b) => a - b)[3].toFixed(1),
        cards: document.querySelectorAll('.card').length,
        people: parseInt(document.querySelector('#mapTools .counter').textContent),
      };
    });
    assert.equal(measurements.people, n);
    assert(measurements.cards > 0 && measurements.cards < 100);
    results.push(measurements);
    await page.close();
  }
  console.log(
    'Full-tree switch including layout and DOM styles. Seven trials after two warm-ups. No paint, photos or file loading.',
  );
  console.table(results);
} finally {
  await browser.close();
}
