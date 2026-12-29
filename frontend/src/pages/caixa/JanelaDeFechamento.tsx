import { useState } from 'react';
import { fecharCaixa, type Fechamento } from '../../api/caixa';
import { AmountEntry } from '../../components/AmountEntry';
import { Button } from '../../components/Button';
import { MoneyDialog } from '../../components/MoneyDialog';
import { useEnvio } from '../../envio';
import { formatarDinheiro } from '../../formato';
import { Conta } from './Conta';

const INICIO: { contado: number; conferindo: boolean; conta: Fechamento | null } = { contado: 0, conferindo: false, conta: null };
type Props = { caixa: number; aReceber: number; open: boolean; onClose: (mexeu: boolean) => void };

/** The end of the day in three steps: what the person counted, what is going to happen and, only after it is closed, how much there should be. */
export function JanelaDeFechamento({ caixa, aReceber, open, onClose }: Props) {
  const envio = useEnvio();
  const [{ contado, conferindo, conta }, setEstado] = useState(INICIO);
  const valor = formatarDinheiro(contado);
  const contar = (centavos: number, conferir = false) => setEstado({ contado: centavos, conferindo: conferir, conta: null });
  const fechar = () => envio.enviar(async () => setEstado({ ...INICIO, conta: await fecharCaixa(caixa, contado) }), 'Não sabemos se o caixa fechou.');
  return (
    <MoneyDialog title="Fechamento do caixa" open={open} step={`${conferindo} ${conta?.id}`} sent={envio} onClose={() => { setEstado(INICIO); onClose(envio.limpar()); }}>
      {conta ? <Conta conta={conta} /> : conferindo ? (
        <>
          <p>Você contou <strong>{valor}</strong> na gaveta. O caixa fecha com esse valor e não abre de novo: a próxima venda começa em outro caixa.</p>
          {aReceber > 0 && <p>{aReceber === 1 ? '1 pedido continua a receber, e fica' : `${aReceber} pedidos continuam a receber, e ficam`} para o próximo caixa.</p>}
          <div className="flex flex-wrap justify-end gap-sm">
            <Button onClick={() => contar(contado)}>Contar de novo</Button>
            <Button variant="primary" onClick={fechar}>Fechar caixa com {valor}</Button>
          </div>
        </>
      ) : (
        <AmountEntry label="Contado na gaveta" cents={contado} onChange={contar} onEnter={() => contar(contado, true)}>
          <p>Conte todo o dinheiro que está na gaveta, com o troco do começo do dia, e digite o valor. A diferença aparece depois de fechar.</p>
          <Button variant="receive" onClick={() => contar(contado, true)}>Continuar com {valor}</Button>
        </AmountEntry>
      )}
    </MoneyDialog>
  );
}
