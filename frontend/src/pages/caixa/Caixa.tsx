import { useEffect, useState } from 'react';
import { lerPendente, pagarPedido, verComoAtendente, verComoDono, type Fechamento, type Movimento, type Pedido } from '../../api/caixa';
import { focarTitulo } from '../../cadastro';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Dialog } from '../../components/Dialog';
import { MoneyDialog } from '../../components/MoneyDialog';
import { Page } from '../../components/Page';
import { Table } from '../../components/Table';
import { useEnvio } from '../../envio';
import { formatarDinheiro, formatarEspera, formatarMomento } from '../../formato';
import { contarPagamento } from '../../pagamento';
import { useRascunho } from '../../rascunho';
import { useAoVivo, useAssentar } from '../../repetir';
import { useSessao } from '../../sessao';
import { JanelaDePagamento } from '../pagamento/JanelaDePagamento';
import { AbrirCaixa } from './AbrirCaixa';
import { Conta, contarDiferenca, JanelaDeFechamento, Linhas } from './JanelaDeFechamento';
import { JanelaDeMovimento, MOVIMENTOS } from './JanelaDeMovimento';

const SEM_DADOS: Awaited<ReturnType<typeof verComoDono>> = { caixa: null, aReceber: [], fechamentos: [] };
const TIPOS = { balcao: 'Balcão', retirada: 'Retirada', entrega: 'Entrega' };
const RITMO = 5000; // milliseconds
const TIPOS_DE_MOVIMENTO = Object.keys(MOVIMENTOS) as Movimento['tipo'][];

/** The orders that nobody paid, the oldest first, as the API sends them: the number, for whom, how long ago and the value. */
function AReceber({ pedidos, onReceive }: { pedidos: readonly Pedido[]; onReceive: (pedido: Pedido) => void }) {
  const [agora, setAgora] = useState(Date.now);
  const semToque = useAssentar(String(pedidos.map(({ id }) => id)));
  useEffect(() => { const relogio = setInterval(() => setAgora(Date.now()), 30_000); return () => clearInterval(relogio); }, []);
  if (!pedidos.length) return <p className="text-text-muted">Nenhum pedido a receber. O que ficar para pagar depois aparece aqui.</p>;
  return (
    <ul aria-label="Pedidos a receber" className={semToque}>
      {pedidos.map((pedido) => (
        <li key={pedido.id} className="flex flex-wrap items-center gap-x-lg gap-y-xs border-b border-border py-sm">
          <span className="t-number">Pedido {pedido.numero}</span>
          <span className="min-w-0 flex-1 t-item wrap-anywhere">{[pedido.nome, pedido.mesa && `Mesa ${pedido.mesa}`].filter(Boolean).join(' · ') || TIPOS[pedido.tipo]}</span>
          <span className="t-number text-text-muted">{formatarEspera(pedido.criado_em, agora)}</span>
          <span className="min-w-queue-bar text-right t-number">{formatarDinheiro(pedido.total_centavos)}</span>
          <Button aria-label={`Receber pedido ${pedido.numero}`} onClick={() => onReceive(pedido)}>Receber</Button>
        </li>
      ))}
    </ul>
  );
}

/** `contando` is the register being counted: another device may close it and open the next one meanwhile, and the count is not of that one. */
type Janela = { qual?: 'abrir' | 'fechar' | Movimento['tipo']; contando?: number; pedido?: Pedido; conta?: Fechamento };
const procurarPendente = (): Janela => ({ qual: TIPOS_DE_MOVIMENTO.find(lerPendente) });

/** The register of the store: open, with what comes in and goes out of the drawer, or closed. One window at a time, and none when `janela` is empty. It opens by itself for money that was sent and has no answer yet. */
export function Caixa() {
  const dono = useSessao().sessao?.perfil === 'dono';
  const tela = useAoVivo(dono ? verComoDono : verComoAtendente, RITMO);
  const { caixa, aReceber, fechamentos } = tela.dados ?? SEM_DADOS;
  const [{ qual, contando, pedido, conta }, setJanela] = useState(procurarPendente);
  useRascunho('caixa', () => (qual ? { qual, contando } : null), setJanela);
  const abertura = useEnvio();
  const abrir = (nova: Janela) => { tela.avisar(null); setJanela(nova); };
  const fechar = () => { setJanela({}); void tela.atualizar(); }; // whoever closes it without knowing what came of it finds what the API has
  const terminar = (aviso: string) => { setJanela({}); tela.avisar(aviso); };
  useEffect(() => { if (document.activeElement === document.body) focarTitulo({ preventScroll: true }); }, [tela.dados]); // the order that had the focus may be gone
  return (
    <>
      <Page title="Caixa" {...tela.pagina} footer={<Button variant="primary" onClick={() => abrir({ qual: caixa ? 'fechar' : 'abrir', contando: caixa?.id })}>{caixa ? 'Fechar caixa' : 'Abrir caixa'}</Button>}>
        {caixa ? (
          <Card title="Caixa aberto">
            <Linhas linhas={[[`Aberto por ${caixa.aberto_por}`, formatarMomento(caixa.aberto_em)], ['Dinheiro na gaveta ao abrir', caixa.fundo_centavos]]} />
            <div className="mt-lg flex flex-wrap gap-sm">{TIPOS_DE_MOVIMENTO.map((tipo) => <Button key={tipo} onClick={() => abrir({ qual: tipo })}>{MOVIMENTOS[tipo].titulo}</Button>)}</div>
          </Card>
        ) : <p>O caixa está fechado. Conte o dinheiro que já está na gaveta e toque em Abrir caixa.</p>}
        <Card title="Pedidos a receber"><AReceber pedidos={aReceber} onReceive={(cada) => abrir({ pedido: cada })} /></Card>
        {dono && (
          <Card title="Últimos fechamentos">
            <Table label="Últimos fechamentos" empty="Nenhum caixa foi fechado ainda. O primeiro fechamento aparece aqui." rows={fechamentos} rowKey={({ id }) => id} onOpen={(cada) => abrir({ conta: cada })}
              columns={[
                { header: 'Fechado em', cell: ({ fechado_em }) => <span className="t-number">{formatarMomento(fechado_em)}</span> }, { header: 'Abriu', cell: ({ aberto_por }) => aberto_por },
                { header: 'Fechou', cell: ({ fechado_por }) => fechado_por }, { header: 'Diferença', cell: ({ diferenca_centavos }) => contarDiferenca(diferenca_centavos), numeric: true },
              ]} />
          </Card>
        )}
      </Page>
      <MoneyDialog title="Abrir caixa" open={qual === 'abrir'} sent={abertura} onClose={() => { abertura.limpar(); fechar(); }}>
        <AbrirCaixa rascunho="fundo" envio={abertura} onOpen={async (aviso) => { await tela.atualizar(); terminar(aviso); }} />
      </MoneyDialog>
      {TIPOS_DE_MOVIMENTO.map((tipo) => <JanelaDeMovimento key={tipo} tipo={tipo} open={qual === tipo} onDone={(aviso) => { terminar(aviso); setJanela(procurarPendente()); }} onClose={fechar} />)}
      <JanelaDeFechamento caixa={contando ?? 0} aReceber={aReceber.length} open={qual === 'fechar'} onClose={fechar} />
      <JanelaDePagamento title={`Receber pedido ${pedido?.numero}`} total={pedido?.total_centavos ?? 0} open={pedido !== undefined} caixaFechado={!caixa} onClose={fechar}
        receber={async (partes) => { const pago = await pagarPedido(pedido!.id, partes); await tela.atualizar(); terminar(contarPagamento(pago)); }} />
      <Dialog wide title={`Fechamento de ${conta && formatarMomento(conta.fechado_em)}`} open={conta !== undefined} onClose={() => conta && fechar()}>{conta && <Conta conta={conta} />}</Dialog>
    </>
  );
}
