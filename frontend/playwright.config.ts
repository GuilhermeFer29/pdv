import { defineConfig } from '@playwright/test';

const ENDERECO = 'http://127.0.0.1:5174';

export default defineConfig({
  testDir: 'tests/telas',
  fullyParallel: true,
  reporter: 'line',
  use: {
    baseURL: ENDERECO,
    viewport: { width: 1366, height: 768 },
    // The browser already on the machine: nothing is downloaded.
    launchOptions: { executablePath: '/usr/bin/chromium-browser' },
  },
  // Always a server of this copy, so a test never reads the screens of another one.
  webServer: { command: 'npm run dev -- --port 5174 --strictPort --host 127.0.0.1', url: ENDERECO, reuseExistingServer: false },
});
