import type { Parte } from '../../api/caixa';
import { ErroDaApi } from '../../api/cliente';
import { corrigirPagamento, marcarPedido, receberPedido, type PedidoInteiro } from '../../api/fila';
import { lerFalha } from '../../cadastro';
import { Button } from '../../components/Button';
import { MoneyDialog } from '../../components/MoneyDialog';
import { Notice } from '../../components/Notice';
import { useEnvio } from '../../envio';
import { formatarDinheiro } from '../../formato';
import { contarPagamento } from '../../pagamento';
import { contarCancelamento, dizerDevolucao, foiPagoAssim } from '../../pedido';
import { useSessao } from '../../sessao';
import { JanelaDoCupom } from '../cupom/JanelaDoCupom';
import { JanelaDePagamento } from '../pagamento/JanelaDePagamento';
import { usePedidoAberto, type Passo } from './aberto';
import { Cancelar } from './Cancelar';
import { Detalhes } from './Detalhes';

type Props = { id: number; onChange: () => Promise<unknown>; onClose: (aviso?: string) => void };

/** One order, whole, and what can be done with it now. Each step takes the place of the one before in this window. The payment, which has its own, opens when this one closes and gives its place back with the result.
 * A finger that goes on touching the same point never pays, cancels or delivers: what does it stands beside the button that led there, whatever the height of the window. The window of the payment does it at the left, so the order is delivered at the right, and its correction is asked there too. */
export function JanelaDoPedido({ id, onChange, onClose }: Props) {
  const dono = useSessao().sessao?.perfil === 'dono';
  const envio = useEnvio();
  const { pedido, caixa, falha, aviso, cabe, passo, juntar, abrir, esperar, reler, mudar, aindaCabe } = usePedidoAberto(id);
  const [corrigindo, qual] = [passo === 'corrigir', `pedido ${pedido?.numero}`];
  const pagando = passo === 'receber' || corrigindo;

  const marcar = (como: 'pronto' | 'entregue') => envio.enviar(async () => {
    await mudar(() => marcarPedido(pedido!.id, como), ({ preparo }) => preparo === como);
    await esperar(onChange());
    onClose(`Pedido ${pedido!.numero} ${como}.`);
  }, `Não sabemos se o ${qual} ficou ${como}.`);
  const cancelar = (enviar: () => Promise<PedidoInteiro>) => envio.enviar(async () => {
    // Of an owner the API asks no password, so nothing else would stop who read that there is nothing to give back.
    const lido = dono ? await reler() : undefined;
    if (lido && lido.preparo !== 'cancelado' && dizerDevolucao(lido) !== dizerDevolucao(pedido!)) throw new ErroDaApi(`O pagamento do ${qual} mudou agora em outro aparelho, e ele não foi cancelado. Veja o que devolver e cancele de novo.`, 409);
    const agora = await mudar(enviar, ({ preparo }) => preparo === 'cancelado');
    await esperar(onChange());
    juntar({ aviso: contarCancelamento(agora) });
  }, `Não sabemos se o ${qual} foi cancelado.`);
  const pagar = async (partes: Parte[]) => {
    try {
      const pago = await mudar(() => (corrigindo ? corrigirPagamento : receberPedido)(pedido!.id, partes), (agora) => foiPagoAssim(agora, partes));
      await esperar(Promise.all([onChange(), reler()]));
      juntar({ passo: 'ver', aviso: corrigindo ? `Pagamento do ${qual} corrigido.` : contarPagamento(pago) });
    } catch (causa) {
      if (aindaCabe(passo)) throw causa;
      envio.recusar(lerFalha(causa).message); // this window has taken the place of the one of the payment
    }
  };

  const irPara = (novo: Passo) => { envio.recusar(null); juntar({ passo: novo, aviso: null }); };
  const total = formatarDinheiro(pedido?.total_centavos ?? 0);
  const receber = <Button variant="receive" onClick={() => irPara('receber')}>Receber {total}</Button>;
  return (
    <>
      <MoneyDialog title={pedido ? `Pedido ${pedido.numero}` : 'Pedido'} open={!pagando && passo !== 'cupom'} step={`${passo} ${pedido !== undefined}`} sent={envio} onClose={() => onClose()}>
        <Notice tone="success" message={aviso} />
        <Notice tone="failure" message={falha ?? null} action={{ label: 'Ler o pedido de novo', onClick: abrir }} />
        {!pedido && !falha && <p>Carregando…</p>}
        {pedido && cabe && passo === 'ver' && (
          <>
            <Detalhes pedido={pedido}>
              <div className="flex flex-wrap gap-sm empty:hidden">
                {cabe.corrigir && <Button onClick={() => irPara('corrigir')}>Corrigir forma de pagamento</Button>}
                {cabe.cupom && <Button onClick={() => irPara('cupom')}>Ver cupom</Button>}
              </div>
            </Detalhes>
            <div className="sticky -bottom-xl -mx-xl grid gap-md border-t border-border bg-surface px-xl py-md">
              <p className="flex items-baseline justify-between"><span className="t-section">Total</span><span className="t-number-lg">{total}</span></p>
              <div className="flex flex-wrap items-center gap-sm empty:hidden">
                {cabe.cancelar && <span className="mr-auto"><Button onClick={() => irPara('cancelar')}>Cancelar {qual}</Button></span>}
                {cabe.pronto && <Button variant={cabe.receber ? 'option' : 'receive'} onClick={() => marcar('pronto')}>Pronto</Button>}
                {cabe.entregar && <Button variant={cabe.receber || cabe.pronto ? 'option' : 'receive'} onClick={() => (cabe.receber ? irPara('entregar') : marcar('entregue'))}>Entregue</Button>}
                {cabe.receber && receber}
              </div>
            </div>
          </>
        )}
        {passo === 'entregar' && (
          <>
            <p>O {qual} ainda não foi pago: falta receber {total}. Entregar assim mesmo? Ele continua em Pedidos a receber, no Caixa.</p>
            <div className="flex flex-wrap items-center gap-sm">
              <Button onClick={() => irPara('ver')}>Voltar ao pedido</Button>
              <span className="mr-auto"><Button onClick={() => marcar('entregue')}>Entregar sem receber</Button></span>
              {receber}
            </div>
          </>
        )}
        {pedido && passo === 'cancelar' && <Cancelar pedido={pedido} dono={dono} cancelar={cancelar} voltar={() => irPara('ver')} />}
      </MoneyDialog>
      <JanelaDePagamento title={`${corrigindo ? 'Corrigir pagamento do' : 'Receber'} ${qual}`} total={pedido?.total_centavos ?? 0} open={pagando} caixaFechado={caixa === null} receber={pagar} onClose={abrir} />
      <JanelaDoCupom id={passo === 'cupom' ? id : null} onClose={() => irPara('ver')} />
    </>
  );
}
