import { api } from './cliente';
import type { Unidade } from './produtos';

interface Dinheiro { recebido_centavos: number; devolvido_centavos: number; ficou_centavos: number }
interface Contagem { pedidos: number; vendido_centavos: number }
interface Saida { nome: string; unidades: number; vendido_centavos: number }

/** The sums of a period, all made by the API: money in cents, what was sold in whole units and what was lost in thousandths. */
export interface Relatorio {
  resumo: Contagem & { medio_centavos: number; a_receber_centavos: number; cancelado_centavos: number; taxas_de_entrega_centavos: number };
  recebido: Dinheiro;
  formas: (Dinheiro & { forma: 'dinheiro' | 'pix' | 'debito' | 'credito' })[];
  tipos: (Contagem & { tipo: 'balcao' | 'retirada' | 'entrega' })[];
  horas: (Contagem & { hora: number })[];
  produtos: (Saida & { produto_id: number })[];
  adicionais: Saida[];
  /** `null` when nothing that was sold had a cost: nobody knows, which is not zero. */
  ganho: { vendido_centavos: number; custo_centavos: number; ganho_centavos: number } | null;
  sem_custo: string[];
  perdas: { produto_id: number; nome: string; unidade: Unidade; motivo: string; quantidade: number }[];
  cancelamentos: { dia: string; numero: number; total_centavos: number; motivo: string; cancelado_por: string }[];
}

/** Both days are in the period, written as "2026-03-09". */
export const verRelatorio = (de: string, ate: string) => api<Relatorio>(`/relatorios?${new URLSearchParams({ de, ate })}`);
