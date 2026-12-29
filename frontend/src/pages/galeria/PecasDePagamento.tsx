import { useState } from 'react';
import { pagarPedido, type Parte, type Pedido } from '../../api/caixa';
import { api, ErroDaApi } from '../../api/cliente';
import { AmountDisplay } from '../../components/AmountDisplay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Dialog } from '../../components/Dialog';
import { Keypad } from '../../components/Keypad';
import { TextField } from '../../components/TextField';
import { contarPagamento } from '../../pagamento';
import { JanelaDePagamento } from '../pagamento/JanelaDePagamento';

/** The payment of an order that does not exist yet, as in the sale: one action registers it and pays it, and what fails in each part says so. */
function Venda() {
  const [identificador] = useState(() => crypto.randomUUID());
  const [aberta, setAberta] = useState(false);
  const [recebidas, setRecebidas] = useState('nenhuma');
  const explicar = (frase: string) => ({ message, status }: ErroDaApi) => { throw new ErroDaApi(`${frase} ${message}`, status); };
  const receber = async (partes: Parte[]) => {
    const pedido = await api<Pedido>('/pedidos', { corpo: { identificador, total_centavos: 5100 } }).catch(explicar('O pedido não foi confirmado.'));
    setRecebidas(contarPagamento(await pagarPedido(pedido.id, partes).catch(explicar(`O pedido ${pedido.numero} já está registrado.`))));
    setAberta(false);
  };
  return (
    <Card title="Pagamento">
      <Button onClick={() => setAberta(true)}>Receber a venda</Button>
      <p className="t-label text-text-muted">Vendas recebidas: {recebidas}</p>
      <JanelaDePagamento title="Receber a venda" total={5100} open={aberta} receber={receber} onClose={() => setAberta(false)} />
    </Card>
  );
}

/** AmountDisplay, Keypad and Dialog. What the keypad hands over and each time the window closes are written down, so a test sees them. */
export function PecasDePagamento() {
  const [centavos, setCentavos] = useState(0);
  const [aberta, setAberta] = useState(false);
  const [ocupada, setOcupada] = useState(false);
  const [fechamentos, setFechamentos] = useState(0);
  const fechar = () => setAberta(false);
  return (
    <>
      <Card title="Valor e teclado numérico">
        <div className="grid w-order-panel gap-md">
          <AmountDisplay label="Total" cents={5100} />
          <AmountDisplay label="Recebido" cents={centavos} />
          <Keypad cents={centavos} onChange={setCentavos} />
          <p className="t-label text-text-muted">Centavos entregues pelo teclado: {centavos}</p>
        </div>
      </Card>
      <Card title="Janela">
        <div className="grid justify-items-start gap-md">
          <Button onClick={() => setAberta(true)}>Abrir janela</Button>
          <Button onClick={() => { setOcupada(true); setAberta(true); }}>Abrir ocupada: recusa fechar uma vez</Button>
          <p className="t-label text-text-muted">Vezes em que a janela fechou: {fechamentos}</p>
        </div>
        <Dialog
          title="Cancelar pedido 48"
          open={aberta}
          onClose={() => { setFechamentos((antes) => antes + 1); if (ocupada) setOcupada(false); else fechar(); }}
          actions={<><Button onClick={fechar}>Manter pedido</Button><Button variant="danger" onClick={fechar}>Cancelar pedido 48</Button></>}
        >
          <p>O pedido 48, de R$ 51,00, será cancelado.</p>
          <TextField label="Motivo do cancelamento" />
        </Dialog>
      </Card>
      <Venda />
    </>
  );
}
