import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { canvas, chooseTheme, command, exportAs, inspector, node, sourceBox, tab } from './helpers';

const pick = (page: Page, name: string, text: string) =>
  page
    .getByLabel('Open a diagram file')
    .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(node(page, 'app')).toBeVisible();
});

test('import, transform, inspect and export, end to end', async ({ page }) => {
  await pick(page, 'shop.mmd', 'flowchart LR\n  web[Web Shop] --> db[(Orders DB)]\n');
  await expect(node(page, 'web')).toBeVisible();

  await tab(page, 'Naming').click();
  const preview = page.getByRole('region', { name: 'Rename preview' });
  await expect(preview).toContainText('prod-web-shop');
  // A preview is only a preview.
  await expect(node(page, 'web')).toContainText('Web Shop');

  await page.getByRole('button', { name: /^Rename \d+ label/ }).click();
  await expect(node(page, 'web')).toContainText('prod-web-shop');
  await expect(page.locator('.cm-content')).toContainText('Web Shop');

  await node(page, 'db').click();
  await expect(inspector(page)).toContainText('prod-orders-db');

  const download = await exportAs(page, /Mermaid/);
  expect(download.suggestedFilename()).toBe('shop.mmd');
  expect(await readFile(await download.path(), 'utf8')).toContain('prod-web-shop');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(node(page, 'web')).toContainText('Web Shop');
});

test('dropdowns work from the keyboard and choose a group', async ({ page }) => {
  await tab(page, 'Naming').click();
  await page.getByRole('combobox', { name: 'Style' }).click();
  await page.getByRole('option', { name: 'UPPER CASE' }).click();
  await expect(page.getByRole('combobox', { name: 'Style' })).toHaveText('UPPER CASE');
  const scope = page.getByRole('combobox', { name: 'Apply to' });
  await scope.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option', { name: 'Every node' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: /^Inside / }).first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(scope).toHaveText(/^Inside /);
  await expect(scope).toBeFocused();
});

test('a naming rule that cannot apply explains itself', async ({ page }) => {
  await tab(page, 'Naming').click();
  await page.getByLabel('Pattern', { exact: true }).fill('{nope}-{label}');
  await expect(page.getByRole('region', { name: 'Rename preview' })).toContainText('{nope}');
  await expect(page.getByRole('button', { name: /^Rename \d+ label/ })).toBeDisabled();
});

test('a file that cannot be opened is explained and changes nothing', async ({ page }) => {
  await pick(page, 'broken.json', '{');
  await expect(page.getByText(/broken\.json is not a FlowForge model/)).toBeVisible();
  await expect(node(page, 'app')).toBeVisible();
  await page.getByRole('button', { name: 'Close toast' }).click();
  await expect(page.getByText(/broken\.json/)).toHaveCount(0);
});

test('opening a file can be undone', async ({ page }) => {
  await pick(page, 'tiny.mmd', 'flowchart LR\n  only[Only]\n');
  await expect(node(page, 'only')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(node(page, 'app')).toBeVisible();
  await expect(sourceBox(page)).toContainText('App Service');
});

test('dropping a file on the page opens it', async ({ page }) => {
  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['flowchart LR\n  dropped[Dropped]\n'], 'dropped.mmd'));
    return transfer;
  });
  await page.locator('.cm-content').dispatchEvent('drop', { dataTransfer: data });
  await expect(node(page, 'dropped')).toBeVisible();
});

test('work is restored after a reload', async ({ page }) => {
  await pick(page, 'mine.mmd', 'flowchart LR\n  mine[Mine]\n');
  await chooseTheme(page, 'Blueprint');
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.reload();
  await expect(node(page, 'mine')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
  await expect(page.getByLabel('Diagram title')).toHaveValue('mine');
  await expect(sourceBox(page)).toContainText('Mine');
});

test('search finds a node from the keyboard and brings it into view', async ({ page }) => {
  const lines = Array.from(
    { length: 40 },
    (_, i) => `  n${i}[Step ${i}] --> n${i + 1}[Step ${i + 1}]`,
  );
  await pick(page, 'long.mmd', `flowchart LR\n${lines.join('\n')}\n`);
  await expect(node(page, 'n40')).toBeAttached();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByTestId('minimap')).toBeVisible();
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('/');
  const search = page.getByRole('dialog').getByRole('combobox');
  await expect(search).toBeFocused();
  await page.keyboard.type('step 40');
  await page.keyboard.press('Enter');
  await expect(inspector(page)).toContainText('n40');
  await expect(node(page, 'n40')).toBeInViewport({ ratio: 0.9 });

  await page.keyboard.press('ControlOrMeta+k');
  await search.fill('zzz');
  await expect(page.getByRole('dialog')).toContainText('Nothing matches');
});

test('PNG export is a real image at twice the diagram size', async ({ page }) => {
  const width = Number(await canvas(page).locator('svg').first().getAttribute('width'));
  const download = await exportAs(page, /PNG/);
  expect(download.suggestedFilename()).toBe('azure-web-application.png');
  const bytes = await readFile(await download.path());
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  expect(bytes.readUInt32BE(16)).toBe(width * 2);
});

test('sidebar tabs move with the arrow keys', async ({ page }) => {
  await page.getByRole('tab', { name: 'Source' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Outline' })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Outline' })).toBeVisible();
});

test('an empty document offers ways to begin, and has nothing to export', async ({ page }) => {
  await command(page, 'New diagram');
  await expect(
    page.getByRole('heading', { name: 'Drag in a shape, or type a few words' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export' })).toBeDisabled();
  await expect(page.getByRole('region', { name: 'Problems' })).toBeEmpty();
  await page.getByRole('main').getByRole('button', { name: 'CI/CD pipeline' }).click();
  await expect(node(page, 'prod')).toBeInViewport({ ratio: 0.99 });
});

test('the inspector never covers what is selected, and the diagram keeps its size', async ({
  page,
}) => {
  // The one furthest to the right, where the inspector opens.
  const before = (await node(page, 'sb').boundingBox())!;
  await node(page, 'sb').click();
  await expect(inspector(page)).toBeVisible();
  await expect
    .poll(async () => {
      const card = (await inspector(page).boundingBox())!;
      const box = (await node(page, 'sb').boundingBox())!;
      return box.x + box.width <= card.x;
    })
    .toBe(true);
  expect((await node(page, 'sb').boundingBox())!.width).toBeCloseTo(before.width, 0);
});

test('hiding the sidebar gives its space to the diagram and keeps the text', async ({ page }) => {
  await page.getByRole('button', { name: 'Hide sidebar' }).click();
  await expect.poll(async () => (await canvas(page).boundingBox())!.width).toBeGreaterThan(1400);
  // Out of sight must also mean out of reach: focus cannot enter the hidden editor.
  await page.locator('.cm-content').evaluate((el: HTMLElement) => el.focus());
  await expect(page.locator('.cm-content')).not.toBeFocused();
  await page.getByRole('button', { name: 'Show sidebar' }).click();
  await expect(sourceBox(page)).toContainText('App Service');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('opens on a readable diagram with nothing wider than the screen', async ({ page }) => {
    await expect(node(page, 'user')).toBeInViewport({ ratio: 1 });
    const { height } = (await node(page, 'app').boundingBox())!;
    expect(height).toBeGreaterThan(25);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.getByRole('button', { name: 'Show sidebar' }).click();
    await expect(sourceBox(page)).toBeInViewport();
  });
});
