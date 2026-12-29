import { createServer } from 'node:net';
import { defineConfig } from '@playwright/test';
import telas from '../../playwright.config';

/** A port that nobody is using now: the system itself, or another station, may be running at the same moment. */
const acharPorta = () => new Promise<string>((resolve) => {
  const servidor = createServer().listen(0, '127.0.0.1', () => { const { port } = servidor.address() as { port: number }; servidor.close(() => resolve(String(port))); });
});
// Each process of the round reads this file again, and all of them have to get the same answers.
process.env.PDV_PORTA ??= await acharPorta();
process.env.PDV_RODADA ??= String(Date.now());
const baseURL = `http://127.0.0.1:${process.env.PDV_PORTA}`;

export default defineConfig({
  testDir: '.', outputDir: '../../test-results/completo', reporter: 'line', timeout: 90_000,
  use: { ...telas.use, baseURL, hasTouch: true },
  webServer: { command: './servir.sh', url: `${baseURL}/api/saude`, reuseExistingServer: false },
});
