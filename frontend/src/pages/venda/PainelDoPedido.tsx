import { useEffect, useRef } from 'react';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { OrderLine } from '../../components/OrderLine';
import { TextField } from '../../components/TextField';
import { formatarDinheiro } from '../../formato';
import { aceitaDepois, escreverEscolhas, lerRegistrado, somar, TIPOS, valorDaLinha, type Venda } from '../../venda';

/** Who the order is for. At the counter nothing is required; who comes to pick it up is called by the name. */
function ParaQuem({ venda: { tipo, nome, mesa }, onChange }: { venda: Venda; onChange: (parte: Partial<Venda>) => void }) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-sm">
      <TextField label={tipo === 'balcao' ? 'Nome (opcional)' : 'Nome de quem vem buscar'} name="nome" autoComplete="off" maxLength={120} value={nome} onChange={(evento) => onChange({ nome: evento.target.value })} />
      {tipo === 'balcao' && <TextField label="Mesa (opcional)" autoComplete="off" maxLength={20} value={mesa} onChange={(evento) => onChange({ mesa: evento.target.value })} />}
    </div>
  );
}

type Props = { venda: Venda; motivo: string | null; parado: string | null; enviando: boolean; onChange: (parte: Partial<Venda>) => void; onOpen: (linha: number) => void; onLater: () => void; onReceive: () => void; onBack: () => void };

/** The order at the right of the screen: only its lines scroll, and the total and the button that receives stay in the same corner. `motivo` says why it cannot be received and `parado`, why what was already sent cannot change. On a phone it is a screen of its own, with `onBack`, and all of it scrolls when it does not fit. */
export function PainelDoPedido({ venda, motivo, parado, enviando, onChange, onOpen, onLater, onReceive, onBack }: Props) {
  const { linhas, tipo } = venda;
  const registrado = lerRegistrado(venda);
  const total = formatarDinheiro(somar(linhas));
  const lista = useRef<HTMLUListElement>(null);
  useEffect(() => { lista.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }); }, [linhas.at(-1)?.id]); // the line that came in is in view
  return (
    <>
      <div className="grid gap-md p-lg pb-sm">
        <div className="flex items-center justify-between gap-md">
          <h2 className="t-title">{registrado ? `Pedido ${registrado.numero}` : 'Pedido novo'}</h2>
          <Badge tone={registrado ? 'low' : 'neutral'}>{registrado ? 'A receber' : TIPOS[tipo]}</Badge>
        </div>
        <ParaQuem venda={venda} onChange={onChange} />
      </div>
      <ul ref={lista} aria-label="Itens do pedido" className="min-h-queue-bar flex-1 overflow-y-auto px-lg py-sm">
        {linhas.map((linha) => <li key={linha.id}><OrderLine quantityThousandths={linha.unidades * 1000} name={linha.produto.nome} note={escreverEscolhas(linha)} totalCents={valorDaLinha(linha)} onOpen={() => onOpen(linha.id)} /></li>)}
      </ul>
      <div className="grid gap-md border-t border-border p-lg">
        <p className="flex items-baseline justify-between"><span>Total</span><span className="t-number-lg">{total}</span></p>
        <p role="status" className="t-label text-text-muted empty:absolute">{enviando ? 'Enviando…' : parado ?? motivo}</p>
        {(registrado || aceitaDepois(venda)) && <Button disabled={motivo !== null || enviando} onClick={onLater}>Receber depois</Button>}
        <Button variant="receive" disabled={motivo !== null || enviando} onClick={onReceive}>Receber {total}</Button>
        <div className="grid lg:hidden"><Button onClick={onBack}>Voltar aos produtos</Button></div>
      </div>
    </>
  );
}
