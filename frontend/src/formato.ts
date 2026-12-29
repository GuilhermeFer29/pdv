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

/** A day as the API writes it, "2026-03-09", the way a person reads it: "09/03/2026". */
export const formatarDia = (dia: string): string => dia.split('-').reverse().join('/');

/** A quantity the way a person types it in a field: 1500 thousandths are "1,5". `lerQuantidade` reads it back. */
export const digitarQuantidade = (milesimos: number): string => String(milesimos / 1000).replace('.', ',');

/** Up to 9 digits, then up to `casas` decimals after a dot. Returns the value as an integer of the smallest part. */
function lerDecimal(limpo: string, casas: number): number | null {
  const partes = new RegExp(`^(\\d{1,9})(?:\\.(\\d{1,${casas}}))?$`).exec(limpo);
  if (!partes) return null;
  return Number(partes[1]) * 10 ** casas + Number((partes[2] ?? '').padEnd(casas, '0'));
}

// Dots that group thousands, as in "1.234" or "1.234.567,89". A group never starts with zero.
const COM_MILHAR = /^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/;
const semMilhar = (digitado: string): string => (COM_MILHAR.test(digitado) ? digitado.replace(/\./g, '') : digitado).replace(',', '.');

/** Reads what a person typed ("12,50", "12.50", "1.234,56", "R$ 12") into cents. Returns null when it is not a value. */
export function lerDinheiro(texto: string): number | null {
  // Money has two decimals, so "1.234" can only be one thousand; "12.50" uses the dot as the decimal mark.
  return lerDecimal(semMilhar(texto.trim().replace(/^R\$\s*/, '')), 2);
}

/** Reads "2", "1,25", "0.005" or "1.000,5" into thousandths. Returns null when it is not a quantity. */
export function lerQuantidade(texto: string): number | null {
  const digitado = texto.trim();
  // "1.250" could be one thousand two hundred and fifty or one and a quarter: refused, so the person types "1250" or "1,250".
  if (COM_MILHAR.test(digitado) && !digitado.includes(',')) return null;
  return lerDecimal(semMilhar(digitado), 3);
}
