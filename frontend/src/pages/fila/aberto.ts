import { useEffect, useRef, useState } from 'react';
import { verCaixa, type Caixa } from '../../api/caixa';
import { ErroDaApi } from '../../api/cliente';
import { verPedido, type PedidoInteiro } from '../../api/fila';
import { lerFalha } from '../../cadastro';
import { dizerSituacao } from '../../pedido';

export type Passo = 'ver' | 'entregar' | 'receber' | 'corrigir' | 'cancelar';
type Lido = { pedido: PedidoInteiro; caixa: Caixa | null };
type Estado = { id: number | null; lido?: Lido; falha?: string; passo: Passo; aviso: string | null };

/** What can be done with the order as it is. In which register it was paid only the API knows: with one open the correction is offered, and the API refuses the one of a register that was closed. */
function verOQueCabe({ pedido: { preparo, pagamento, pagamentos }, caixa }: Lido) {
  const [vivo, aberto, pago] = [preparo !== 'cancelado', preparo === 'na_fila' || preparo === 'pronto', pagamento === 'pago'];
  return { ver: true, pronto: preparo === 'na_fila', entregar: aberto, receber: vivo && !pago, corrigir: vivo && pagamentos.length > 0 && caixa !== null, cancelar: vivo };
}

/** The order of the window, read when it opens, the step where the person is and what changes it. A step that no longer fits gives its place to the order as it is. */
export function usePedidoAberto(id: number | null) {
  const semResposta = useRef(false);
  const ultimo = useRef<Lido>(undefined); // as `lido`, for whoever asks in the middle of an action
  const [estado, setEstado] = useState<Estado>({ id: null, passo: 'ver', aviso: null });
  // Another order starts from nothing, and what arrives late from the one before changes nothing.
  if (estado.id !== id) setEstado({ id, passo: 'ver', aviso: null });
  const juntar = (parte: Partial<Estado>) => setEstado((antes) => (antes.id === id ? { ...antes, ...parte } : antes));
  const { lido, falha, aviso } = estado;
  const cabe = lido && verOQueCabe(lido);

  const guardar = (novo: Lido) => { ultimo.current = novo; juntar({ lido: novo }); return novo.pedido; };
  const ler = () => Promise.all([verPedido(id!), verCaixa()]).then(([pedido, caixa]) => guardar({ pedido, caixa }));
  const reler = () => ler().catch(() => undefined); // after something that is already known: without a connection, the order stays as it was
  const abrir = () => {
    semResposta.current = false;
    juntar({ lido: undefined, falha: undefined, passo: 'ver', aviso: null });
    ler().catch((causa) => juntar({ falha: lerFalha(causa).message }));
  };
  useEffect(() => { if (id !== null) abrir(); }, [id]);

  /**
   * Sends one change, once. When its answer is lost the order is read again and says if it entered (`entrou`), and if not even that comes, calling it again only reads.
   * When it is refused the order is read too, because someone may have been faster.
   */
  const mudar = async (enviar: () => Promise<Partial<PedidoInteiro>>, entrou: (agora: PedidoInteiro) => boolean) => {
    if (!semResposta.current) {
      try {
        const resposta = await enviar();
        return guardar({ ...lido!, pedido: { ...lido!.pedido, ...resposta } });
      } catch (causa) {
        const { status } = lerFalha(causa);
        if (status >= 400 && status < 500) {
          await reler();
          throw causa;
        }
        semResposta.current = true;
      }
    }
    const agora = await ler();
    semResposta.current = false;
    if (entrou(agora)) return agora;
    throw new ErroDaApi(`A resposta se perdeu. O pedido ${agora.numero} está ${dizerSituacao(agora)}. Confira antes de tentar de novo.`, 409);
  };
  return { pedido: lido?.pedido, caixa: lido?.caixa, falha, aviso, cabe, passo: cabe?.[estado.passo] ? estado.passo : 'ver', juntar, abrir, reler, mudar, aindaCabe: (passo: Passo) => verOQueCabe(ultimo.current!)[passo] };
}
