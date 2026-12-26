import { expect, test, type Page } from '@playwright/test';
import { canvas, inspector, node, sourceBox, tab } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(node(page, 'app')).toBeVisible();
});

const tile = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** The middle of a node, once the diagram has stopped sliding. */
async function centre(page: Page, id: string) {
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await node(page, id).boundingBox());
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
  const box = (await node(page, id).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('draws a flowchart from nothing without typing Mermaid', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name: 'New diagram' }).click();
  await page.getByRole('button', { name: 'Insert shapes' }).click();
  await tile(page, 'Step').dragTo(canvas(page), { force: true });
  const label = page.getByRole('textbox', { name: 'Label', exact: true });
  await label.fill('Receive order');
  await label.press('Enter');
  await expect(node(page, 'step')).toContainText('Receive order');
  // With a node selected, a click adds the next one after it.
  await tile(page, 'Decision').click();
  await expect(node(page, 'decision')).toBeVisible();
  await tab(page, 'Source').click();
  await expect(sourceBox(page)).toContainText('step --> decision');
});

test('drops a logo into a group', async ({ page }) => {
  await tab(page, 'Insert').click();
  await page.getByRole('searchbox', { name: 'Search the library' }).fill('postgres');
  const box = (await canvas(page).locator('[data-group-id="vnet"]').first().boundingBox())!;
  const area = (await canvas(page).boundingBox())!;
  await tile(page, 'PostgreSQL').dragTo(canvas(page), {
    targetPosition: { x: box.x - area.x + 12, y: box.y - area.y + 12 },
  });
  await expect(node(page, 'postgresql').locator('image')).toBeVisible();
  await expect(inspector(page).getByRole('combobox', { name: 'Group' })).toHaveText(
    'Virtual Network',
  );
});

test('connects by dragging, from one node to another or to an empty place', async ({ page }) => {
  await node(page, 'sb').click();
  const handle = page.getByTestId('connect-handle').first();
  const to = await centre(page, 'sql');
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await expect(page.getByTestId('drop-target')).toBeVisible();
  await page.mouse.up();
  await expect(sourceBox(page)).toContainText('sb --> sql');

  await expect(canvas(page).locator('.ff-edges [data-edge-id="L_sb_sql_0"]')).toHaveCount(1);
  // The view slid to show what is selected; this brings the far side back.
  await page.getByRole('button', { name: 'Fit diagram to view' }).click();
  await node(page, 'user').click();
  await centre(page, 'user');
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(420, 700, { steps: 6 });
  await page.mouse.up();
  await expect(sourceBox(page)).toContainText('user --> step["Step"]');
  const label = page.getByRole('textbox', { name: 'Label', exact: true });
  await label.fill('Support desk');
  await label.press('Enter');
  await expect(node(page, 'step')).toContainText('Support desk');
});

test('renames on the canvas, deletes with the keyboard, and undoes both', async ({ page }) => {
  await node(page, 'kv').dblclick();
  await page.keyboard.type('Secrets');
  await page.keyboard.press('Enter');
  await expect(node(page, 'kv')).toContainText('Secrets');
  await expect(sourceBox(page)).toContainText('kv["Secrets"]');
  await page.keyboard.press('Delete');
  await expect(node(page, 'kv')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(node(page, 'kv')).toContainText('Secrets');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(node(page, 'kv')).toContainText('Key Vault');
});

test('labels, restyles and deletes a connection', async ({ page }) => {
  const [from, to] = [await node(page, 'user').boundingBox(), await node(page, 'fd').boundingBox()];
  const x = (from!.x + from!.width + to!.x) / 2;
  await page.mouse.click(x, from!.y + from!.height / 2);
  const bar = page.getByRole('group', { name: 'Connection', exact: true });
  const label = bar.getByRole('textbox', { name: 'Connection label' });
  await expect(label).toHaveValue('HTTPS');
  await label.fill('TLS 1.3');
  await label.press('Enter');
  await expect(canvas(page)).toContainText('TLS 1.3');
  await bar.getByRole('combobox', { name: 'Line' }).click();
  await page.getByRole('option', { name: 'Dashed' }).click();
  await expect(sourceBox(page)).toContainText('user((User)) -.->|"TLS 1.3"| fd');
  await bar.getByRole('button', { name: 'Delete connection' }).click();
  await expect(bar).toHaveCount(0);
  await expect(canvas(page)).not.toContainText('TLS 1.3');
  await expect(node(page, 'user')).toBeVisible();
});

test('does the same from the keyboard, in the inspector', async ({ page }) => {
  await node(page, 'app').click();
  const panel = inspector(page);
  await panel.getByRole('textbox', { name: 'Name' }).fill('Web app');
  await page.keyboard.press('Enter');
  await expect(node(page, 'app')).toContainText('Web app');
  const pick = async (name: string, option: string) => {
    await panel.getByRole('combobox', { name }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('option', { name: option, exact: true }).press('Enter');
  };
  await pick('Shape', 'Prepare');
  await expect(sourceBox(page)).toContainText('app{{"Web app"}}');
  await pick('Connect to', 'User');
  await expect(sourceBox(page)).toContainText('app --> user');
});

test('will not change a diagram whose source is broken', async ({ page }) => {
  await node(page, 'app').click();
  await sourceBox(page).fill('flowchart LR\n  a --> [');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Fix the error in the source first')).toBeVisible();
  await expect(sourceBox(page)).toContainText('a --> [');
});
