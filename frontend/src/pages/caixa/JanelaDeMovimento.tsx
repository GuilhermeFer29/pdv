import { useState } from 'react';
import { lerPendente, moverDinheiro, type Movimento } from '../../api/caixa';
import { AmountEntry } from '../../components/AmountEntry';
import { Button } from '../../components/Button';
import { Filled } from '../../components/LeaveGuard';
import { MoneyDialog } from '../../components/MoneyDialog';
import { TextField } from '../../components/TextField';
import { useEnvio } from '../../envio';
import { formatarDinheiro, formatarMomento } from '../../formato';
import { useRascunho } from '../../rascunho';

export const MOVIMENTOS = {
  sangria: { titulo: 'Tirar dinheiro do caixa (sangria)', nome: 'a sangria', feito: 'Sangria registrada', botao: (valor: string) => `Tirar ${valor} do caixa` },
  suprimento: { titulo: 'Pôr dinheiro no caixa (suprimento)', nome: 'o suprimento', feito: 'Suprimento registrado', botao: (valor: string) => `Pôr ${valor} no caixa` },
};
const novo = (tipo: Movimento['tipo']): Movimento => ({ identificador: crypto.randomUUID(), tipo, valor_centavos: 0, motivo: '' });
/** `quando` is only known of what was sent before: the register may be another by now. */
export const dizerDuvida = ({ tipo, valor_centavos, quando }: Movimento) => `Não sabemos se ${MOVIMENTOS[tipo].nome} de ${formatarDinheiro(valor_centavos)}${quando ? `, de ${formatarMomento(new Date(quando).toISOString())},` : ''} entrou.`;
type Props = { tipo: Movimento['tipo']; open: boolean; onDone: (aviso: string) => void; onClose: () => void };

/**
 * Money that leaves the drawer or goes into it, without a sale. Its `identificador` lasts until it enters or its content changes.
 * No screen shows what already entered. So whoever closes the window, or the screen, without knowing finds the same question when opening it again, and not a new form that would send it twice. Only the button sends: a code that is read by accident ends with Enter, which here does nothing.
 */
export function JanelaDeMovimento({ tipo, open, onDone, onClose }: Props) {
  const { titulo, feito, botao } = MOVIMENTOS[tipo];
  const [movimento, setMovimento] = useState(() => lerPendente(tipo) ?? novo(tipo));
  const [semMotivo, setSemMotivo] = useState(0); // how many times it was sent without a reason
  const mudar = (parte: Partial<Movimento>) => setMovimento((antes) => ({ ...antes, ...parte, identificador: crypto.randomUUID() }));
  const limpar = () => { envio.limpar(); setMovimento(novo(tipo)); setSemMotivo(0); };
  const valor = formatarDinheiro(movimento.valor_centavos);
  const mover = (qual: Movimento) => moverDinheiro(qual).then(() => { limpar(); onDone(`${feito}: ${valor}.`); });
  const envio = useEnvio(lerPendente(tipo) && [() => mover(movimento), dizerDuvida(movimento)]);
  const digitado = envio.duvida === null && (movimento.valor_centavos > 0 || movimento.motivo.trim() !== '');
  useRascunho(tipo, () => (digitado && !lerPendente(tipo) ? movimento : null), setMovimento); // what was sent is already kept
  const lancar = () => {
    if (!movimento.valor_centavos) return envio.recusar('Digite o valor no teclado ao lado.');
    if (!movimento.motivo.trim()) return setSemMotivo(semMotivo + 1);
    const deAgora = { ...movimento, quando: undefined }; // the one that was refused is over: this is another send
    return envio.enviar(() => mover(deAgora), dizerDuvida(deAgora));
  };
  return (
    <MoneyDialog title={titulo} open={open} step={String(semMotivo)} sent={envio} onClose={() => { if (envio.duvida === null) limpar(); onClose(); }}>
      <Filled when={digitado} />
      <AmountEntry label="Valor" cents={movimento.valor_centavos} onChange={(valor_centavos) => mudar({ valor_centavos })}>
        <TextField label="Motivo" autoComplete="off" maxLength={200} value={movimento.motivo} onChange={(evento) => mudar({ motivo: evento.target.value })} error={semMotivo && !movimento.motivo.trim() ? 'Escreva o motivo, como “compra de gelo”.' : undefined} />
        <Button variant="receive" onClick={lancar}>{botao(valor)}</Button>
      </AmountEntry>
    </MoneyDialog>
  );
}
