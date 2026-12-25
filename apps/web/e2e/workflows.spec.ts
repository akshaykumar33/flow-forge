import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const canvas = (page: Page) => page.getByRole('img', { name: /Diagram canvas/ });
const node = (page: Page, id: string) => canvas(page).locator(`[data-node-id="${id}"]`);
const sourceBox = (page: Page) => page.getByRole('textbox', { name: 'Mermaid source' });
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

  await page.getByRole('tab', { name: 'Naming' }).click();
  const preview = page.getByRole('region', { name: 'Rename preview' });
  await expect(preview).toContainText('prod-web-shop');
  // A preview is only a preview.
  await expect(node(page, 'web')).toContainText('Web Shop');

  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(node(page, 'web')).toContainText('prod-web-shop');
  await expect(page.locator('.cm-content')).toContainText('Web Shop');

  await node(page, 'db').click();
  await expect(page.getByRole('complementary', { name: 'Inspector' })).toContainText(
    'prod-orders-db',
  );

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('group', { name: 'Export' }).getByRole('button', { name: 'Mermaid' }).click(),
  ]);
  expect(await readFile(await download.path(), 'utf8')).toContain('prod-web-shop');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(node(page, 'web')).toContainText('Web Shop');
});

test('a naming rule that cannot apply explains itself', async ({ page }) => {
  await page.getByRole('tab', { name: 'Naming' }).click();
  await page.getByLabel('Template').fill('{nope}-{label}');
  await expect(page.getByRole('region', { name: 'Rename preview' })).toContainText('{nope}');
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();
});

test('a file that cannot be opened is explained and changes nothing', async ({ page }) => {
  await pick(page, 'broken.json', '{');
  await expect(page.getByText(/broken\.json is not a FlowForge model/)).toBeVisible();
  await expect(node(page, 'app')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss message' }).click();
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
  await page.getByLabel('Theme').selectOption('blueprint');
  await page.getByRole('button', { name: 'Dismiss message' }).click();
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.reload();
  await expect(node(page, 'mine')).toBeVisible();
  await expect(page.getByLabel('Theme')).toHaveValue('blueprint');
  await expect(sourceBox(page)).toContainText('Mine');
});

test('search finds a node from the keyboard and brings it into view', async ({ page }) => {
  const lines = Array.from(
    { length: 40 },
    (_, i) => `  n${i}[Step ${i}] --> n${i + 1}[Step ${i + 1}]`,
  );
  await pick(page, 'long.mmd', `flowchart LR\n${lines.join('\n')}\n`);
  await expect(node(page, 'n40')).toBeAttached();
  await expect(page.getByTestId('minimap')).toBeVisible();
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('/');
  await expect(page.getByLabel('Find a node')).toBeFocused();
  await page.keyboard.type('step 40');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('complementary', { name: 'Inspector' })).toContainText('n40');
  await expect(node(page, 'n40')).toBeInViewport({ ratio: 0.9 });

  await page.keyboard.type('zzz');
  await expect(page.getByRole('navigation')).toContainText('No node matches');
});

test('PNG export is a real image at twice the diagram size', async ({ page }) => {
  const width = Number(await canvas(page).locator('svg').first().getAttribute('width'));
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('group', { name: 'Export' }).getByRole('button', { name: 'PNG' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('diagram.png');
  const bytes = await readFile(await download.path());
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  expect(bytes.readUInt32BE(16)).toBe(width * 2);
});

test('bottom tabs move with the arrow keys', async ({ page }) => {
  await page.getByRole('tab', { name: 'Source' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Naming' })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Naming' })).toBeVisible();
});
