// Dialogs and the entry form, checked on BOTH the production build and the development server.
// The dev server matters: React's StrictMode mounts components twice there, which once made every
// dialog close itself instantly (the production build was fine, so the other tests missed it).
import { expect, type Page, test } from '@playwright/test';

const MASTER = 'Chai at 5 with Ali, then cricket!';

async function createVault(page: Page, password = MASTER) {
  await page.goto('/');
  await page.getByLabel('Master password').fill(password);
  await page.getByLabel('Type it again').fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByText('Your vault is empty.')).toBeVisible({ timeout: 20_000 });
}

test('on a PC-sized window: the add menu is centred and closable, and the form can always be cancelled', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await createVault(page);

  // The add menu: in the middle of the screen, closes with Esc, a click outside, or Cancel.
  const openAdd = () => page.getByRole('button', { name: 'Add', exact: true }).click();
  await openAdd();
  const menu = page.getByRole('menu', { name: 'Add' });
  const box = (await menu.boundingBox())!;
  expect(Math.abs(box.y + box.height / 2 - 768 / 2)).toBeLessThan(120); // vertically centred
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await openAdd();
  await page.mouse.click(30, 700); // the dimmed area outside the box
  await expect(menu).toBeHidden();
  await openAdd();
  await page.getByRole('dialog', { name: 'Add to the vault' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(menu).toBeHidden();

  // Cancel with nothing typed: leaves at once.
  await openAdd();
  await page.getByRole('menuitem', { name: /Login/ }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('form', { name: 'New entry' })).toBeHidden();

  // Cancel after typing: asks first. "No" keeps the text, "Yes" discards it.
  await openAdd();
  await page.getByRole('menuitem', { name: /Login/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('Half-typed');
  page.once('dialog', (d) => d.dismiss());
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Half-typed');
  page.once('dialog', (d) => d.accept());
  await page.keyboard.press('Escape'); // Esc works as Cancel
  await expect(page.getByRole('form', { name: 'New entry' })).toBeHidden();
  await expect(page.getByText('Your vault is empty.')).toBeVisible();

  // Scrolled to the bottom of a long form, Cancel and Save are still on screen.
  await openAdd();
  await page.getByRole('menuitem', { name: /Login/ }).click();
  await page.getByLabel(/Favourite/).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Save' })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeInViewport();
});

test('every top-bar dialog opens and stays open', async ({ page }) => {
  await createVault(page);
  for (const [button, title] of [
    ['Password generator', 'Password generator'],
    ['Security check', 'Security check'],
    ['Settings', 'Settings'],
  ] as const) {
    await page.getByRole('button', { name: button }).click();
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(300); // the old bug closed dialogs a moment after they opened
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
});

