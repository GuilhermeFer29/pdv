import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { listarDoDia, listarFila, type PedidoDaFila, type PedidoInteiro } from '../../api/fila';
import { focarTitulo } from '../../cadastro';
import { Card } from '../../components/Card';
import { Page } from '../../components/Page';
import { SegmentedControl } from '../../components/SegmentedControl';
import { Table } from '../../components/Table';
import { TextField } from '../../components/TextField';
import { formatarDia, formatarDinheiro, formatarEspera, formatarMomento } from '../../formato';
import { dizerPara, TIPOS } from '../../pedido';
import { useRepetir } from '../../repetir';
import { hojeEmBrasilia } from '../relatorios/Periodo';
import { Selos } from './Detalhes';
import { JanelaDoPedido } from './JanelaDoPedido';

const [RITMO, RITMO_DO_DIA] = [3000, 30_000]; // milliseconds: a whole day is a long answer, and changes little
type Linha = PedidoDaFila | PedidoInteiro;

const PEDIDO = { header: 'Pedido', cell: (pedido: Linha) => <><span className="block t-number">Pedido {pedido.numero}</span>{dizerPara(pedido)}</> };
const TIPO = { header: 'Tipo', cell: ({ tipo }: Linha) => TIPOS[tipo] };
const TEMPO = { cell: (pedido: Linha) => ('minutos' in pedido ? `${pedido.minutos} min` : formatarMomento(pedido.criado_em).slice(-5)), numeric: true };
const TOTAL = { header: 'Total', cell: ({ total_centavos }: Linha) => formatarDinheiro(total_centavos), numeric: true };
const SITUACAO = {
  header: 'Situação',
  cell: (pedido: Linha) => <span className="grid justify-items-start gap-xs py-sm"><Selos {...pedido} />{'cancelamento' in pedido && pedido.cancelamento && <span className="t-label wrap-anywhere">{pedido.cancelamento.motivo}, por {pedido.cancelamento.cancelado_por}</span>}</span>,
};

/** The open orders, which follow the store by themselves, and every order of a day. The one in the address (`?pedido=`, the number of its record) is open in the window, which the list behind it never touches. */
export function Fila() {
  const [endereco, irPara] = useSearchParams();
  const [aba, setAba] = useState<'abertos' | 'dia'>('abertos');
  const [dia, setDia] = useState<string | null>(null); // `null` is today, also after midnight
  const [aviso, avisar] = useState<string | null>(null);
  const linha = useRef<HTMLElement>(null); // the row that opened the window
  const [abertos, hoje] = [aba === 'abertos', hojeEmBrasilia()];
  const { dados, semRespostaDesde, atualizar } = useRepetir(useCallback((): Promise<Linha[]> => (abertos ? listarFila() : listarDoDia(dia)), [abertos, dia]), abertos ? RITMO : RITMO_DO_DIA);

  const pedido = endereco.get('pedido');
  const aberto = pedido && /^\d+$/.test(pedido) ? Number(pedido) : null;
  const abrir = (id: number | null, depois: string | null = null) => {
    if (id !== null) linha.current = document.activeElement as HTMLElement;
    avisar(depois);
    irPara(id === null ? {} : { pedido: String(id) }, { replace: true });
  };
  // After the window, which may have given its place to the one of the payment, the focus goes back to the row or, if that is gone, to the title. The title also takes it when the row that has it goes away, and never moves the list.
  useEffect(() => { if (aberto === null) (linha.current?.isConnected ? linha.current.focus() : focarTitulo({ preventScroll: true })); }, [aberto]);
  useEffect(() => { if (document.activeElement === document.body) focarTitulo({ preventScroll: true }); }, [dados]);

  const falhou = semRespostaDesde !== null;
  const espera = falhou && formatarEspera(new Date(semRespostaDesde).toISOString(), Date.now());
  const parada = dados && espera ? `A lista está parada há ${espera === '0 min' ? 'menos de 1 min' : espera}: o sistema não responde. Ela volta a andar sozinha.` : null;
  return (
    <>
      <Page title="Fila" loading={!dados && !falhou} failure={!dados && falhou ? { message: 'Os pedidos não chegaram. Confira a internet e tente de novo.', onRetry: atualizar } : undefined}
        notice={parada ? { tone: 'warning', message: parada } : { tone: 'success', message: aviso, onClose: () => { avisar(null); focarTitulo(); } }}
        search={(
          <div className="flex flex-wrap items-end gap-lg">
            <SegmentedControl label="Pedidos" options={[{ value: 'abertos', label: 'Abertos' }, { value: 'dia', label: dia ? formatarDia(dia) : 'Hoje' }]} value={aba} onChange={setAba} />
            {/* Not controlled: while a date is being typed it is not whole, and the list stays in the last one. */}
            {!abertos && <TextField label="Dia" type="date" max={hoje} defaultValue={dia ?? hoje} onChange={({ target: { value } }) => { if (value > '2000') setDia(value === hoje ? null : value); }} />}
          </div>
        )}>
        <Card>
          <Table label={abertos ? 'Pedidos abertos' : 'Pedidos do dia'} rows={dados ?? []} rowKey={({ id }) => id} onOpen={({ id }) => abrir(id)}
            empty={abertos ? 'Nenhum pedido na fila. O próximo aparece aqui.' : 'Nenhum pedido neste dia.'}
            columns={[PEDIDO, TIPO, { ...TEMPO, header: abertos ? 'Espera' : 'Hora' }, SITUACAO, ...(abertos ? [] : [TOTAL])]} />
        </Card>
      </Page>
      {aberto !== null && <JanelaDoPedido key={aberto} id={aberto} onChange={atualizar} onClose={(depois) => abrir(null, depois)} />}
    </>
  );
}
