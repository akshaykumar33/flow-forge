import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const canvas = (page: Page) => page.getByRole('img', { name: /Diagram canvas/ });
const bar = (page: Page) => page.getByRole('group', { name: 'Flow playback' });
const button = (page: Page, name: string) => bar(page).getByRole('button', { name });
const packets = (page: Page) => canvas(page).locator('[data-flow-packet]');
const reached = (page: Page) =>
  canvas(page)
    .locator('[data-flow-reached]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id')).sort());

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(bar(page)).toContainText('4 stages');
});

test('plays along the connections and stops at the end', async ({ page }) => {
  await bar(page).getByLabel('Playback speed').selectOption('2');
  await button(page, 'Play flow').click();
  await expect(packets(page).first()).toBeAttached();
  await expect(bar(page)).toContainText('Stage 4 of 4');
  await expect(button(page, 'Play flow')).toBeVisible();
  expect(await reached(page)).toEqual(['app', 'fd', 'fn', 'kv', 'sb', 'sql', 'user']);
  await expect(packets(page)).toHaveCount(0);
});

test('pause holds the packet still and play resumes it', async ({ page }) => {
  await bar(page).getByLabel('Playback speed').selectOption('0.5');
  await button(page, 'Play flow').click();
  await expect(packets(page)).toHaveCount(1);
  await button(page, 'Pause flow').click();
  const where = await packets(page).getAttribute('transform');
  await page.waitForTimeout(300);
  expect(await packets(page).getAttribute('transform')).toBe(where);
  await button(page, 'Play flow').click();
  await expect(bar(page)).toContainText('Stage 2 of 4');
});

test('steps forward and back, then resets, from the keyboard', async ({ page }) => {
  await button(page, 'Next stage').focus();
  await page.keyboard.press('Enter');
  await expect(bar(page)).toContainText('Stage 1 of 4');
  await expect(bar(page)).toContainText('User → Azure Front Door');
  await expect.poll(() => reached(page)).toEqual(['fd', 'user']);
  await page.keyboard.press('Enter');
  await expect.poll(() => reached(page)).toEqual(['app', 'fd', 'user']);
  await button(page, 'Previous stage').click();
  await expect.poll(() => reached(page)).toEqual(['fd', 'user']);
  await button(page, 'Reset flow').click();
  await expect.poll(() => reached(page)).toEqual([]);
  await expect(canvas(page).locator('[data-flow-active]')).toHaveCount(0);
});

test('can follow only what is downstream of the selected node', async ({ page }) => {
  await canvas(page).locator('[data-node-id="fn"]').click();
  await button(page, 'From Function App').click();
  await expect(bar(page)).toContainText('1 stage');
  await button(page, 'Next stage').click();
  await expect.poll(() => reached(page)).toEqual(['fn', 'sb']);
});

test('keeps its place on a theme change and restarts when the flow changes', async ({ page }) => {
  await button(page, 'Next stage').click();
  await expect.poll(() => reached(page)).toEqual(['fd', 'user']);
  await page.getByLabel('Theme').selectOption('blueprint');
  await expect(canvas(page).locator('svg > rect').first()).toHaveAttribute('fill', '#123a6b');
  await expect.poll(() => reached(page)).toEqual(['fd', 'user']);

  await page.getByLabel('Example').selectOption('ci-cd');
  await expect(canvas(page).locator('[data-node-id="prod"]')).toBeVisible();
  await expect.poll(() => reached(page)).toEqual([]);
  await expect(bar(page)).not.toContainText('Stage');
});

test('playback never leaks into the exported SVG', async ({ page }) => {
  await button(page, 'Next stage').click();
  await expect.poll(() => reached(page)).toEqual(['fd', 'user']);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('group', { name: 'Export' }).getByRole('button', { name: 'SVG' }).click(),
  ]);
  expect(await readFile(await download.path(), 'utf8')).not.toContain('flow-');
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('stages light up without anything moving', async ({ page }) => {
    await button(page, 'Play flow').click();
    await expect(bar(page)).toContainText('Stage 1 of 4');
    expect(await reached(page)).toEqual(['fd', 'user']);
    await expect(packets(page)).toHaveCount(0);
    await expect(bar(page)).toContainText('Stage 4 of 4', { timeout: 10_000 });
  });
});
