import { useNavigate } from 'react-router-dom';
import { listarFila } from '../../api/pedidos';
import { Button } from '../../components/Button';
import { QueueCard } from '../../components/QueueCard';
import { formatarEspera } from '../../formato';
import { useAssentar, useRepetir } from '../../repetir';
import { paraQuem } from '../../venda';

/** The open orders, under the products, in the order of the API: as many cards as fit, and the button that counts them all. A card that does not fit goes to a line below, out of sight, and only the Tab key brings that line into view. */
export function BarraDaFila() {
  const irPara = useNavigate();
  const { dados: fila, semRespostaDesde } = useRepetir(listarFila, 3000);
  const parada = semRespostaDesde !== null && formatarEspera(new Date(semRespostaDesde).toISOString(), Date.now()).replace(/^0/, 'menos de 1');
  const semToque = useAssentar(String(fila?.map(({ id }) => id)));
  return (
    <section aria-label="Fila" className="flex h-queue-bar min-w-0 items-center gap-md border-t border-border px-lg">
      <p role="status" className="max-w-[24ch] rounded-md bg-warning-soft p-sm t-label text-on-warning-soft empty:absolute empty:p-0">{parada && `Sem conexão. A fila está parada há ${parada}.`}</p>
      <div onBlur={({ currentTarget }) => { currentTarget.scrollTop = 0; }} className={`relative -ml-sm flex h-full min-w-0 flex-1 flex-wrap content-start gap-md overflow-hidden py-md pl-sm ${semToque}`}>
        {fila?.length === 0 && <p className="self-center text-text-muted">Nenhum pedido na fila. O próximo aparece aqui.</p>}
        {fila?.map((pedido) => (
          <QueueCard key={pedido.id} number={pedido.numero} label={paraQuem(pedido)} minutes={pedido.minutos} status={pedido.preparo === 'pronto' ? 'ready' : pedido.atrasado ? 'late' : 'preparing'} onOpen={() => irPara(`/fila?pedido=${pedido.id}`)} />
        ))}
      </div>
      <Button onClick={() => irPara('/fila')}>Ver fila{fila && ` (${fila.length})`}</Button>
    </section>
  );
}
