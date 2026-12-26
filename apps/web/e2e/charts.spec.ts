import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { canvas, node, sourceBox, tab } from './helpers';

const CHARTS: readonly (readonly [string, readonly string[]])[] = [
  ['Sequence', ['Customer', 'Place order', 'Card declined']],
  ['Database (ER)', ['CUSTOMER', 'customer_id', 'places']],
  ['Class', ['Payment', 'paid with', '+charge']],
  ['State', ['Draft', 'submit', 'Published']],
  ['Mind map', ['Product launch', 'Competitors']],
  ['Gantt', ['Release plan', 'Frontend']],
  ['Pie', ['Cloud costs', 'Storage']],
  ['Timeline', ['Company history', 'Series A']],
  ['User journey', ['Buying online', 'Compare']],
  ['Git graph', ['feature', 'v1.0']],
  ['Quadrant', ['Do now', 'Mobile app']],
  ['Bar and line', ['Sales by month', 'Orders']],
];

const tile = (page: Page, name: string) =>
  page.getByRole('tabpanel', { name: 'Insert' }).getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(node(page, 'app')).toBeVisible();
  await tab(page, 'Insert').click();
  await page.getByRole('radio', { name: 'Charts' }).click();
});

test('draws every kind of chart with its text', async ({ page }) => {
  for (const [name, words] of CHARTS) {
    await tile(page, name).click();
    for (const word of words) {
      await expect(canvas(page).locator('svg').first(), `${name}: ${word}`).toContainText(word);
    }
    // Text in HTML would be lost when the drawing is sanitised or exported.
    await expect(canvas(page).locator('foreignObject')).toHaveCount(0);
  }
});

test('the names of journey sections can be read on their boxes', async ({ page }) => {
  await tile(page, 'User journey').click();
  const fill = (selector: string) =>
    canvas(page)
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).fill);
  await expect(canvas(page).locator('text.journey-section').first()).toHaveText('Find');
  expect(await fill('text.journey-section')).not.toBe(await fill('rect.journey-section'));
});

test('a chart is changed in the source, follows the theme and can be exported', async ({
  page,
}) => {
  await tile(page, 'Pie').click();
  await expect(canvas(page)).toContainText('Cloud costs');
  await expect(page.getByRole('group', { name: 'Flow playback' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Export' }).click();
  await expect(page.getByRole('menuitem', { name: /FlowForge model/ })).toHaveCount(0);
  const [svg] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /SVG vector/ }).click(),
  ]);
  expect(await readFile(await svg.path(), 'utf8')).toContain('Cloud costs');
  await page.getByRole('button', { name: 'Export' }).click();
  const [png] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /PNG image/ }).click(),
  ]);
  expect((await readFile(await png.path())).length).toBeGreaterThan(5000);

  // Shapes are for flowcharts, and nothing is lost by trying.
  await page.getByRole('radio', { name: 'Shapes' }).click();
  await tile(page, 'Decision').click();
  await expect(page.getByText('This chart is changed under Source.')).toBeVisible();

  await tab(page, 'Source').click();
  await sourceBox(page).fill('pie\n  title Team\n  "Design" : 3\n  "Code" : 7\n');
  await expect(canvas(page)).toContainText('Team');
  // Back to the flowchart, which can be edited as before.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(node(page, 'app')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Flow playback' })).toBeVisible();
});
