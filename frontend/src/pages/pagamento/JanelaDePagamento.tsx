import { useState } from 'react';
import { verCaixa, type Forma, type Parte } from '../../api/caixa';
import { ErroDaApi } from '../../api/cliente';
import { AmountDisplay } from '../../components/AmountDisplay';
import { AmountEntry, type Question } from '../../components/AmountEntry';
import { Button } from '../../components/Button';
import { Filled } from '../../components/LeaveGuard';
import { MoneyDialog } from '../../components/MoneyDialog';
import { Notice } from '../../components/Notice';
import { useEnvio } from '../../envio';
import { formatarDinheiro } from '../../formato';
import { calcularEntregue, calcularFalta, FORMAS, MAIS_PARTES, pareceErrado, sugerirNotas } from '../../pagamento';
import { AbrirCaixa } from '../caixa/AbrirCaixa';

const TODAS = Object.keys(FORMAS) as Forma[];
type DaFase = { total: number; question: Question | null; conferir: (partes: Parte[]) => void; recusar: (frase: string | null) => void; voltar: () => void };

/** Cash with change. A note that is touched is what the customer handed over, and the next key starts another value. */
function Troco({ total, question, conferir, recusar, voltar }: DaFase) {
  const [{ digitado, nota }, setValor] = useState({ digitado: 0, nota: 0 });
  const recebido = digitado || nota;
  const falta = total - recebido;
  const mudar = (valor: { digitado: number; nota: number }) => { recusar(null); setValor(valor); };
  const concluir = () => (falta > 0 ? recusar(`Falta ${formatarDinheiro(falta)}. Digite quanto o cliente entregou.`) : conferir([{ forma: 'dinheiro', valor_centavos: total, recebido_centavos: recebido }]));
  return (
    <AmountEntry label="Recebido" cents={digitado} shown={recebido} onChange={(centavos) => mudar({ digitado: centavos, nota: 0 })} onEnter={concluir} question={question} action={<Button variant="receive" onClick={concluir}>Concluir</Button>}>
      <Filled when={recebido > 0} />
      <div role="status"><AmountDisplay label={falta > 0 ? 'Falta' : 'Troco'} cents={Math.abs(falta)} /></div>
      <div className="grid grid-cols-3 gap-sm">{sugerirNotas(total).map((valor) => <Button key={valor} onClick={() => mudar({ digitado: 0, nota: valor })}>{formatarDinheiro(valor)}</Button>)}</div>
      <Button onClick={voltar}>Voltar</Button>
    </AmountEntry>
  );
}

/** Several parts. A part is worth what was typed or, with nothing typed, all that is missing. In cash, more than what is missing is what the customer handed over. With nothing missing, Enter finishes, but after a code read by accident it only erases it. An order of zero is paid with no part. */
function Divisao({ total, question, conferir, recusar, voltar }: DaFase) {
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
  return (
    <AmountEntry label="Valor desta parte" cents={digitado} shown={valor} onChange={setDigitado} onEnter={() => (falta ? recusar('Escolha a forma desta parte.') : digitado ? setDigitado(0) : conferir(partes))}
      question={question} action={!falta && <Button variant="receive" onClick={() => conferir(partes)}>Concluir</Button>}>
      <Filled when={partes.length > 0 || digitado > 0} />
      <p role="status" className={`t-section ${falta ? 'text-danger' : ''}`}>{falta ? `Falta ${formatarDinheiro(falta)}` : 'Não falta nada.'}</p>
      <ul aria-label="Partes" className="grid gap-sm empty:hidden">
        {partes.map(({ forma, valor_centavos, recebido_centavos }, i) => (
          <li key={i} className="flex items-center gap-md">
            <span className="min-w-0 flex-1 t-item">{FORMAS[forma]}{recebido_centavos && <span className="block t-label text-text-muted">Recebido {formatarDinheiro(recebido_centavos)}, troco {formatarDinheiro(recebido_centavos - valor_centavos)}</span>}</span>
            <span className="t-number">{formatarDinheiro(valor_centavos)}</span>
            <Button aria-label={`Tirar ${FORMAS[forma]} de ${formatarDinheiro(valor_centavos)}`} onClick={() => trocar(partes.filter((_, outra) => outra !== i))}>Tirar</Button>
          </li>
        ))}
      </ul>
      {falta > 0 && <div className="grid grid-cols-2 gap-sm">{TODAS.map((forma) => <Button key={forma} variant="option" onClick={() => juntar(forma)}>{FORMAS[forma]}</Button>)}</div>}
      {total > 0 && <Button onClick={voltar}>Voltar</Button>}
    </AmountEntry>
  );
}

type Props = { title: string; total: number; open: boolean; caixaFechado?: boolean; receber: (partes: Parte[]) => Promise<void>; onClose: () => void };
type Estado = { fase: 'abrir' | 'formas' | 'troco' | 'dividir' | null; aConferir: Parte[] | null; abriu: string | null };
const INICIO: Estado = { fase: null, aConferir: null, abriu: null };

/**
 * How an order is paid, wherever it comes from. The window knows the `total` and hands over the parts: `receber` does the rest, which may be to register the order and then pay it, and closes the window (`open`) when it ends.
 * What it throws decides what comes next. With a status from 400 to 499 nothing was received: its sentence is shown and the person chooses again. With any other, nobody knows: the window only offers to call `receber` again with the same parts, so each step of it has to be one that the API recognizes when repeated.
 * Without an open register, which whoever uses it may already know (`caixaFechado`) or the API may say, the same window opens it and comes back. It stays there until the person answers, even if another device opens the register meanwhile: the finger that is on its way to the keypad would choose a form of payment. After `onClose` what is behind the window may be old, so it is fetched again.
 */
export function JanelaDePagamento({ title, total, open, caixaFechado = false, receber, onClose }: Props) {
  const envio = useEnvio();
  const [{ fase, aConferir, abriu }, setEstado] = useState(INICIO);
  const mudar = (parte: Partial<Estado>) => setEstado((antes) => ({ ...antes, ...parte }));
  const recomecar = () => { setEstado(INICIO); envio.limpar(); };
  const primeira = total ? 'formas' : 'dividir';
  if (open && caixaFechado && fase === null) mudar({ fase: 'abrir' });
  const atual = fase ?? primeira;
  const concluir = (partes: Parte[]) => envio.enviar(() => receber(partes).then(recomecar, async (falha) => {
    // The same number says that the register is closed and that the order was already paid. Who knows is the register.
    const fechado = falha instanceof ErroDaApi && falha.status === 409 && (await verCaixa().catch(() => undefined)) === null;
    if (fechado) setEstado({ ...INICIO, fase: 'abrir' });
    throw falha;
  }), 'Não sabemos se o pagamento entrou.');
  const conferir = (partes: Parte[]) => (pareceErrado(total, partes) ? mudar({ aConferir: partes }) : void concluir(partes));
  const question = aConferir && {
    text: <p>O cliente entregou {formatarDinheiro(calcularEntregue(aConferir))} para pagar {formatarDinheiro(total)}? Confira antes de concluir.</p>,
    back: 'Corrigir o valor', onBack: () => mudar({ aConferir: null }), go: `Concluir com ${formatarDinheiro(calcularEntregue(aConferir))}`, onGo: () => void concluir(aConferir),
  };
  const daFase = { total, question, conferir, recusar: envio.recusar, voltar: () => { envio.recusar(null); mudar({ fase: primeira }); } };
  return (
    <MoneyDialog title={title} open={open} step={`${atual} ${aConferir !== null}`} sent={envio} onClose={() => { recomecar(); onClose(); }}>
      <AmountDisplay label="Total" cents={total} />
      <Notice tone="success" message={abriu} />
      {atual === 'abrir' && <AbrirCaixa envio={envio} onOpen={(aviso) => mudar({ fase: primeira, abriu: `${aviso} Agora receba o pagamento.` })} />}
      {atual === 'formas' && (
        <div className="grid gap-sm sm:grid-cols-2 sm:gap-lg">
          <div className="grid grid-cols-2 gap-sm">{TODAS.map((forma) => <Button key={forma} variant="option" onClick={() => concluir([{ forma, valor_centavos: total }])}>{forma === 'dinheiro' ? 'Dinheiro exato' : FORMAS[forma]}</Button>)}</div>
          <div className="grid gap-sm">{([['troco', 'Dinheiro com troco'], ['dividir', 'Dividir']] as const).map(([passo, nome]) => <Button key={passo} variant="option" onClick={() => mudar({ fase: passo })}>{nome}</Button>)}</div>
        </div>
      )}
      {atual === 'troco' && <Troco {...daFase} />}
      {atual === 'dividir' && <Divisao {...daFase} />}
    </MoneyDialog>
  );
}
