// End-to-end tests in a real browser (Edge locally, Chrome on CI), phone-sized.
import { expect, type Page, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const MASTER = 'Chai at 5 with Ali, then cricket!';

async function createVault(page: Page, password = MASTER) {
  await page.goto('/');
  await page.getByLabel('Master password').fill(password);
  await page.getByLabel('Type it again').fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByText('Your vault is empty.')).toBeVisible({ timeout: 20_000 });
}

async function addLogin(page: Page, o: { title: string; username: string; password?: string; url?: string; totp?: string }) {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: /Login/ }).click();
  await page.getByLabel('Name', { exact: true }).fill(o.title);
  await page.getByLabel('Username or email').fill(o.username);
  if (o.password) await page.getByLabel('Password', { exact: true }).fill(o.password);
  if (o.url) await page.getByLabel('Website').fill(o.url);
  if (o.totp) await page.getByLabel('2FA secret (optional)').fill(o.totp);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: o.title })).toBeVisible();
}

async function unlock(page: Page, password = MASTER) {
  await page.getByLabel('Master password').fill(password);
  await page.getByRole('button', { name: 'Unlock' }).click();
}

test('create a vault: weak passwords are refused, and the warning must be accepted', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Create vault' })).toBeDisabled(); // checkbox not ticked yet
  await page.getByLabel('Master password').fill('pakistan123');
  await page.getByLabel('Type it again').fill('pakistan123');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByRole('alert')).toContainText(/too easy to guess|at least 10/);
  await page.getByLabel('Master password').fill(MASTER);
  await page.getByLabel('Type it again').fill(MASTER + 'x');
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByRole('alert')).toContainText('different');
  await page.getByLabel('Type it again').fill(MASTER);
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByText('Your vault is empty.')).toBeVisible({ timeout: 20_000 });
});

test('a login with generated password and live 2FA code; copying clears the clipboard', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lockbox:settings', JSON.stringify({ clipboardSeconds: 1 })));
  await createVault(page);

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: /Login/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('GitHub');
  await page.getByLabel('Username or email').fill('ali@example.com');
  await page.getByRole('button', { name: 'Generate a password' }).click();
  const generated = await page.getByLabel('Generated password').textContent();
  expect(generated).toHaveLength(20);
  await page.getByRole('button', { name: 'Use this password' }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue(generated!);
  await page.getByLabel('2FA secret (optional)').fill('otpauth://totp/GitHub:ali?secret=JBSWY3DPEHPK3PXP&issuer=GitHub');
  await page.getByRole('button', { name: 'Save' }).click();

  // The password is hidden until "show" is pressed.
  await expect(page.getByTestId('password-value')).toHaveText('••••••••••••');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.getByTestId('password-value')).toHaveText(generated!);

  // The 2FA code: 6 digits in two groups, with a countdown.
  await expect(page.getByLabel('2FA code', { exact: true })).toHaveText(/^\d{3} \d{3}$/);
  await expect(page.getByLabel(/seconds left/)).toBeVisible();

  // Copy: the clipboard gets the password, then is wiped after the configured time (1 s here).
  await page.getByRole('button', { name: 'Copy Password' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(generated);
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()), { timeout: 5000 }).toBe('');
});

test('lock, wrong password, unlock, reload: data is kept and stored only encrypted', async ({ page }) => {
  await createVault(page);
  await addLogin(page, { title: 'Daraz', username: 'ali-shopper', password: 'Daraz-Secret-2026!', url: 'daraz.pk' });

  // Nothing readable in the browser's database.
  const raw = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const req = indexedDB.open('lockbox');
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['meta', 'entries'], 'readonly');
          Promise.all(
            ['meta', 'entries'].map((s) => new Promise((r) => (tx.objectStore(s).getAll().onsuccess = (e) => r((e.target as IDBRequest).result)))),
          ).then((all) => resolve(JSON.stringify(all)));
        };
      }),
  );
  expect(raw.length).toBeGreaterThan(100);
  for (const secret of ['Daraz', 'ali-shopper', 'Daraz-Secret-2026!', 'daraz.pk', MASTER]) expect(raw).not.toContain(secret);

  await page.getByRole('button', { name: 'Back to list' }).click();
  await page.getByRole('button', { name: 'Lock now' }).click();
  await expect(page.getByRole('heading', { name: 'Lockbox is locked' })).toBeVisible();
  await unlock(page, 'not my password');
  await expect(page.getByRole('alert')).toContainText('Wrong master password');

  await page.reload(); // like closing and reopening the app
  await expect(page.getByRole('heading', { name: 'Lockbox is locked' })).toBeVisible();
  await unlock(page);
  await expect(page.getByRole('button', { name: /Daraz/ })).toBeVisible({ timeout: 20_000 });
});

test('auto-lock after the chosen idle time', async ({ page }) => {
  await page.clock.install();
  await createVault(page);
  await page.clock.fastForward('04:00');
  await expect(page.getByText('Your vault is empty.')).toBeVisible(); // default is 5 minutes
  await page.clock.fastForward('01:30');
  await expect(page.getByRole('heading', { name: 'Lockbox is locked' })).toBeVisible();
});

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

test('notes, search and filters', async ({ page }) => {
  await createVault(page);
  await addLogin(page, { title: 'Gmail', username: 'ali@gmail.com', password: 'g-pass-very-long-1' });
  await page.getByRole('button', { name: 'Back to list' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: /Secure note/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('Bank PIN');
  await page.getByLabel('Secret note').fill('Meezan card PIN 4321');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Back to list' }).click();

  const list = page.getByRole('list', { name: 'Entries' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await page.getByLabel('Search the vault').fill('meezan'); // note bodies are searchable
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await page.getByLabel('Search the vault').fill('');
  await page.getByRole('button', { name: 'Logins' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Gmail');
});

test('backup → erase → restore with the master password', async ({ page }) => {
  await createVault(page);
  await addLogin(page, { title: 'Facebook', username: 'ali.fb', password: 'fb-long-password-1' });
  await page.getByRole('button', { name: 'Settings' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a backup file' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^lockbox-backup-\d{4}-\d{2}-\d{2}\.lockbox$/);
  const file = path.join(os.tmpdir(), `lockbox-e2e-${Date.now()}.lockbox`);
  await download.saveAs(file);
  const content = readFileSync(file, 'utf8');
  expect(content).toContain('lockbox-backup');
  expect(content).not.toContain('Facebook');

  await page.getByRole('button', { name: 'Erase this vault…' }).click();
  await page.getByLabel('Type ERASE to confirm').fill('ERASE');
  await page.getByRole('button', { name: 'Erase everything' }).click();
  await expect(page.getByRole('button', { name: 'Create vault' })).toBeVisible();

  await page.getByRole('tab', { name: 'Restore backup' }).click();
  await page.getByLabel('Backup file (.lockbox)').setInputFiles(file);
  await page.getByLabel('The master password of that backup').fill('wrong one');
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('alert')).toContainText('Wrong master password');
  await page.getByLabel('The master password of that backup').fill(MASTER);
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('button', { name: /Facebook/ })).toBeVisible({ timeout: 20_000 });
});

test('import from a Chrome CSV, then the security check finds reused, weak and breached passwords', async ({ page }) => {
  // The breach service is faked here; only the 5-character hash prefix may be requested.
  const requested: string[] = [];
  await page.route('https://api.pwnedpasswords.com/range/*', async (route) => {
    const prefix = route.request().url().split('/').pop()!;
    requested.push(prefix);
    // SHA-1("password123") = CBFDAC6008F9CAB4083784CBD1874F76618D2A97 → reported as breached
    await route.fulfill({ body: prefix === 'CBFDA' ? 'C6008F9CAB4083784CBD1874F76618D2A97:251682\r\n' : 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0\r\n' });
  });
  await createVault(page);

  const csv = path.join(os.tmpdir(), `chrome-${Date.now()}.csv`);
  writeFileSync(csv, 'name,url,username,password,note\nfacebook.com,https://facebook.com,ali,password123,\ninstagram.com,https://instagram.com,ali,password123,\nbank,https://bank.example,ali,Very-Long-Unique-Passphrase-77!,\n');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /Import from Chrome/ }).click();
  await page.getByLabel('CSV file').setInputFiles(csv);
  await expect(page.getByText(/Imported 3 logins from Chrome \/ Edge/)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Entries' }).getByRole('listitem')).toHaveCount(3);

  await page.getByRole('button', { name: 'Security check' }).click();
  await page.getByRole('button', { name: 'Check all passwords' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Done.' })).toBeVisible({ timeout: 20_000 });
  const scores = page.locator('.score');
  await expect(scores.filter({ hasText: 'breached' })).toContainText('2');
  await expect(scores.filter({ hasText: 'reused' })).toContainText('2');
  await expect(scores.filter({ hasText: 'weak' })).toContainText('2');
  expect(requested.every((p) => /^[0-9A-F]{5}$/.test(p))).toBe(true);
  expect(requested).toHaveLength(3);
});
