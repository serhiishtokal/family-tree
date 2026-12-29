import { test, expect } from '@playwright/test';
import { compile } from '../../scripts/build.mjs';

test.use({ offline: true, locale: 'en', viewport: { width: 1440, height: 900 } });

test('React Strict Mode runs chart changes and profile edits without diagnostics', async ({ page }) => {
  const html = await compile(true);
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (message) => {
    if (['warning', 'error'].includes(message.type())) errors.push(message.text());
  });
  const url = 'http://localhost:4173/';
  await page.route('**/*', (route) =>
    route.request().url() === url
      ? route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' })
      : route.abort(),
  );
  await page.goto(url);
  await page.locator('.welcome .btn-ghost').click();
  for (const chart of [
    'family',
    'ancestors',
    'descendants',
    'fan',
    'butterfly',
    'all',
    'tree:ancestors',
    'singleTree',
    'closeFamily',
  ]) {
    await page.locator('.view-picker select').selectOption(chart);
  }
  await page.locator('.card.focus').first().click();
  await page.locator('#field-given').fill('Example');
  for (const view of ['Calendar', 'Sources', 'Media', 'People', 'Timeline', 'Reports', 'Tree']) {
    await page.locator('.view-bar').getByRole('tab', { name: view, exact: true }).click();
  }
  await expect(page.locator('#field-given')).toHaveValue('Example');
  await page.goBack();
  await expect(page).toHaveURL(url + '#/reports');
  await page.goForward();
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByText('Resume', { exact: true }).click();
  await expect(page.locator('#field-given')).toHaveValue('Example');
  expect(errors).toEqual([]);
});
