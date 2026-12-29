import type { ReactNode } from 'react';
import type { PedidoDaFila, PedidoInteiro } from '../../api/fila';
import { Badge } from '../../components/Badge';
import { OrderLine } from '../../components/OrderLine';
import { STATUSES } from '../../components/QueueCard';
import { formatarDinheiro, formatarMomento, formatarTelefone } from '../../formato';
import { FORMAS } from '../../pagamento';
import { dizerComo, dizerPara, TIPOS } from '../../pedido';

/** Where the order is and, while nobody paid it, that it has to be received. */
export function Selos({ preparo, pagamento, atrasado = false }: Pick<PedidoDaFila, 'preparo' | 'pagamento'> & { atrasado?: boolean }) {
  const [tone, palavra] = { na_fila: STATUSES[atrasado ? 'late' : 'preparing'], pronto: STATUSES.ready, entregue: ['neutral', 'Entregue'] as const, cancelado: ['out', 'Cancelado'] as const }[preparo];
  return <span className="inline-flex gap-sm"><Badge tone={tone}>{palavra}</Badge>{pagamento === 'a_receber' && preparo !== 'cancelado' && <Badge tone="out">A receber</Badge>}</span>;
}

const Parte = ({ titulo, children }: { titulo: string; children: ReactNode }) => <section className="grid gap-xs"><h3 className="t-item">{titulo}</h3>{children}</section>;
const Valor = ({ nome, centavos, children }: { nome: string; centavos: number; children?: ReactNode }) => (
  <p className="flex items-baseline justify-between gap-md"><span>{nome}{children && <span className="block t-label text-text-muted">{children}</span>}</span><span className="t-number">{formatarDinheiro(centavos)}</span></p>
);

/** The whole order, only to read, with what goes below its payment (`children`). The total stays in the foot of the window. */
export function Detalhes({ pedido, children }: { pedido: PedidoInteiro; children: ReactNode }) {
  const { tipo, telefone, endereco, itens, taxa_de_entrega_centavos, pagamento, pagamentos, cancelamento, criado_em, registrado_por } = pedido;
  return (
    <div className="grid gap-lg wrap-anywhere">
      <p className="flex flex-wrap items-center gap-md"><Selos {...pedido} /> <span>{TIPOS[tipo]} · {dizerPara(pedido)}</span></p>
      <div className="grid items-start gap-xl sm:grid-cols-2">
        <Parte titulo="Itens">
          <ul aria-label="Itens">{itens.map((item, i) => <li key={i}><OrderLine quantityThousandths={item.unidades * 1000} name={item.nome} note={dizerComo(item)} totalCents={item.total_centavos} /></li>)}</ul>
          {taxa_de_entrega_centavos > 0 && <Valor nome="Taxa de entrega" centavos={taxa_de_entrega_centavos} />}
        </Parte>
        <div className="grid gap-lg">
          {cancelamento && (
            <Parte titulo="Cancelamento">
              <p>{cancelamento.motivo}</p>
              <p>{cancelamento.lanche_feito ? 'O lanche já tinha sido feito.' : 'O lanche não foi feito.'}</p>
              <p className="text-text-muted">Por {cancelamento.cancelado_por}{cancelamento.autorizado_por && `, com a senha de ${cancelamento.autorizado_por}`}, em {formatarMomento(cancelamento.cancelado_em)}</p>
            </Parte>
          )}
          {tipo === 'entrega' && endereco && (
            <Parte titulo="Entregar em">
              <p>{endereco.logradouro}, {endereco.numero}, {endereco.bairro}</p>
              {[endereco.complemento, endereco.referencia].filter(Boolean).map((linha) => <p key={linha}>{linha}</p>)}
              {telefone && <p className="t-number">{formatarTelefone(telefone)}</p>}
            </Parte>
          )}
          <Parte titulo={cancelamento && pagamentos.length ? 'Pagamento devolvido' : 'Pagamento'}>
            {pagamento === 'a_receber' && <p>{cancelamento ? 'Não foi pago.' : 'Ainda não foi pago.'}</p>}
            {pagamento === 'pago' && !pagamentos.length && <p>Pago, sem nada a receber.</p>}
            {pagamentos.map(({ forma, valor_centavos, recebido_centavos, troco_centavos }, i) => (
              <Valor key={i} nome={FORMAS[forma]} centavos={valor_centavos}>{recebido_centavos !== null && `Recebido ${formatarDinheiro(recebido_centavos)}, troco ${formatarDinheiro(troco_centavos ?? 0)}`}</Valor>
            ))}
            {children}
          </Parte>
          <p className="t-label text-text-muted">Registrado por {registrado_por} em {formatarMomento(criado_em)}</p>
        </div>
      </div>
    </div>
  );
}
