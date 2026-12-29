import { useCallback } from 'react';
import { acharCliente, type Cliente } from '../../api/clientes';
import { useCadastro } from '../../cadastro';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { formatarHora } from '../../formato';
import { paraQuem, TIPOS, type Interrompida } from '../../venda';

type Props = { interrompida: Interrompida; pronta: boolean; enviando: boolean; onResume: (cliente: Cliente | null) => void; onDiscard: () => void };

/** The sale that a reload or a power cut left in the middle, in the place of the order until the person decides. The browser only knows the number of the client, so the rest is asked again. `pronta`: the products are here, and it can be put together again. */
export function VendaInterrompida({ interrompida: { enviado, envio, quando }, pronta, enviando, onResume, onDiscard }: Props) {
  const { cliente_id, tipo, nome, mesa, itens } = enviado;
  const { dados, pagina: { failure } } = useCadastro(useCallback(async () => ({ cliente: cliente_id === undefined ? null : await acharCliente(cliente_id) }), [cliente_id]));
  const unidades = itens.reduce((soma, item) => soma + item.unidades, 0);
  const quem = paraQuem({ tipo, nome: dados?.cliente?.nome ?? nome, mesa });
  return (
    <section aria-label="Venda interrompida" className="grid min-h-queue-bar flex-1 content-start gap-md overflow-y-auto p-lg">
      <div className="flex items-center justify-between gap-md"><h2 className="t-title">Venda interrompida</h2><Badge tone="neutral">{TIPOS[tipo]}</Badge></div>
      <p role="status">{quem}, {unidades} {unidades === 1 ? 'item' : 'itens'}, às {formatarHora(quando)}.{cliente_id !== undefined && !failure && (!dados ? ' Procurando o cliente…' : !dados.cliente && ' O cliente não foi achado: escolha-o de novo depois de retomar.')}</p>
      {envio === 'sem resposta' && <p>Este pedido foi enviado, e a resposta não chegou. Retomar confere se ele entrou, e nada entra duas vezes. Descartar não cancela o que já entrou.</p>}
      {failure && <Notice tone="failure" message={failure.message} action={{ label: 'Tentar de novo', onClick: failure.onRetry }} />}
      <Button variant="option" disabled={!pronta || !dados || enviando} onClick={() => onResume(dados!.cliente)}>Retomar</Button>
      <div><Button variant="danger" disabled={enviando} onClick={onDiscard}>Descartar</Button></div>
    </section>
  );
}
