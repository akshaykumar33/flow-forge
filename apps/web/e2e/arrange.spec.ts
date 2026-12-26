import { expect, test, type Page } from '@playwright/test';
import { canvas, command, inspector, node, sourceBox, tab } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(node(page, 'app')).toBeVisible();
});

const boxOf = async (page: Page, id: string) => (await node(page, id).boundingBox())!;
const centre = (b: { x: number; y: number; width: number; height: number }) => ({
  x: b.x + b.width / 2,
  y: b.y + b.height / 2,
});
/** Where a node is, once the drawing has settled there. */
async function expectAt(page: Page, id: string, x: number, y: number) {
  await expect(async () => {
    const at = centre(await boxOf(page, id));
    expect(Math.abs(at.x - x), 'across').toBeLessThan(4);
    expect(Math.abs(at.y - y), 'down').toBeLessThan(4);
  }).toPass({ timeout: 10_000 });
}
async function drag(page: Page, id: string, dx: number, dy: number, key?: string) {
  const from = centre(await boxOf(page, id));
  if (key) await page.keyboard.down(key);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
  await page.mouse.up();
  if (key) await page.keyboard.up(key);
  return from;
}
/** Drags over the empty canvas, from above one node to below another. */
async function frame(page: Page, first: string, last: string, keys: string[] = []) {
  const [a, b] = [await boxOf(page, first), await boxOf(page, last)];
  for (const key of keys) await page.keyboard.down(key);
  await page.mouse.move(a.x - 15, a.y - 60);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height + 40, { steps: 5 });
  await expect(page.getByTestId('frame')).toBeVisible();
  await page.mouse.up();
  for (const key of keys) await page.keyboard.up(key);
  await expect(page.getByTestId('frame')).toHaveCount(0);
}
const bar = (page: Page) => page.getByRole('group', { name: 'Selection' });
const count = (page: Page) => canvas(page).locator('.ff-nodes [data-node-id]');

test('drags one box, and nothing else moves', async ({ page }) => {
  const others = ['user', 'fd', 'app', 'kv'];
  const before = await Promise.all(others.map((id) => boxOf(page, id).then(centre)));
  const from = await drag(page, 'sb', 40, 170);
  await expectAt(page, 'sb', from.x + 40, from.y + 170);
  for (const [i, id] of others.entries()) await expectAt(page, id, before[i]!.x, before[i]!.y);
  await tab(page, 'Source').click();
  await expect(sourceBox(page)).toContainText('class sb at-');

  // It stays there after a reload, and one undo takes it back.
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.reload();
  await expect(node(page, 'sb')).toBeVisible();
  await expect(sourceBox(page)).toContainText('class sb at-');
});

test('one undo takes a drag back, and tidying up arranges everything again', async ({ page }) => {
  await drag(page, 'user', 0, 200);
  await expect(page.getByRole('button', { name: /Tidy up/ })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /Tidy up/ })).toHaveCount(0);
  await drag(page, 'user', 0, 200);
  await page.getByRole('button', { name: /Tidy up/ }).click();
  await expect(page.getByRole('button', { name: /Tidy up/ })).toHaveCount(0);
  await tab(page, 'Source').click();
  await expect(sourceBox(page)).not.toContainText(' at-');
});

test('Escape lets go of a box without moving it', async ({ page }) => {
  const from = centre(await boxOf(page, 'user'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 150, { steps: 5 });
  await expect(page.getByTestId('moving-edge').first()).toBeAttached();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expectAt(page, 'user', from.x, from.y);
  await expect(page.getByRole('button', { name: /Tidy up/ })).toHaveCount(0);
});

test('duplicates, copies, pastes and deletes', async ({ page }) => {
  await expect(count(page)).toHaveCount(7);
  await node(page, 'kv').click();
  await inspector(page).getByRole('button', { name: 'Duplicate' }).click();
  await expect(count(page)).toHaveCount(8);
  await expect(node(page, 'key_vault')).toBeVisible();
  // The copy is selected, so the same key makes another one.
  await page.keyboard.press('ControlOrMeta+d');
  await expect(count(page)).toHaveCount(9);
  await page.keyboard.press('Delete');
  await expect(count(page)).toHaveCount(8);

  // The view slid to show what is selected; this brings the far side back.
  await page.getByRole('button', { name: 'Fit diagram to view' }).click();
  await node(page, 'user').click();
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(count(page)).toHaveCount(9);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(count(page)).toHaveCount(8);
});

test('holding Alt drags a copy out', async ({ page }) => {
  await drag(page, 'user', 0, 180, 'Alt');
  await expect(count(page)).toHaveCount(8);
});

test('selects several and works on them together', async ({ page }) => {
  await node(page, 'user').click();
  await node(page, 'fd').click({ modifiers: ['Shift'] });
  await expect(bar(page)).toContainText('2 selected');
  await expect(inspector(page)).toHaveCount(0);
  const from = centre(await boxOf(page, 'fd'));
  await drag(page, 'user', 0, 150);
  await expectAt(page, 'fd', from.x, from.y + 150);

  await bar(page).getByRole('button', { name: 'Align left' }).click();
  await expect(async () => {
    const [a, b] = [await boxOf(page, 'user'), await boxOf(page, 'fd')];
    expect(Math.abs(a.x - b.x)).toBeLessThan(3);
  }).toPass();

  await page.keyboard.press('ControlOrMeta+a');
  await expect(bar(page)).toContainText('7 selected');
  await bar(page).getByRole('button', { name: 'Delete' }).click();
  await expect(count(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(count(page)).toHaveCount(7);
});

test('draws a frame around boxes to select them', async ({ page }) => {
  await frame(page, 'user', 'fd');
  await expect(bar(page)).toContainText('2 selected');
  // A new frame replaces the selection, Shift adds to it and Alt+Shift takes away.
  await frame(page, 'fd', 'fd');
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByTestId('selection')).toHaveCount(1);
  await frame(page, 'user', 'user', ['Shift']);
  await expect(bar(page)).toContainText('2 selected');
  await frame(page, 'user', 'user', ['Shift', 'Alt']);
  await expect(page.getByTestId('selection')).toHaveCount(1);
});

test('duplicates and removes an area', async ({ page }) => {
  const edges = canvas(page).locator('.ff-edges [data-edge-id]');
  const before = await edges.count();
  await frame(page, 'user', 'fd');
  await bar(page).getByRole('button', { name: 'Duplicate' }).click();
  await expect(count(page)).toHaveCount(9);
  // Copies land in free space, not on top of the originals.
  await expect(page.getByText(/overlap/)).toHaveCount(0);
  // The connection between them is copied too, and the copies are what is selected.
  await expect(edges).toHaveCount(before + 1);
  await expect(bar(page)).toContainText('2 selected');
  await bar(page).getByRole('button', { name: 'Delete' }).click();
  await expect(count(page)).toHaveCount(7);
  await frame(page, 'user', 'fd');
  await page.keyboard.press('Delete');
  await expect(count(page)).toHaveCount(5);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(count(page)).toHaveCount(7);
});

test('moves the view with the space bar, other buttons and the hand', async ({ page }) => {
  const empty = (await canvas(page).boundingBox())!;
  const pan = async (button: 'left' | 'right' | 'middle') => {
    const from = centre(await boxOf(page, 'user'));
    await page.mouse.move(empty.x + 300, empty.y + 120);
    await page.mouse.down({ button });
    await page.mouse.move(empty.x + 300, empty.y + 160, { steps: 4 });
    await expect(page.getByTestId('frame')).toHaveCount(0);
    await page.mouse.up({ button });
    await expectAt(page, 'user', from.x, from.y + 40);
  };
  await page.keyboard.down('Space');
  await pan('left');
  await page.keyboard.up('Space');
  await pan('middle');
  await pan('right');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.keyboard.press('h');
  await expect(page.getByRole('button', { name: /^Hand/ })).toHaveAttribute('aria-pressed', 'true');
  await pan('left');
  // Nothing was moved in the diagram itself.
  await expect(page.getByRole('button', { name: /Tidy up/ })).toHaveCount(0);
  await page.keyboard.press('v');
  await frame(page, 'user', 'fd');
  await expect(bar(page)).toContainText('2 selected');
});

test('moves with the arrow keys and resizes by a corner', async ({ page }) => {
  await node(page, 'user').click();
  const from = centre(await boxOf(page, 'user'));
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await tab(page, 'Source').click();
  await expect(sourceBox(page)).toContainText('class user at-');
  expect(centre(await boxOf(page, 'user')).y).toBeGreaterThan(from.y + 15);

  await node(page, 'fd').click();
  const before = await boxOf(page, 'fd');
  const corner = centre((await page.getByTestId('resize-handle').nth(2).boundingBox())!);
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(corner.x + 40, corner.y + 50, { steps: 5 });
  await page.mouse.up();
  await expect(sourceBox(page)).toContainText('class fd size-');
  await expect(async () => {
    const after = await boxOf(page, 'fd');
    expect(after.height).toBeGreaterThan(before.height + 40);
    expect(Math.abs(after.x - before.x)).toBeLessThan(4);
  }).toPass();
});

test('offers what fits in a menu on right-click', async ({ page }) => {
  await node(page, 'kv').click({ button: 'right' });
  const menu = page.getByRole('menu');
  await menu.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(count(page)).toHaveCount(8);
  await node(page, 'fd').click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Rename' }).click();
  await page.getByRole('textbox', { name: 'Label' }).fill('Front');
  await page.keyboard.press('Enter');
  await expect(node(page, 'fd')).toContainText('Front');

  const empty = (await canvas(page).boundingBox())!;
  await page.mouse.click(empty.x + 80, empty.y + 90, { button: 'right' });
  await menu.getByRole('menuitem', { name: 'Add a step here' }).click();
  await expect(node(page, 'step')).toBeVisible();
  await expectAt(page, 'step', empty.x + 80, empty.y + 90);
});

test('drags a node into a group and a group by its title', async ({ page }) => {
  const vnet = canvas(page).locator('[data-group-id="vnet"]');
  const target = (await vnet.boundingBox())!;
  const user = centre(await boxOf(page, 'fd'));
  await drag(page, 'fd', target.x + 60 - user.x, target.y + target.height - 25 - user.y);
  await expect(inspector(page).getByRole('combobox', { name: 'Group' })).toHaveText(
    'Virtual Network',
  );
  const app = centre(await boxOf(page, 'app'));
  const frame = (await vnet.boundingBox())!;
  await page.mouse.move(frame.x + 60, frame.y + 14);
  await page.mouse.down();
  await page.mouse.move(frame.x + 60, frame.y + 100, { steps: 6 });
  await page.mouse.up();
  await expectAt(page, 'app', app.x, app.y + 86);
});

test('the command menu can tidy up too', async ({ page }) => {
  await drag(page, 'user', 0, 160);
  await expect(page.getByRole('button', { name: /Tidy up/ })).toBeVisible();
  await command(page, 'Tidy up');
  await expect(page.getByRole('button', { name: /Tidy up/ })).toHaveCount(0);
});
