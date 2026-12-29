import { useState } from 'react';
import { fecharCaixa, type Fechamento, type Forma } from '../../api/caixa';
import { AmountEntry } from '../../components/AmountEntry';
import { Button } from '../../components/Button';
import { Filled } from '../../components/LeaveGuard';
import { MoneyDialog } from '../../components/MoneyDialog';
import { useEnvio } from '../../envio';
import { formatarDinheiro, formatarMomento } from '../../formato';
import { FORMAS } from '../../pagamento';
import { useRascunho } from '../../rascunho';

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

const INICIO: { contado: number; conferindo: boolean; conta: Fechamento | null } = { contado: 0, conferindo: false, conta: null };
type Props = { caixa: number; aReceber: number; open: boolean; onClose: () => void };

/** The end of the day in three steps: what the person counted, what is going to happen and, only after it is closed, how much there should be. */
export function JanelaDeFechamento({ caixa, aReceber, open, onClose }: Props) {
  const envio = useEnvio();
  const [{ contado, conferindo, conta }, setEstado] = useState(INICIO);
  const valor = formatarDinheiro(contado);
  useRascunho('contado', () => contado || null, (antes) => setEstado({ ...INICIO, contado: antes }));
  const conferir = () => setEstado({ contado, conferindo: true, conta: null });
  const fechar = () => envio.enviar(async () => setEstado({ ...INICIO, conta: await fecharCaixa(caixa, contado) }), 'Não sabemos se o caixa fechou.');
  const ficam = aReceber > 0 && <p>{aReceber === 1 ? '1 pedido continua a receber, e fica' : `${aReceber} pedidos continuam a receber, e ficam`} para o próximo caixa.</p>;
  const oQueAcontece = <><p>Você contou <strong>{valor}</strong> na gaveta. O caixa fecha com esse valor e não abre de novo: a próxima venda começa em outro caixa.</p>{ficam}</>;
  return (
    <MoneyDialog title="Fechamento do caixa" open={open} step={`${conferindo} ${conta?.id}`} sent={envio} onClose={() => { setEstado(INICIO); envio.limpar(); onClose(); }}>
      <Filled when={contado > 0} />
      {conta ? <Conta conta={conta} /> : (
        <AmountEntry label="Contado na gaveta" cents={contado} onChange={(centavos) => setEstado({ ...INICIO, contado: centavos })} onEnter={conferir} action={<Button variant="receive" onClick={conferir}>Continuar com {valor}</Button>}
          question={conferindo ? { text: oQueAcontece, back: 'Contar de novo', onBack: () => setEstado({ ...INICIO, contado }), go: `Fechar caixa com ${valor}`, onGo: fechar } : null}>
          <p>Conte todo o dinheiro que está na gaveta, com o troco do começo do dia, e digite o valor. A diferença aparece depois de fechar.</p>
        </AmountEntry>
      )}
    </MoneyDialog>
  );
}
