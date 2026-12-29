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

const [MAIOR_VALOR, MAIOR_QUANTIDADE] = [99_999_999, 999_999_999]; // the limits of the API

/** What is wrong in a price that was read, if anything. */
export const conferirValor = (lido: number | null, frase: string) => (lido === null ? frase : lido > MAIOR_VALOR ? `O maior preço é ${formatarDinheiro(MAIOR_VALOR)}.` : undefined);

/** What is wrong in a quantity as it was typed, if anything. */
export function conferirQuantidade(texto: string, frase: string, { inteira = false, comZero = false } = {}): string | undefined {
  const lida = lerQuantidade(texto);
  if (lida === null) return frase;
  if (lida > MAIOR_QUANTIDADE) return `A maior quantidade é ${digitarQuantidade(MAIOR_QUANTIDADE)}.`;
  if (inteira && lida % 1000 !== 0) return 'Este produto é contado inteiro. Digite um número sem vírgula, como 12.';
  return lida === 0 && !comZero ? 'Digite uma quantidade maior que zero.' : undefined;
}

/** A name or a search the way they are compared: "Pão " and "pao" are the same. */
export const semAcento = (texto: string): string => texto.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "2026-12-28T17:35:00Z" on the clock of the store: "28/12/2026 14:35". It is the time zone in which the API counts the days. */
export const formatarMomento = (instante: string): string => new Date(instante).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).replace(',', '');

// What may come between the digits: spaces, brackets, dot, slash, plus, dashes and the invisible marks of a number copied from WhatsApp. It is the rule of the API.
const PONTUACAO_DO_TELEFONE = /[\s().+/\-\u2010-\u2015\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
// 55 is also an area code: it is the country only when a whole phone comes after it.
const TELEFONE_COM_PAIS = /^(55)?([1-9]{2}(?:9\d{8}|[2-8]\d{7}))$/;

/** Reads a phone with its area code, typed or pasted from WhatsApp ("+55 43 99999-0000"), into its digits. Returns null when it is not a phone of Brazil. */
export function lerTelefone(texto: string): string | null {
  const [, pais, telefone = null] = TELEFONE_COM_PAIS.exec(texto.replace(PONTUACAO_DO_TELEFONE, '')) ?? [];
  // After "+" comes the country. Without the 55, a forgotten digit would make a phone of another area code.
  return texto.includes('+') && !pais ? null : telefone;
}

/** "43999990000" the way it is read: "(43) 99999-0000". */
export const formatarTelefone = (algarismos: string): string => algarismos.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

/** An instant of the API as "28/12/2026 às 08:02", in the time of Brasília, wherever the computer thinks it is. */
export const formatarMomento = (instante: string): string => new Date(instante).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).replace(', ', ' às ');

/** How long ago, in whole parts: "8 min", "2 h 5 min", "3 dias". A clock that is behind the one of the API counts as now. */
export function formatarEspera(instante: string, agora: number): string {
  const minutos = Math.max(0, Math.floor((agora - Date.parse(instante)) / 60_000));
  const [horas, dias] = [Math.floor(minutos / 60), Math.floor(minutos / 1440)];
  return dias ? `${dias} ${dias === 1 ? 'dia' : 'dias'}` : horas ? `${horas} h ${minutos % 60} min` : `${minutos} min`;
}
