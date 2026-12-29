import type { Fechamento, Forma } from '../../api/caixa';
import { formatarDinheiro, formatarMomento } from '../../formato';
import { FORMAS } from '../../pagamento';

type Linha = readonly [nome: string, valor: number | string];

/** Names at the left and values at the right. A number is money, in cents. */
export function Linhas({ linhas }: { linhas: readonly Linha[] }) {
  return <dl>{linhas.map(([nome, valor]) => <div key={nome} className="flex items-baseline justify-between gap-lg border-b border-border py-sm"><dt>{nome}</dt><dd className="t-number">{typeof valor === 'number' ? formatarDinheiro(valor) : valor}</dd></div>)}</dl>;
}

export const contarDiferenca = (centavos: number) => (centavos ? `${centavos > 0 ? 'Sobrou' : 'Faltou'} ${formatarDinheiro(Math.abs(centavos))}` : 'Bateu');

/** The whole count of a register that was closed, as the API keeps it: nothing is added up here. What went back to a customer only shows when there was some. */
export function Conta({ conta }: { conta: Fechamento }) {
  const naForma = (forma: Forma) => ([[`${FORMAS[forma]} recebido`, conta[`${forma}_centavos`]], [`${FORMAS[forma]} devolvido`, -conta[`devolvido_${forma}_centavos`]]] as const).filter(([, valor], i) => i === 0 || valor);
  return (
    <>
      <p className={`rounded-md bg-background p-lg text-center t-title ${conta.diferenca_centavos < 0 ? 'text-danger' : ''}`}>{contarDiferenca(conta.diferenca_centavos)}</p>
      <div className="grid items-start gap-x-xl sm:grid-cols-2">
        <Linhas linhas={[['Dinheiro na gaveta ao abrir', conta.fundo_centavos], ...naForma('dinheiro'), ['Suprimentos', conta.suprimentos_centavos], ['Sangrias', -conta.sangrias_centavos], ['Deveria ter na gaveta', conta.esperado_centavos], ['Contado na gaveta', conta.contado_centavos]]} />
        <Linhas linhas={[...naForma('pix'), ...naForma('debito'), ...naForma('credito'), ['Pedidos que ficaram a receber', String(conta.pedidos_a_receber)], [`Aberto por ${conta.aberto_por}`, formatarMomento(conta.aberto_em)], [`Fechado por ${conta.fechado_por}`, formatarMomento(conta.fechado_em)]]} />
      </div>
    </>
  );
}
