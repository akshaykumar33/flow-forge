import { expect, type Page } from '@playwright/test';

export const canvas = (page: Page) => page.getByRole('img', { name: /Diagram canvas/ });
export const node = (page: Page, id: string) => canvas(page).locator(`[data-node-id="${id}"]`);
export const inspector = (page: Page) => page.getByRole('complementary', { name: 'Inspector' });
export const sourceBox = (page: Page) => page.getByRole('textbox', { name: 'Mermaid source' });
export const tab = (page: Page, name: string) => page.getByRole('tab', { name });

/** Runs a command the way a keyboard user does. */
export async function command(page: Page, name: string) {
  await page.keyboard.press('ControlOrMeta+k');
  const menu = page.getByRole('dialog', { name: 'Search and commands' });
  await menu.getByRole('combobox').fill(name);
  await menu.getByRole('option', { name, exact: true }).click();
  await expect(menu).toHaveCount(0);
}

export async function chooseTheme(page: Page, name: string) {
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('radio', { name }).click();
  await page.keyboard.press('Escape');
}

export async function exportAs(page: Page, name: RegExp) {
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name }).click(),
  ]);
  return download;
}
