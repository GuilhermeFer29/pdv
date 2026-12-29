import { useRef, useState, type MouseEvent } from 'react';
import { verCaixa, type Forma, type Parte } from '../../api/caixa';
import { ErroDaApi } from '../../api/cliente';
import { AmountDisplay } from '../../components/AmountDisplay';
import { AmountEntry } from '../../components/AmountEntry';
import { Button } from '../../components/Button';
import { MoneyDialog } from '../../components/MoneyDialog';
import { Notice } from '../../components/Notice';
import { useEnvio } from '../../envio';
import { formatarDinheiro } from '../../formato';
import { calcularEntregue, calcularFalta, FORMAS, MAIS_PARTES, pareceErrado, sugerirNotas } from '../../pagamento';
import { AbrirCaixa } from '../caixa/AbrirCaixa';

const TODAS = Object.keys(FORMAS) as Forma[];
type DaFase = { total: number; conferir: (partes: Parte[]) => void; recusar: (frase: string | null) => void; voltar: () => void };

/** Cash with change. A note that is touched is what the customer handed over, and gives the focus to the green button, so Enter finishes. */
function Troco({ total, conferir, recusar, voltar }: DaFase) {
  const [{ digitado, nota }, setValor] = useState({ digitado: 0, nota: 0 });
  const verde = useRef<HTMLButtonElement>(null);
  const recebido = digitado || nota;
  const falta = total - recebido;
  const mudar = (valor: { digitado: number; nota: number }) => { recusar(null); setValor(valor); };
  const concluir = () => (falta > 0 ? recusar(`Falta ${formatarDinheiro(falta)}. Digite quanto o cliente entregou.`) : conferir([{ forma: 'dinheiro', valor_centavos: total, recebido_centavos: recebido }]));
  return (
    <AmountEntry label="Recebido" cents={digitado} shown={recebido} onChange={(centavos) => mudar({ digitado: centavos, nota: 0 })} onEnter={concluir}>
      <AmountDisplay label={falta > 0 ? 'Falta' : 'Troco'} cents={Math.abs(falta)} />
      <div className="grid grid-cols-3 gap-sm">{sugerirNotas(total).map((valor) => <Button key={valor} onClick={() => { mudar({ digitado: 0, nota: valor }); verde.current?.focus(); }}>{formatarDinheiro(valor)}</Button>)}</div>
      <Button ref={verde} variant="receive" onClick={concluir}>Concluir</Button>
      <Button onClick={voltar}>Voltar</Button>
    </AmountEntry>
  );
}

/** Several parts. A part is worth what was typed or, with nothing typed, all that is missing. In cash, more than what is missing is what the customer handed over. An order of zero is paid with no part. */
function Divisao({ total, conferir, recusar, voltar }: DaFase) {
  const [partes, setPartes] = useState<Parte[]>([]);
  const [digitado, setDigitado] = useState(0);
  const falta = calcularFalta(total, partes);
  const valor = digitado || falta;
  const trocar = (novas: Parte[]) => { recusar(null); setPartes(novas); setDigitado(0); };
  const juntar = (forma: Forma) => {
    if (partes.length === MAIS_PARTES) return recusar(`Cabem até ${MAIS_PARTES} partes. Tire uma e divida de novo.`);
    if (valor > falta && forma !== 'dinheiro') return recusar(`Falta só ${formatarDinheiro(falta)}, e apenas o dinheiro tem troco. Digite um valor até esse.`);
    trocar([...partes, { forma, valor_centavos: Math.min(valor, falta), ...(valor > falta && { recebido_centavos: valor }) }]);
  };
  // The button goes away with its line, so the focus goes to the content of the window, where the digits still type.
  const tirar = (evento: MouseEvent<HTMLButtonElement>, qual: number) => {
    evento.currentTarget.closest<HTMLElement>('[tabindex]')?.focus();
    trocar(partes.filter((_, i) => i !== qual));
  };
  return (
    <AmountEntry label="Valor desta parte" cents={digitado} shown={valor} onChange={setDigitado} onEnter={() => (falta ? recusar('Escolha a forma desta parte.') : conferir(partes))}>
      <p role="status" className={`t-section ${falta ? 'text-danger' : ''}`}>{falta ? `Falta ${formatarDinheiro(falta)}` : 'Não falta nada.'}</p>
      <ul aria-label="Partes" className="grid gap-sm empty:hidden">
        {partes.map(({ forma, valor_centavos, recebido_centavos }, i) => (
          <li key={i} className="flex items-center gap-md">
            <span className="min-w-0 flex-1 t-item">{FORMAS[forma]}{recebido_centavos && <span className="block t-label text-text-muted">Recebido {formatarDinheiro(recebido_centavos)}, troco {formatarDinheiro(recebido_centavos - valor_centavos)}</span>}</span>
            <span className="t-number">{formatarDinheiro(valor_centavos)}</span>
            <Button aria-label={`Tirar ${FORMAS[forma]} de ${formatarDinheiro(valor_centavos)}`} onClick={(evento) => tirar(evento, i)}>Tirar</Button>
          </li>
        ))}
      </ul>
      {falta ? <div className="grid grid-cols-2 gap-sm">{TODAS.map((forma) => <Button key={forma} variant="option" onClick={() => juntar(forma)}>{FORMAS[forma]}</Button>)}</div> : <Button autoFocus variant="receive" onClick={() => conferir(partes)}>Concluir</Button>}
      {total > 0 && <Button onClick={voltar}>Voltar</Button>}
    </AmountEntry>
  );
}

type Props = { title: string; total: number; open: boolean; caixaFechado?: boolean; receber: (partes: Parte[]) => Promise<void>; onClose: (mexeu: boolean) => void };
type Estado = { fase: 'abrir' | 'formas' | 'troco' | 'dividir' | null; aConferir: Parte[] | null; abriu: string | null };
const INICIO: Estado = { fase: null, aConferir: null, abriu: null };

/**
 * How an order is paid, wherever it comes from. The window knows the `total` and hands over the parts: `receber` does the rest, which may be to register the order and then pay it, and closes the window (`open`) when it ends.
 * What it throws decides what comes next. With a status from 400 to 499 nothing was received: its sentence is shown and the person chooses again. With any other, nobody knows: the window only offers to call `receber` again with the same parts, so each step of it has to be one that the API recognizes when repeated.
 * Without an open register, which whoever uses it may already know (`caixaFechado`) or the API may say, the same window opens it and comes back. `onClose` says whether something was sent: then what is behind the window may be old.
 */
export function JanelaDePagamento({ title, total, open, caixaFechado = false, receber, onClose }: Props) {
  const envio = useEnvio();
  const [{ fase, aConferir, abriu }, setEstado] = useState(INICIO);
  const mudar = (parte: Partial<Estado>) => setEstado((antes) => ({ ...antes, ...parte }));
  const recomecar = () => { setEstado(INICIO); return envio.limpar(); };
  const primeira = total ? 'formas' : 'dividir';
  const atual = fase ?? (caixaFechado ? 'abrir' : primeira);

  const concluir = (partes: Parte[]) => envio.enviar(async () => {
    try {
      await receber(partes);
      recomecar();
    } catch (falha) {
      // The same number says that the register is closed and that the order was already paid. Who knows is the register.
      const fechado = falha instanceof ErroDaApi && falha.status === 409 && (await verCaixa().catch(() => undefined)) === null;
      mudar({ aConferir: null, ...(fechado && { fase: 'abrir', abriu: null }) });
      throw falha;
    }
  }, 'Não sabemos se o pagamento entrou.');
  const daFase: DaFase = {
    total, recusar: envio.recusar, voltar: () => { envio.recusar(null); mudar({ fase: primeira }); },
    conferir: (partes) => (pareceErrado(total, partes) ? mudar({ aConferir: partes }) : void concluir(partes)),
  };

  return (
    <MoneyDialog title={title} open={open} step={`${atual} ${aConferir !== null}`} sent={envio} onClose={() => onClose(recomecar())}>
      <AmountDisplay label="Total" cents={total} />
      <Notice tone="success" message={abriu} />
      {aConferir && (
        <>
          <p>O cliente entregou {formatarDinheiro(calcularEntregue(aConferir))} para pagar {formatarDinheiro(total)}? Confira antes de concluir.</p>
          <div className="flex flex-wrap justify-end gap-sm">
            <Button onClick={() => mudar({ aConferir: null })}>Corrigir o valor</Button>
            <Button variant="primary" onClick={() => concluir(aConferir)}>Concluir com {formatarDinheiro(calcularEntregue(aConferir))}</Button>
          </div>
        </>
      )}
      <div hidden={aConferir !== null} inert={aConferir !== null}>
        {atual === 'abrir' && <AbrirCaixa envio={envio} onOpen={(aviso) => mudar({ fase: primeira, abriu: `${aviso} Agora receba o pagamento.` })} />}
        {atual === 'formas' && (
          <div className="grid gap-sm sm:grid-cols-3">
            {TODAS.map((forma) => <Button key={forma} variant="option" onClick={() => concluir([{ forma, valor_centavos: total }])}>{forma === 'dinheiro' ? 'Dinheiro exato' : FORMAS[forma]}</Button>)}
            <Button variant="option" onClick={() => mudar({ fase: 'troco' })}>Dinheiro com troco</Button>
            <Button variant="option" onClick={() => mudar({ fase: 'dividir' })}>Dividir</Button>
          </div>
        )}
        {atual === 'troco' && <Troco {...daFase} />}
        {atual === 'dividir' && <Divisao {...daFase} />}
      </div>
    </MoneyDialog>
  );
}
