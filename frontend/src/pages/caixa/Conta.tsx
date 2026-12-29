import type { Fechamento, Forma } from '../../api/caixa';
import { formatarDinheiro, formatarMomento } from '../../formato';
import { FORMAS } from '../../pagamento';

type Linha = readonly [nome: string, valor: string];

/** Names at the left and values at the right. */
export function Linhas({ linhas }: { linhas: readonly Linha[] }) {
  return <dl>{linhas.map(([nome, valor]) => <div key={nome} className="flex items-baseline justify-between gap-lg border-b border-border py-sm"><dt>{nome}</dt><dd className="t-number">{valor}</dd></div>)}</dl>;
}

export const contarDiferenca = (centavos: number) => (centavos ? `${centavos > 0 ? 'Sobrou' : 'Faltou'} ${formatarDinheiro(Math.abs(centavos))}` : 'Bateu');

/** The whole count of a register that was closed, as the API keeps it: nothing is added up here. What went back to a customer only shows when there was some. */
export function Conta({ conta }: { conta: Fechamento }) {
  const recebido = (forma: Forma): Linha[] => {
    const volta = conta[`devolvido_${forma}_centavos`];
    return [[`${FORMAS[forma]} recebido`, formatarDinheiro(conta[`${forma}_centavos`])], ...(volta ? [[`${FORMAS[forma]} devolvido`, formatarDinheiro(-volta)] as const] : [])];
  };
  return (
    <>
      <p className={`rounded-md bg-background p-lg text-center t-title ${conta.diferenca_centavos < 0 ? 'text-danger' : ''}`}>{contarDiferenca(conta.diferenca_centavos)}</p>
      <div className="grid items-start gap-x-xl sm:grid-cols-2">
        <Linhas linhas={[
          ['Dinheiro na gaveta ao abrir', formatarDinheiro(conta.fundo_centavos)], ...recebido('dinheiro'), ['Suprimentos', formatarDinheiro(conta.suprimentos_centavos)], ['Sangrias', formatarDinheiro(-conta.sangrias_centavos)],
          ['Deveria ter na gaveta', formatarDinheiro(conta.esperado_centavos)], ['Contado na gaveta', formatarDinheiro(conta.contado_centavos)],
        ]} />
        <Linhas linhas={[
          ...recebido('pix'), ...recebido('debito'), ...recebido('credito'), ['Pedidos que ficaram a receber', String(conta.pedidos_a_receber)],
          [`Aberto por ${conta.aberto_por}`, formatarMomento(conta.aberto_em)], [`Fechado por ${conta.fechado_por}`, formatarMomento(conta.fechado_em)],
        ]} />
      </div>
    </>
  );
}
