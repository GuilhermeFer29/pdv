import { useCallback, useRef } from 'react';
import { listarPedidosDoCliente } from '../../api/clientes';
import { useCadastro } from '../../cadastro';
import { Button } from '../../components/Button';
import { formatarDia, formatarDinheiro } from '../../formato';

/** What this client asked for lately, inside the window. If it does not come, the record can still be changed. */
export function UltimosPedidos({ clienteId }: { clienteId: number }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const { dados, pagina: { loading, failure } } = useCadastro(useCallback(() => listarPedidosDoCliente(clienteId), [clienteId]));
  return (
    <section className="grid gap-sm rounded-md bg-background p-md">
      <h3 ref={titulo} tabIndex={-1} className="outline-none t-item">Últimos pedidos</h3>
      {loading && <p role="status">Carregando os pedidos…</p>}
      {failure && <p role="alert">Os pedidos não apareceram. {failure.message}</p>}
      {failure && <div><Button onClick={() => { titulo.current?.focus(); failure.onRetry(); }}>Tentar de novo</Button></div>}
      {dados?.length === 0 && <p>Nenhum pedido ainda.</p>}
      <ul className="grid gap-md empty:hidden">
        {dados?.map(({ id, dia, itens, total_centavos }) => (
          <li key={id} className="grid grid-cols-[1fr_auto] gap-x-md">
            <span className="t-number">{formatarDia(dia)}</span>
            <span className="row-start-2 min-w-0 wrap-anywhere">{itens.map(({ nome, unidades }) => `${unidades} ${nome}`).join(', ')}</span>
            <span className="row-start-2 t-number">{formatarDinheiro(total_centavos)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
