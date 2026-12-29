import { defineConfig } from '@playwright/test';
import telas from '../../playwright.config';

process.env.PDV_PORTA ??= '8149';
const baseURL = `http://127.0.0.1:${process.env.PDV_PORTA}`;

/** Takes every picture of docs/fotos/ again, one after the other, because they are of the same store. How to run it: docs/desenvolver.md. */
export default defineConfig({
  testDir: '.', outputDir: '../../test-results/fotos', reporter: 'line', workers: 1, timeout: 60_000,
  use: { ...telas.use, baseURL, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
  webServer: { command: './servir.sh', url: `${baseURL}/api/saude`, reuseExistingServer: false, timeout: 180_000 },
});
