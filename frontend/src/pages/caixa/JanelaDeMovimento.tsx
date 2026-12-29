import { useState, type SubmitEvent } from 'react';
import { moverDinheiro, type Movimento } from '../../api/caixa';
import { AmountEntry } from '../../components/AmountEntry';
import { Button } from '../../components/Button';
import { MoneyDialog } from '../../components/MoneyDialog';
import { TextField } from '../../components/TextField';
import { useEnvio } from '../../envio';
import { formatarDinheiro } from '../../formato';

export const MOVIMENTOS = {
  sangria: { titulo: 'Tirar dinheiro do caixa (sangria)', nome: 'a sangria', feito: 'Sangria registrada', botao: (valor: string) => `Tirar ${valor} do caixa` },
  suprimento: { titulo: 'Pôr dinheiro no caixa (suprimento)', nome: 'o suprimento', feito: 'Suprimento registrado', botao: (valor: string) => `Pôr ${valor} no caixa` },
};
const novo = (tipo: Movimento['tipo']): Movimento => ({ identificador: crypto.randomUUID(), tipo, valor_centavos: 0, motivo: '' });

type Props = { tipo: Movimento['tipo']; open: boolean; onDone: (aviso: string) => void; onClose: () => void };

/**
 * Money that leaves the drawer or goes into it, without a sale. Its `identificador` lasts until it enters or its content changes.
 * No screen shows what already entered. So whoever closes the window without knowing finds the same question when opening it again, and not a new form that would send it twice.
 */
export function JanelaDeMovimento({ tipo, open, onDone, onClose }: Props) {
  const { titulo, nome, feito, botao } = MOVIMENTOS[tipo];
  const envio = useEnvio();
  const [movimento, setMovimento] = useState(() => novo(tipo));
  const [semMotivo, setSemMotivo] = useState(0); // how many times it was sent without a reason
  const mudar = (parte: Partial<Movimento>) => setMovimento((antes) => ({ ...antes, ...parte, identificador: crypto.randomUUID() }));
  const limpar = () => { envio.limpar(); setMovimento(novo(tipo)); setSemMotivo(0); };
  const valor = formatarDinheiro(movimento.valor_centavos);
  const lancar = () => {
    if (!movimento.valor_centavos) return envio.recusar('Digite o valor no teclado ao lado.');
    if (!movimento.motivo.trim()) return setSemMotivo(semMotivo + 1);
    return envio.enviar(() => moverDinheiro(movimento).then(() => { limpar(); onDone(`${feito}: ${valor}.`); }), `Não sabemos se ${nome} de ${valor} entrou.`);
  };
  return (
    <MoneyDialog title={titulo} open={open} step={String(semMotivo)} sent={envio} onClose={() => { if (envio.duvida === null) limpar(); onClose(); }}>
      <form noValidate onSubmit={(evento: SubmitEvent) => { evento.preventDefault(); void lancar(); }}>
        <AmountEntry label="Valor" cents={movimento.valor_centavos} onChange={(valor_centavos) => mudar({ valor_centavos })} onEnter={lancar}>
          <TextField label="Motivo" autoComplete="off" maxLength={200} value={movimento.motivo} onChange={(evento) => mudar({ motivo: evento.target.value })} error={semMotivo && !movimento.motivo.trim() ? 'Escreva o motivo, como “compra de gelo”.' : undefined} />
          <Button type="submit" variant="receive">{botao(valor)}</Button>
        </AmountEntry>
      </form>
    </MoneyDialog>
  );
}
