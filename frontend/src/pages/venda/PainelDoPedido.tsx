import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { OrderLine } from '../../components/OrderLine';
import { formatarDinheiro } from '../../formato';
import { useAssentar } from '../../repetir';
import { aceitaDepois, calcularTotal, escreverEscolhas, lerRegistrado, lerTaxa, TIPOS, valorDaLinha } from '../../venda';
import { ParaQuem, Sugestoes } from './ParaQuem';

type Props = Omit<ComponentProps<typeof ParaQuem>, 'sugerindo'> & { oferta: ReactNode; motivo: string | null; enviando: boolean; onNewClient: () => void; onOpen: (linha: number) => void; onLater: () => void; onReceive: () => void; onBack: () => void };

/** The order at the right of the screen: only its lines scroll, and the total and the button that receives stay in the same corner. `motivo` says why it cannot be received. On a phone it is a screen of its own, with `onBack`, and all of it scrolls when it does not fit. While a client is looked for, the suggestions take the place of the lines, and `oferta`, of a sale that was interrupted, the place of all that can change. */
export function PainelDoPedido({ oferta, venda, motivo, enviando, busca, onNewClient, onOpen, onLater, onReceive, onBack, ...paraQuem }: Props) {
  const { linhas, tipo, cliente } = venda;
  const registrado = lerRegistrado(venda);
  const [centavos, taxa] = [calcularTotal(venda), lerTaxa(venda)];
  const total = centavos === null ? '' : formatarDinheiro(centavos);
  const sugerindo = !cliente && busca.procurada !== '';
  // The list only counts while it is on the screen: it empties a moment after someone is chosen, and that would take the next touch away too.
  const semToque = useAssentar(String([Boolean(oferta), tipo, cliente?.id, sugerindo && busca.clientes.map(({ id }) => id)]));
  const lista = useRef<HTMLUListElement>(null);
  useEffect(() => { lista.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }); }, [linhas.at(-1)?.id]); // the line that came in is in view
  return (
    <>
      {oferta}
      <div className={oferta ? 'hidden' : `grid gap-sm p-lg pb-sm ${semToque}`}>
        <div className="flex items-center justify-between gap-md">
          <h2 className="t-title">{registrado ? `Pedido ${registrado.numero}` : 'Pedido novo'}</h2>
          <Badge tone={registrado ? 'low' : 'neutral'}>{registrado ? 'A receber' : TIPOS[tipo]}</Badge>
        </div>
        <ParaQuem venda={venda} busca={busca} sugerindo={sugerindo} {...paraQuem} />
      </div>
      {sugerindo && <div className={`contents ${semToque}`}><Sugestoes busca={busca} onChoose={paraQuem.onChoose} onNew={onNewClient} /></div>}
      <ul ref={lista} aria-label="Itens do pedido" className={oferta || sugerindo ? 'hidden' : `min-h-queue-bar flex-1 overflow-y-auto px-lg py-sm ${semToque}`}>
        {linhas.map((linha) => <li key={linha.id}><OrderLine quantityThousandths={linha.unidades * 1000} name={linha.produto.nome} note={escreverEscolhas(linha)} totalCents={valorDaLinha(linha)} onOpen={() => onOpen(linha.id)} /></li>)}
      </ul>
      <div className="grid gap-md border-t border-border p-lg">
        {taxa !== null && <p className="flex items-baseline justify-between"><span>Taxa de entrega</span><span className="t-number">{taxa ? formatarDinheiro(taxa) : 'Grátis'}</span></p>}
        <p className="flex items-baseline justify-between"><span>Total</span><span className="t-number-lg">{total}</span></p>
        <p role="status" className="t-label text-text-muted empty:absolute">{enviando ? 'Enviando…' : motivo}</p>
        {(registrado || aceitaDepois(venda)) && <Button disabled={motivo !== null || enviando} onClick={onLater}>Receber depois</Button>}
        <Button variant="receive" disabled={motivo !== null || enviando} onClick={onReceive}>Receber {total}</Button>
        {!oferta && <div className="grid lg:hidden"><Button onClick={onBack}>Voltar aos produtos</Button></div>}
      </div>
    </>
  );
}
