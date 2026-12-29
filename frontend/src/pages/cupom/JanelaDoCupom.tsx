import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { verPedido, type PedidoInteiro } from '../../api/fila';
import { lerFalha } from '../../cadastro';
import { Button } from '../../components/Button';
import { MoneyDialog } from '../../components/MoneyDialog';
import { Notice } from '../../components/Notice';
import { SegmentedControl } from '../../components/SegmentedControl';
import { escreverCliente, escreverCozinha } from '../../cupom';
import { useEnvio } from '../../envio';
import { useSessao } from '../../sessao';

const VIAS = [{ value: 'cliente', label: 'Cupom do cliente' }, { value: 'cozinha', label: 'Via da cozinha' }] as const;
type Via = (typeof VIAS)[number]['value'];

/** Reads the order once, when it opens. It lives as long as the window of this order, so an answer that arrives after that changes nothing. */
function Cupom({ id }: { id: number }) {
  const loja = useSessao().sessao?.loja ?? '';
  const [via, setVia] = useState<Via>('cliente');
  const [{ pedido, falha }, setLido] = useState<{ pedido?: PedidoInteiro; falha?: string }>({});
  const ler = () => {
    setLido({});
    verPedido(id).then((lido) => setLido({ pedido: lido }), (causa) => setLido({ falha: lerFalha(causa).message }));
  };
  useEffect(ler, []);
  if (!pedido) return falha ? <Notice tone="failure" message={falha} action={{ label: 'Ler o pedido de novo', onClick: ler }} /> : <p>Carregando…</p>;

  const imprimir = () => {
    try {
      window.print();
    } catch {
      setLido({ pedido, falha: 'Este aparelho não abriu a impressão. O pedido continua registrado.' });
    }
  };
  const linhas = (via === 'cozinha' ? escreverCozinha(pedido) : escreverCliente(pedido, loja)).map(({ texto, grande }, i) => <div key={i} className={`whitespace-pre ${grande ? 'text-[2em]' : ''}`}>{texto}</div>);
  return (
    <>
      <Notice tone="failure" message={falha ?? null} />
      {/* Always in sight, and at the top: the button that opened this window is lower or beside it, so a finger that goes on touching the same point prints nothing. */}
      <div className="sticky -top-xl -mx-xl flex flex-wrap justify-between gap-sm border-b border-border bg-surface px-xl py-md">
        <SegmentedControl label="Via" options={VIAS} value={via} onChange={setVia} />
        <span className="ml-auto"><Button variant="primary" onClick={imprimir}>Imprimir</Button></span>
      </div>
      {/* On a phone the paper is wider than the window, and moves sideways. */}
      <div role="region" aria-label={VIAS.find(({ value }) => value === via)!.label} tabIndex={0} className="overflow-x-auto contain-inline-size">
        <div className="mx-auto w-fit border border-border px-xl py-lg t-number"><div className="w-[48ch]">{linhas}</div></div>
      </div>
      {createPortal(<div className="cupom t-number">{linhas}</div>, document.body)}
    </>
  );
}

/** The receipt of an order, for the customer or for the kitchen, as it comes out on the paper. Nothing is printed until someone touches the button, and then it is the browser that prints: the same lines, alone, by the class `cupom` of app.css. It only reads, so whatever happens here the order stays as it is. */
export function JanelaDoCupom({ id, onClose }: { id: number | null; onClose: () => void }) {
  const envio = useEnvio(); // nothing is sent from here: the window asks for it
  return <MoneyDialog title="Cupom" open={id !== null} sent={envio} onClose={onClose}>{id !== null && <Cupom key={id} id={id} />}</MoneyDialog>;
}
