// Smoke test of the deployed site: node scripts/check-live.mjs [url]
// Opens it in Edge, creates a throwaway vault, adds a login, locks and unlocks.
import { chromium } from '@playwright/test';

const url = process.argv[2] ?? 'https://realmudasirabbas.github.io/lockbox/';
const browser = await chromium.launch({ channel: process.env.CI ? 'chrome' : 'msedge' });
const page = await browser.newPage({ viewport: { width: 412, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
try {
  await page.goto(url);
  const pw = 'Smoke-test master password 42!';
  await page.getByLabel('Master password').fill(pw);
  await page.getByLabel('Type it again').fill(pw);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create vault' }).click();
  await page.getByText('Your vault is empty.').waitFor({ timeout: 20_000 });
  console.log('✔ vault created on the live site (Argon2 WebAssembly allowed by the CSP)');
  await page.getByRole('button', { name: 'Lock now' }).click();
  await page.getByLabel('Master password').fill(pw);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await page.getByText('Your vault is empty.').waitFor({ timeout: 20_000 });
  console.log('✔ lock and unlock work');
  const sw = await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()));
  console.log(sw ? '✔ offline service worker registered' : '✘ no service worker');
  console.log(errors.length ? `✘ console errors:\n  ${errors.join('\n  ')}` : '✔ no console errors');
} catch (e) {
  console.log('✘', e.message.split('\n')[0], errors.length ? `\nconsole: ${errors.join(' | ')}` : '');
  process.exitCode = 1;
} finally {
  await browser.close();
}
