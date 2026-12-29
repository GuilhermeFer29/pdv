import { expect } from '@playwright/test';
import { tocar } from './caixa';
import { abrir, pedir, test } from './venda';

test('no endereço da rede da loja, sem https, o navegador não faz identificador, e a venda abre e registra do mesmo jeito', async ({ page, balcao }) => {
  await page.addInitScript(() => { delete (Crypto.prototype as Partial<Crypto>).randomUUID; });
  await abrir(page);
  for (let i = 0; i < 2; i += 1) {
    await pedir(page, 'X-bacon');
    await tocar(page, ['Receber R$ 22,00', 'Pix']);
    await expect.poll(() => balcao.enviados.length).toBe(i + 1);
  }
  const numeros = balcao.enviados.map(({ identificador }) => identificador);
  expect(new Set(numeros).size).toBe(2);
  for (const numero of numeros) expect(numero).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); // version 4, as the API asks
});
