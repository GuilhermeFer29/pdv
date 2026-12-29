import { useState } from 'react';
import { abrirCaixa } from '../../api/caixa';
import { AmountEntry } from '../../components/AmountEntry';
import { Button } from '../../components/Button';
import { Filled } from '../../components/LeaveGuard';
import type { Envio } from '../../envio';
import { formatarDinheiro } from '../../formato';
import { useRascunho } from '../../rascunho';

/** What goes inside a window that opens the register, on its own or on the way to a payment. The notice says what the API has, which is not what was typed if someone opened it before. Only the button opens it: a code read here by accident would be a value that nobody can correct, and its Enter does nothing. With a `rascunho`, the value comes back after a session that ended. */
export function AbrirCaixa({ envio, onOpen, rascunho }: { envio: Envio; rascunho?: string; onOpen: (aviso: string) => void | Promise<void> }) {
  const [fundo, setFundo] = useState(0);
  useRascunho(rascunho, () => fundo || null, setFundo);
  const abrir = () => envio.enviar(() => abrirCaixa(fundo).then(({ fundo_centavos, aberto_por }) => onOpen(`Caixa aberto por ${aberto_por}, com ${formatarDinheiro(fundo_centavos)} na gaveta.`)), 'Não sabemos se o caixa abriu.');
  return (
    <AmountEntry label="Dinheiro na gaveta" cents={fundo} onChange={setFundo}>
      <Filled when={fundo > 0} />
      <p>O caixa está fechado. Conte o dinheiro que já está na gaveta, digite o valor e abra o caixa. Se não há nenhum, abra com R$ 0,00.</p>
      <Button variant="receive" onClick={abrir}>Abrir caixa com {formatarDinheiro(fundo)}</Button>
    </AmountEntry>
  );
}
