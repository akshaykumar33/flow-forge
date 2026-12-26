import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { canvas, chooseTheme, command, exportAs, inspector } from './helpers';

const bar = (page: Page) => page.getByRole('group', { name: 'Flow playback' });
const button = (page: Page, name: string) => bar(page).getByRole('button', { name });
const packets = (page: Page) => canvas(page).locator('[data-flow-packet]');
const reached = (page: Page) =>
  canvas(page)
    .locator('[data-flow-reached]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id')).sort());

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(bar(page)).toContainText('0 / 4');
});

test('plays along the connections and stops at the end', async ({ page }) => {
  await button(page, 'Playback speed 1×').click();
  await button(page, 'Play flow').click();
  await expect(packets(page).first()).toBeAttached();
  await expect(bar(page)).toContainText('4 / 4');
  await expect(button(page, 'Play flow')).toBeVisible();
  expect(await reached(page)).toEqual(['app', 'fd', 'fn', 'kv', 'sb', 'sql', 'user']);
  await expect(packets(page)).toHaveCount(0);
});

test('pause holds the packet still and play resumes it', async ({ page }) => {
  await button(page, 'Playback speed 1×').click();
  await button(page, 'Playback speed 2×').click();
  await button(page, 'Play flow').click();
  await expect(packets(page)).toHaveCount(1);
  await button(page, 'Pause flow').click();
  const where = await packets(page).getAttribute('transform');
  await page.waitForTimeout(300);
  expect(await packets(page).getAttribute('transform')).toBe(where);
  await button(page, 'Play flow').click();
  await expect(bar(page)).toContainText('2 / 4');
});

test('steps forward and back, then resets, from the keyboard', async ({ page }) => {
  await button(page, 'Next stage').focus();
  await page.keyboard.press('Enter');
  await expect(bar(page)).toContainText('1 / 4');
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
  await inspector(page).getByRole('button', { name: 'Play from here' }).click();
  await expect(bar(page)).toContainText('1 / 1');
  await expect.poll(() => reached(page)).toEqual(['fn', 'sb']);
  await button(page, 'Playing from Function App').click();
  await expect(bar(page)).toContainText('0 / 4');
});

test('keeps its place on a theme change and restarts when the flow changes', async ({ page }) => {
  await button(page, 'Next stage').click();
  await expect.poll(() => reached(page)).toEqual(['fd', 'user']);
  await chooseTheme(page, 'Blueprint');
  await expect(canvas(page).locator('svg > rect').first()).toHaveAttribute('fill', '#123a6b');
  await expect.poll(() => reached(page)).toEqual(['fd', 'user']);

  await command(page, 'CI/CD pipeline');
  await expect(canvas(page).locator('[data-node-id="prod"]')).toBeVisible();
  await expect.poll(() => reached(page)).toEqual([]);
  await expect(bar(page)).toContainText('0 /');
});

test('playback never leaks into the exported SVG', async ({ page }) => {
  await button(page, 'Next stage').click();
  await expect.poll(() => reached(page)).toEqual(['fd', 'user']);
  const download = await exportAs(page, /SVG vector/);
  expect(await readFile(await download.path(), 'utf8')).not.toContain('flow-');
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('stages light up without anything moving', async ({ page }) => {
    await button(page, 'Play flow').click();
    await expect(bar(page)).toContainText('1 / 4');
    expect(await reached(page)).toEqual(['fd', 'user']);
    await expect(packets(page)).toHaveCount(0);
    await expect(bar(page)).toContainText('4 / 4', { timeout: 10_000 });
  });
});

test('the scrubber jumps between stages from the keyboard', async ({ page }) => {
  const slider = bar(page).getByRole('slider', { name: 'Stage' });
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', 'Stage 2 of 4');
  expect(await reached(page)).toEqual(['app', 'fd', 'user']);
  await page.keyboard.press('Home');
  expect(await reached(page)).toEqual([]);
});
