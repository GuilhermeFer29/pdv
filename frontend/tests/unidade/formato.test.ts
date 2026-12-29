import { describe, expect, it } from 'vitest';
import { digitarQuantidade, formatarDia, formatarDinheiro, formatarQuantidade, formatarTelefone, lerDinheiro, lerQuantidade, lerTelefone } from '../../src/formato';

describe('dinheiro em centavos', () => {
  it.each([
    [5100, 'R$ 51,00'],
    [5, 'R$ 0,05'],
    [123456, 'R$ 1.234,56'],
    [100000000, 'R$ 1.000.000,00'],
    [0, 'R$ 0,00'],
    [-500, '-R$ 5,00'],
    [-5, '-R$ 0,05'],
  ])('mostra %i como %s', (centavos, texto) => {
    expect(formatarDinheiro(centavos)).toBe(texto);
  });

  it('mostra sem o símbolo quando a tela já tem o rótulo', () => {
    expect(formatarDinheiro(123456, false)).toBe('1.234,56');
    expect(formatarDinheiro(-500, false)).toBe('-5,00');
  });

  it.each([
    ['51', 5100],
    ['51,5', 5150],
    ['0,05', 5],
    ['12.50', 1250],
    ['1.5', 150],
    ['1.234', 123400],
    ['1.234,56', 123456],
    ['R$ 1.234.567,89', 123456789],
    ['  R$12,00 ', 1200],
    ['999999999,99', 99999999999],
    ['0.50', 50],
  ])('lê "%s" como %i', (texto, centavos) => {
    expect(lerDinheiro(texto)).toBe(centavos);
  });

  it.each(['', ' ', 'abc', '1,234', '-5', '1,2,3', '1.2.3', '12,', ',50', '1.23,4.5', '1234567890', '1e3', '12 50', '0.500', '012.345', '1.234,567'])('recusa "%s"', (texto) => {
    expect(lerDinheiro(texto)).toBeNull();
  });

  it('soma sem erro de arredondamento', () => {
    expect(formatarDinheiro(lerDinheiro('0,10')! + lerDinheiro('0,20')!)).toBe('R$ 0,30');
  });

  it.each([12.5, Number.NaN, Number.POSITIVE_INFINITY])('trata %d centavos como erro, porque dinheiro nunca é fração', (centavos) => {
    expect(() => formatarDinheiro(centavos)).toThrow(RangeError);
  });
});

describe('quantidade em milésimos', () => {
  it.each([
    [12000, 'un', '12 un'],
    [1250, 'kg', '1,250 kg'],
    [500, 'un', '0,500 un'],
    [3000, 'kg', '3,000 kg'],
    [5, 'kg', '0,005 kg'],
    [1050, 'kg', '1,050 kg'],
    [0, 'un', '0 un'],
    [-500, 'kg', '-0,500 kg'],
    [-2000, 'un', '-2 un'],
  ])('mostra %i %s como %s', (milesimos, unidade, texto) => {
    expect(formatarQuantidade(milesimos, unidade)).toBe(texto);
  });

  it.each([['2', 2000], ['1,25', 1250], ['1,250', 1250], ['0.005', 5], ['0.500', 500], ['12.5', 12500], ['1000', 1000000], ['1.000,5', 1000500], [' 3 ', 3000]])('lê "%s" como %i', (texto, milesimos) => {
    expect(lerQuantidade(texto)).toBe(milesimos);
  });

  it.each(['', 'abc', '-1', '1,2345', '1,2,3', '1234567890', '1.000', '1.250', '12.345.678'])('recusa "%s"', (texto) => {
    expect(lerQuantidade(texto)).toBeNull();
  });

  it.each([[1500, '1,5'], [12000, '12'], [5, '0,005'], [1_000_000, '1000'], [999_999_999, '999999,999']])('escreve %i no campo como "%s", que se lê de volta igual', (milesimos, texto) => {
    expect(digitarQuantidade(milesimos)).toBe(texto);
    expect(lerQuantidade(texto)).toBe(milesimos);
  });

  it('trata quantidade quebrada como erro', () => {
    expect(() => formatarQuantidade(0.5)).toThrow(RangeError);
  });
});

describe('telefone e dia', () => {
  it.each([
    ['43999990000', '43999990000', '(43) 99999-0000'],
    [' (43) 3333.0000 ', '4333330000', '(43) 3333-0000'],
    ['+55 43 99999-0000', '43999990000', '(43) 99999-0000'],
    ['\u202a+55 43 99999\u20110000\u202c', '43999990000', '(43) 99999-0000'],
    ['5543999990000', '43999990000', '(43) 99999-0000'],
    ['55999990000', '55999990000', '(55) 99999-0000'],
    ['+55 55 3333-0000', '5533330000', '(55) 3333-0000'],
  ])('lê "%s" como %s, que se escreve %s', (texto, algarismos, escrito) => {
    expect(lerTelefone(texto)).toBe(algarismos);
    expect(formatarTelefone(algarismos)).toBe(escrito);
    expect(lerTelefone(escrito)).toBe(algarismos);
  });

  it.each(['', '99999-0000', '043 99999-0000', '4399999000', '43899990000', '439999900001', '+1 43 99999-0000', '+43 99999-0000', '+55 9999-0000', '43 99999-000O'])('recusa "%s"', (texto) => {
    expect(lerTelefone(texto)).toBeNull();
  });

  it('escreve o dia como se lê, sem mudar com o fuso do aparelho', () => {
    expect(formatarDia('2026-10-05')).toBe('05/10/2026');
  });
});
