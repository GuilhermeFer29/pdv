/** Money travels as integer cents and quantities as integer thousandths, so sums are exact. */
function conferirInteiro(valor: number, nome: string): void {
  if (!Number.isSafeInteger(valor)) throw new RangeError(`${nome} precisa ser um número inteiro, e veio ${valor}`);
}

export function formatarDinheiro(centavos: number, comSimbolo = true): string {
  conferirInteiro(centavos, 'O valor em centavos');
  const absoluto = Math.abs(centavos);
  const inteiro = Math.floor(absoluto / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${centavos < 0 ? '-' : ''}${comSimbolo ? 'R$ ' : ''}${inteiro},${String(absoluto % 100).padStart(2, '0')}`;
}

export function formatarQuantidade(milesimos: number, unidade = 'un'): string {
  conferirInteiro(milesimos, 'A quantidade em milésimos');
  const absoluto = Math.abs(milesimos);
  const inteiro = Math.floor(absoluto / 1000);
  const resto = absoluto % 1000;
  const numero = unidade !== 'un' || resto !== 0 ? `${inteiro},${String(resto).padStart(3, '0')}` : `${inteiro}`;
  return `${milesimos < 0 ? '-' : ''}${numero} ${unidade}`;
}

/** Up to 9 digits, then up to `casas` decimals after a dot. Returns the value as an integer of the smallest part. */
function lerDecimal(limpo: string, casas: number): number | null {
  const partes = new RegExp(`^(\\d{1,9})(?:\\.(\\d{1,${casas}}))?$`).exec(limpo);
  if (!partes) return null;
  return Number(partes[1]) * 10 ** casas + Number((partes[2] ?? '').padEnd(casas, '0'));
}

/** Reads what a person typed ("12,50", "12.50", "1.234,56", "R$ 12") into cents. Returns null when it is not a value. */
export function lerDinheiro(texto: string): number | null {
  const digitado = texto.trim().replace(/^R\$\s*/, '');
  // "1.234" and "1.234,56" use the dot for thousands; "12.50" uses it as the decimal mark.
  const comMilhar = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(digitado);
  return lerDecimal(comMilhar ? digitado.replace(/\./g, '').replace(',', '.') : digitado.replace(',', '.'), 2);
}

/** Reads "2", "1,25" or "0.005" into thousandths. A dot is always the decimal mark here. */
export function lerQuantidade(texto: string): number | null {
  return lerDecimal(texto.trim().replace(',', '.'), 3);
}
