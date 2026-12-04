import { defineConfig } from '@playwright/test';

// Uses the browser already installed on the machine: Edge on Windows, Chrome on CI.
const channel = process.env.CI ? 'chrome' : 'msedge';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    channel,
    viewport: { width: 412, height: 860 }, // a phone-sized window
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  projects: [
    // Everything against the production build (what users get).
    { name: 'build', use: { baseURL: 'http://127.0.0.1:4174' } },
    // The dialog tests again against the development server, where React StrictMode is active.
    { name: 'dev', testMatch: /dialogs\.spec\.ts/, use: { baseURL: 'http://127.0.0.1:5175' } },
  ],
  webServer: [
    {
      command: 'npx vite preview --port 4174 --strictPort --host 127.0.0.1',
      url: 'http://127.0.0.1:4174',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'npx vite --port 5175 --strictPort --host 127.0.0.1',
      url: 'http://127.0.0.1:5175',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
