import { expect, test, type Page } from '@playwright/test';
import { canvas, chooseTheme, command, exportAs, inspector, node, tab } from './helpers';

const nodes = (page: Page) => canvas(page).locator('[data-node-id]');

async function editSource(page: Page, text: string) {
  const editor = page.getByRole('textbox', { name: 'Mermaid source' });
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(nodes(page)).toHaveCount(7);
  // No uncaught errors while loading and laying out the first diagram.
  expect(errors).toEqual([]);
});

test('renders the starter diagram with outline and no problems', async ({ page }) => {
  await expect(page.getByRole('region', { name: 'Problems' })).toBeEmpty();
  await tab(page, 'Outline').click();
  await expect(
    page.getByRole('navigation', { name: 'Diagram outline' }).getByRole('button'),
  ).toHaveCount(7);
});

test('clicking a node on the canvas shows it in the inspector', async ({ page }) => {
  await canvas(page).locator('[data-node-id="sql"]').click();
  await expect(inspector(page)).toContainText('Azure SQL Database');
  await expect(inspector(page)).toContainText('Exact match');
  await tab(page, 'Outline').click();
  await expect(
    page.getByRole('button', { name: 'Azure SQL Database', pressed: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(inspector(page)).toHaveCount(0);
});

test('the outline selects nodes from the keyboard', async ({ page }) => {
  await tab(page, 'Outline').click();
  const item = page
    .getByRole('navigation', { name: 'Diagram outline' })
    .getByRole('button', { name: 'Key Vault' });
  await item.focus();
  await page.keyboard.press('Enter');
  await expect(inspector(page)).toContainText('kv');
});

test('invalid source reports a located problem and keeps the last good diagram', async ({
  page,
}) => {
  await editSource(page, 'flowchart LR\n  A --> \n  B[[[\n');
  const problems = page.getByRole('region', { name: 'Problems' });
  await expect(problems).toContainText('Error, line 3');
  await expect(page.locator('.cm-lintRange-error')).toBeVisible();
  await expect(nodes(page)).toHaveCount(7);
  await problems.getByRole('button').click();
  await expect(page.locator('.cm-content')).toBeFocused();
});

test('editing the source updates the diagram', async ({ page }) => {
  await editSource(page, 'flowchart TB\n  a[Start] --> b[Finish]\n');
  await expect(nodes(page)).toHaveCount(2);
});

test('loading an example replaces the diagram', async ({ page }) => {
  await command(page, 'CI/CD pipeline');
  await expect(canvas(page).locator('[data-node-id="prod"]')).toBeVisible();
});

test('switching theme re-renders with that theme', async ({ page }) => {
  await chooseTheme(page, 'Blueprint');
  await expect(canvas(page).locator('svg > rect').first()).toHaveAttribute('fill', '#123a6b');
  // The interface follows, so a dark diagram never sits in a light frame.
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
});

test('exports SVG, Mermaid and JSON as downloads', async ({ page }) => {
  await page.getByLabel('Diagram title').fill('Shop Front');
  for (const [name, file] of [
    [/SVG vector/, 'shop-front.svg'],
    [/Animated SVG/, 'shop-front-animated.svg'],
    [/Mermaid/, 'shop-front.mmd'],
    [/FlowForge/, 'shop-front.json'],
  ] as const) {
    expect((await exportAs(page, name)).suggestedFilename()).toBe(file);
  }
});

test('hostile labels stay inert on the canvas', async ({ page }) => {
  let alerted = false;
  page.on('dialog', async (d) => {
    alerted = true;
    await d.dismiss();
  });
  await editSource(
    page,
    'flowchart LR\n  a["<img src=x onerror=alert(1)>"] --> b["#lt;script#gt;alert(2)#lt;/script#gt;"]\n',
  );
  await expect(nodes(page)).toHaveCount(2);
  await expect(canvas(page).locator('script, img, foreignObject')).toHaveCount(0);
  expect(alerted).toBe(false);
});

test.describe('suggestions and undo', () => {
  test.beforeEach(async ({ page }) => {
    await command(page, 'AWS serverless API');
    await expect(canvas(page).locator('[data-node-id="gw"]')).toBeVisible();
    await canvas(page).locator('[data-node-id="gw"]').click();
  });

  test('an uncertain service is only a suggestion until applied', async ({ page }) => {
    const suggestions = inspector(page).getByRole('region', { name: 'Suggestions' });
    await expect(suggestions).toContainText('Amazon API Gateway');
    await expect(suggestions).toContainText('80% sure');
    await expect(inspector(page)).not.toContainText('Provider');

    await suggestions.getByRole('button', { name: 'Apply Amazon API Gateway' }).click();
    await expect(inspector(page)).toContainText('Your choice');
    await expect(inspector(page).getByRole('region', { name: 'Suggestions' })).toHaveCount(0);
  });

  test('undo and redo move through decisions, by button and keyboard', async ({ page }) => {
    await inspector(page).getByRole('button', { name: 'Apply Amazon API Gateway' }).click();
    await expect(inspector(page)).toContainText('Your choice');

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(inspector(page)).not.toContainText('Your choice');
    await expect(inspector(page)).toContainText('Amazon API Gateway');

    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(inspector(page)).toContainText('Your choice');

    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ControlOrMeta+z');
    await canvas(page).locator('[data-node-id="gw"]').click();
    await expect(inspector(page)).not.toContainText('Your choice');
    await expect(page.getByRole('button', { name: 'Redo' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  test('ignored suggestions stay gone after editing the source', async ({ page }) => {
    await inspector(page).getByRole('button', { name: 'Ignore Amazon API Gateway' }).click();
    await expect(inspector(page).getByRole('region', { name: 'Suggestions' })).toHaveCount(0);

    // An unrelated edit re-parses everything; the dismissed suggestion must not return.
    const editor = page.getByRole('textbox', { name: 'Mermaid source' });
    await editor.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.insertText('\n  extra[Extra]');
    await expect(canvas(page).locator('[data-node-id="extra"]')).toBeVisible();
    await canvas(page).locator('[data-node-id="gw"]').click();
    await expect(inspector(page).getByRole('region', { name: 'Suggestions' })).toHaveCount(0);
  });

  test('an accepted service survives source edits', async ({ page }) => {
    await inspector(page).getByRole('button', { name: 'Apply Amazon API Gateway' }).click();
    const editor = page.getByRole('textbox', { name: 'Mermaid source' });
    await editor.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.insertText('\n  extra[Extra]');
    await expect(canvas(page).locator('[data-node-id="extra"]')).toBeVisible();
    await canvas(page).locator('[data-node-id="gw"]').click();
    await expect(inspector(page)).toContainText('Your choice');
  });
});

test('pointing at a node traces what it touches', async ({ page }) => {
  await canvas(page).locator('[data-node-id="kv"]').hover();
  const lit = canvas(page).locator('[data-node-id][data-lit]');
  await expect(lit).toHaveCount(2);
  await page.getByLabel('Diagram title').hover();
  await expect(canvas(page).locator('[data-tracing]')).toHaveCount(0);
});

test('a kind can be highlighted from the keyboard, and icons switched off', async ({ page }) => {
  const data = page
    .getByRole('group', { name: 'Highlight by kind' })
    .getByRole('button', { name: 'Data' });
  await data.focus();
  await page.keyboard.press('Enter');
  await expect(data).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas(page).locator('[data-node-id][data-lit]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(canvas(page).locator('[data-tracing]')).toHaveCount(0);

  await expect(canvas(page).locator('image').first()).toBeAttached();
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('switch', { name: /Icons/ }).click();
  await expect(canvas(page).locator('image')).toHaveCount(0);
});

test('named products show their official logo, fetched one by one', async ({ page }) => {
  const picture = (id: string) =>
    canvas(page)
      .locator(`[data-node-id="${id}"] image`)
      .evaluate((el) => atob(el.getAttribute('href')!.split(',')[1]!));
  // The generic drawings are tinted tiles; the official icon is not.
  expect(await picture('sql')).not.toContain('fill-opacity="0.12"');
  expect(await picture('user')).toContain('fill-opacity="0.12"');
  // Of well over a thousand files, only the six products in this diagram are requested.
  const fetched = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((r) => r.name)
      .filter((name) => /logos\/.*\.svg$/.test(name)),
  );
  expect(new Set(fetched).size).toBe(6);
  await tab(page, 'Outline').click();
  const icon = page.getByRole('button', { name: 'Azure SQL Database' }).locator('img');
  await expect(icon).toHaveJSProperty('complete', true);
  expect(await icon.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
});

test('without the logo files, nodes fall back to drawings', async ({ page }) => {
  await page.route('**/vendor/logos/**', (route) => route.abort());
  await page.reload();
  await expect(canvas(page).locator('[data-node-id="sql"] image')).toBeAttached();
  await expect(page.getByRole('region', { name: 'Problems' })).toBeEmpty();
});

test('flowchart shapes are drawn, and symbols stay reachable without a label', async ({ page }) => {
  await command(page, 'Order handling flowchart');
  await expect(node(page, 'invoice')).toBeVisible();
  // A page with a wavy foot, not a box.
  await expect(node(page, 'invoice').locator('path').first()).toHaveAttribute('d', /C/);
  await expect(node(page, 'begin').locator('text')).toHaveCount(0);
  await expect(node(page, 'note').locator('image')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Problems' })).toBeEmpty();
  await tab(page, 'Outline').click();
  await page.getByRole('button', { name: 'begin' }).click();
  await expect(inspector(page).getByRole('combobox', { name: 'Shape' })).toHaveText('Start');
});

test('the look can be changed and is remembered', async ({ page }) => {
  await page.getByRole('button', { name: 'Theme' }).click();
  await page
    .getByRole('radiogroup', { name: 'Colour' })
    .getByRole('radio', { name: 'Bold' })
    .click();
  await page.getByRole('radio', { name: 'Hand-drawn' }).click();
  await expect(canvas(page).locator('svg').first()).toHaveAttribute('font-family', /Patrick Hand/);
  await page.keyboard.press('Escape');
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.reload();
  await expect(canvas(page).locator('svg').first()).toHaveAttribute('font-family', /Patrick Hand/);
  await page.getByRole('button', { name: 'Theme' }).click();
  await expect(page.getByRole('radio', { name: 'Bold' })).toBeChecked();
});

test('light moves along the arrows, except where motion is reduced', async ({ page }) => {
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('switch', { name: /Moving connections/ }).click();
  await page.keyboard.press('Escape');
  const light = canvas(page).locator('[class~="ff-flow"]').first();
  await expect(light).toHaveCSS('opacity', '1');
  const offset = () => light.evaluate((el) => getComputedStyle(el).strokeDashoffset);
  const before = await offset();
  await expect.poll(offset).not.toBe(before);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(light).toHaveCSS('opacity', '0');
});
