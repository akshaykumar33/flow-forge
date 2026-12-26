import { expect, test, type Page } from '@playwright/test';
import { canvas, inspector, node, sourceBox, tab } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(node(page, 'app')).toBeVisible();
});

const tile = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search the library' });
const drawnEdge = (page: Page, id: string) =>
  canvas(page).locator(`.ff-edges [data-edge-id="${id}"]`);

/** Selects the first connection of the example, from the user to the front door. */
async function selectFirstEdge(page: Page) {
  const box = (await drawnEdge(page, 'L_user_fd_0').locator('path').first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 4, box.y + box.height / 2);
  await expect(page.getByRole('group', { name: 'Connection' })).toBeVisible();
}

test('one search finds shapes, lines, motion, icons and logos', async ({ page }) => {
  await tab(page, 'Insert').click();
  for (const [query, section, name] of [
    ['star', 'Shapes', 'Star'],
    ['dotted', 'Lines', 'Dashed arrow'],
    ['animation', 'Motion', 'Comet'],
    ['notification', 'Icons', 'Bell'],
    ['figma', 'Brands', 'Figma'],
  ] as const) {
    await search(page).fill(query);
    await expect(
      page.getByRole('region', { name: section }).and(page.locator('section')),
    ).toBeVisible();
    await expect(
      page
        .locator('section', { has: page.getByRole('heading', { name: section }) })
        .getByRole('button', { name, exact: true }),
    ).toBeVisible();
  }
  await search(page).fill('zzzz');
  await expect(page.getByText('Nothing is called that')).toBeVisible();
});

test('restyles and animates the selected connection, which stays selected', async ({ page }) => {
  await selectFirstEdge(page);
  await tab(page, 'Insert').click();
  await page.getByRole('radio', { name: 'Lines' }).click();
  await tile(page, 'Thick two-way arrow').click();
  await page.getByRole('radio', { name: 'Motion' }).click();
  await tile(page, 'Comet').click();
  const bar = page.getByRole('group', { name: 'Connection' });
  await expect(bar.getByRole('combobox', { name: 'Motion' })).toHaveText('Comet');
  await expect(bar.getByRole('combobox', { name: 'Line' })).toHaveText('Thick');
  await expect(drawnEdge(page, 'e1').locator('.ff-comet')).toHaveCount(2);
  await tab(page, 'Source').click();
  await expect(sourceBox(page)).toContainText('class e1 motion-comet');

  await tab(page, 'Insert').click();
  await tile(page, 'Still line').click();
  await expect(bar.getByRole('combobox', { name: 'Motion' })).toHaveText('Still');
  await expect(canvas(page).locator('.ff-comet')).toHaveCount(0);
});

test('drops a line kind on a connection', async ({ page }) => {
  await tab(page, 'Insert').click();
  await page.getByRole('radio', { name: 'Lines' }).click();
  const box = (await drawnEdge(page, 'L_user_fd_0').locator('path').first().boundingBox())!;
  const area = (await canvas(page).boundingBox())!;
  await tile(page, 'Dashed cross end').dragTo(canvas(page), {
    targetPosition: { x: box.x - area.x + box.width / 4, y: box.y - area.y + box.height / 2 },
  });
  await tab(page, 'Source').click();
  await expect(sourceBox(page)).toContainText('-.-x|');
});

test('gives a node another icon and a motion, and takes them back', async ({ page }) => {
  await node(page, 'kv').click();
  const before = await node(page, 'kv').locator('image').getAttribute('href');
  await inspector(page).getByRole('button', { name: 'Choose an icon' }).click();
  await search(page).fill('bell');
  await tile(page, 'Bell').click();
  await expect(node(page, 'kv').locator('image')).not.toHaveAttribute('href', before!);
  await inspector(page).getByRole('combobox', { name: 'Motion' }).click();
  await page.getByRole('option', { name: 'Glow' }).click();
  await expect(node(page, 'kv').locator('.ff-glow')).toHaveCount(2);
  await tab(page, 'Source').click();
  await expect(sourceBox(page)).toContainText('icon: "ph:bell-duotone"');

  await inspector(page).getByRole('button', { name: 'Automatic icon' }).click();
  await expect(node(page, 'kv').locator('image')).toHaveAttribute('href', before!);
});

test('motion stands still for people who asked for less of it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await node(page, 'kv').click();
  await inspector(page).getByRole('combobox', { name: 'Motion' }).click();
  await page.getByRole('option', { name: 'Pulse ring' }).click();
  const ring = node(page, 'kv').locator('.ff-ring');
  await expect(ring).toHaveCSS('opacity', '0');
});
