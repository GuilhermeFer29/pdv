import { defineConfig } from '@playwright/test';
import { portaDeTeste } from './tests/telas/porta';

// One port for each copy of the code: two stations can test their screens at the same moment.
const PORTA = portaDeTeste(process.cwd());
const ENDERECO = `http://127.0.0.1:${PORTA}`;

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
  webServer: { command: `npm run dev -- --port ${PORTA} --strictPort --host 127.0.0.1`, url: ENDERECO, reuseExistingServer: false },
});
