import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { pagarPedido, type Parte, type Pedido } from './api/caixa';
import { ErroDaApi, lerSessao } from './api/cliente';
import type { Cliente } from './api/clientes';
import { registrarPedido } from './api/pedidos';
import { listarProdutos, type Produto } from './api/produtos';
import { lerFalha } from './cadastro';
import { formatarDinheiro } from './formato';
import { contarVenda } from './pagamento';
import { useSessao } from './sessao';
import { alterar, calcularTotal, interromper, lerRegistrado, montarPedido, paraQuem, retomar, trocarPrecos, type Interrompida, type Venda } from './venda';

const foiCancelado = ({ preparo }: Pedido & { preparo?: string }) => preparo === 'cancelado'; // in another device, after it was registered here
const RECUSAS = [404, 409, 422]; // the API looked at what was sent and did not keep it. After any other answer nobody knows
const nova = (): Venda => ({ identificador: crypto.randomUUID(), tipo: 'balcao', nome: '', mesa: '', cliente: null, endereco: null, taxa: '', quando: Date.now(), linhas: [], envio: null });
const JA_ENTROU = 'Esse identificador já é de outro pedido'; // the number is in the API, with other data
const TINHA_ENTRADO: Aviso = { tone: 'warning', message: 'Este pedido já tinha entrado antes da interrupção, com os dados daquela hora, e não entrou outro. Nada foi cobrado agora: confira na fila e receba no Caixa.' };
const naoEntrou = (tipo: Venda['tipo']) => `O pedido enviado antes da interrupção não entrou${tipo === 'entrega' ? '. O endereço não fica guardado neste navegador: escolha-o de novo e envie.' : ', e nada foi para a cozinha. Confira e envie de novo.'}`;
/** Whether an order entered, asked by its number. It goes with a total that no order has, so the API refuses it either way and registers nothing. It looks for the number first: only when it is already there the refusal (409) comes without the right total. A delivery has dashes in the place of the address, which the browser does not keep. */
const jaEntrou = (enviado: Interrompida['enviado']) => registrarPedido({ ...enviado, ...(enviado.tipo === 'entrega' && { endereco: { logradouro: '-', numero: '-', bairro: '-', complemento: '', referencia: '' } }), total_centavos: Number.MAX_SAFE_INTEGER }).then(() => true, (causa) => {
  const { status, dados } = lerFalha(causa);
  if (!RECUSAS.includes(status)) throw causa;
  return status === 409 && (dados as { total_centavos?: number } | undefined)?.total_centavos === undefined;
});
const CHAVE = 'pdv-venda';
const diaDe = (quando: number) => new Date(quando).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }); // "2026-12-29", which compares as a text
const lerGuardada = (): Partial<Interrompida & { de: string }> => { try { return (JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as object | null) ?? {}; } catch { return {}; } };
const apagar = () => { try { localStorage.removeItem(CHAVE); } catch { /* with the storage turned off there is nothing in it */ } };
/** What this person left in the middle today. What is of another day goes away, whoever it is from, and what cannot be read counts as nothing. */
function lerInterrompida(quem: string): Interrompida | null {
  const { de, ...interrompida } = lerGuardada();
  if (interrompida.quando && diaDe(interrompida.quando) < diaDe(Date.now())) apagar();
  else if (de === quem && interrompida.quando && Array.isArray(interrompida.enviado?.itens) && interrompida.enviado.itens.length) return interrompida as Interrompida;
  return null;
}
/** One sale for each browser: the last one that changed. It goes away as soon as it is registered or has nothing in it, and a tab only takes away the one that it wrote (`minha`, its number): another tab may be in the middle of a sale. The answer is whether nothing would be lost now. Without room for it, what was there before goes away too, because it no longer says how the sale is. */
function guardar(quem: string, venda: Venda, minha: { current: string | null }): boolean {
  const aPerder = venda.linhas.length > 0 && !lerRegistrado(venda);
  try {
    if (aPerder) {
      localStorage.setItem(CHAVE, JSON.stringify({ de: quem, ...interromper(venda) }));
      minha.current = venda.identificador;
      return true;
    }
  } catch { /* the storage of the browser is full or turned off */ }
  if (minha.current && lerGuardada().enviado?.identificador === minha.current) apagar();
  return !aPerder;
}
/** `pedido` is the number of the record of the order that was made, whose receipt can be seen. */
type Aviso = { tone: 'success' | 'warning' | 'failure'; message: string; pedido?: number };
/** `enviando` is the number of the order that is on its way. The notices are kept by person: nobody reads the ones of someone else. `interrompida` is what `lido`, who is in, left in the browser before the page opened, until that person decides; `aConferir` is the number of a sale that came back from there and had entered. `semLugar`: the browser could not keep the sale. */
type Estado = { venda: Venda; enviando: string | null; avisos: Record<string, Aviso | null>; lido: string; interrompida: Interrompida | null; aConferir: string | null; semLugar: boolean };
type Valor = {
  venda: Venda; enviando: boolean; aviso: Aviso | null; avisar: (aviso: Aviso | null) => void; mudar: (como: (antes: Venda) => Parameters<typeof alterar>[1]) => void;
  receber: (partes: Parte[]) => Promise<void>; receberDepois: () => Promise<void>;
  semLugar: boolean; interrompida: Interrompida | null; retomar: (cliente: Cliente | null, produtos: readonly Produto[], acabou: (produto: Produto) => boolean) => Promise<void>; descartar: () => void;
};
const Contexto = createContext<Valor | null>(null);

/**
 * The order being put together, sending it, and what came of that. All of it lives above the screens: whoever leaves the sale in the middle and comes back finds it as if they had never left, also after a session that ended. Leaving by the button throws the order away. After reloading the page or a power cut it is `interrompida`, kept in the browser, and nothing else starts until the person resumes it (`retomar`) or throws it away (`descartar`).
 * An answer may come when the order on the screen is already another. It changes only the order that it is about (`identificador`). Whatever it is, only who sent the order is told, also when that person had already left the system: then the notice waits for them and says which order it is about.
 * `receber` registers and then pays, and `receberDepois` only registers. Both send the same order again when they are called again, and the API recognizes it and answers how it is now. What they throw is for the window of the payment; the screen reads the rest here.
 */
export function ProvedorDeVenda({ children }: { children: ReactNode }) {
  const { sessao, saiu } = useSessao();
  const [{ venda, enviando, avisos, lido, interrompida, aConferir, semLugar }, setEstado] = useState<Estado>(() => ({ venda: nova(), enviando: null, avisos: {}, lido: '', interrompida: null, aConferir: null, semLugar: false }));
  const quem = sessao ? `${sessao.loja}, ${sessao.nome}` : '';
  const avisar = (aviso: Aviso | null) => setEstado((antes) => ({ ...antes, avisos: { ...antes.avisos, [quem]: aviso } }));
  if (quem && quem !== lido) setEstado((antes) => ({ ...antes, lido: quem, interrompida: antes.venda.linhas.length ? null : lerInterrompida(quem) }));
  const minha = useRef<string | null>(null);
  useEffect(() => {
    if (!quem || quem !== lido) return;
    if (interrompida) { minha.current = interrompida.enviado.identificador; return; } // what this person decides about is of this tab
    const semLugar = !guardar(quem, venda, minha);
    setEstado((antes) => (antes.semLugar === semLugar ? antes : { ...antes, semLugar }));
  }, [quem, lido, interrompida, venda]);
  useEffect(() => { if (saiu) { apagar(); setEstado((antes) => ({ ...antes, venda: nova(), lido: '', interrompida: null })); } }, [saiu]);
  useEffect(() => () => setEstado((antes) => ({ ...antes, avisos: { ...antes.avisos, [quem]: null } })), [quem]); // what was said before is old for who comes back

  /** Changes the order that was sent, if it is still the one of now, and tells who sent it. `longe` is what is told when that person left before the answer: the order is no longer on the screen to say it by itself. */
  const trocar = (como: (antes: Venda) => Venda, aviso?: Aviso, longe = aviso) => setEstado((antes) => {
    const atual = antes.venda.identificador === venda.identificador;
    const dito = atual ? aviso : longe && { ...longe, message: `Sobre o pedido que você enviou antes de sair (${paraQuem({ ...venda, nome: venda.cliente?.nome ?? venda.nome })}, ${formatarDinheiro(calcularTotal(venda) ?? 0)}): ${longe.message}` };
    return { ...antes, venda: atual ? como(antes.venda) : antes.venda, avisos: dito ? { ...antes.avisos, [quem]: dito } : antes.avisos };
  });
  const recusar = (falha: ErroDaApi, como = (antes: Venda) => antes) => {
    trocar((antes) => (lerRegistrado(antes) ? antes : como(antes)), { tone: 'failure', message: falha.message });
    return falha;
  };
  const duvidar = (falha: ErroDaApi, message: string) => {
    trocar((antes) => antes, undefined, { tone: 'warning', message });
    return falha;
  };
  const semPagamento = (numero: number) => `O pedido ${numero} já foi para a cozinha, e o pagamento não foi confirmado. Confira no Caixa.`;
  const registrar = async () => {
    const numero = lerRegistrado(venda)?.numero;
    const registrado = numero && `O pedido ${numero} já foi para a cozinha.`;
    try {
      const pedido = await registrarPedido(montarPedido(venda));
      trocar((antes) => ({ ...antes, envio: pedido }));
      return pedido;
    } catch (causa) {
      const { status, message, dados } = lerFalha(causa);
      if (message === JA_ENTROU) return null;
      if (!RECUSAS.includes(status)) throw duvidar(new ErroDaApi(`${registrado ?? 'O pedido também não foi confirmado.'} ${message}`, status), numero ? semPagamento(numero) : 'Não sabemos se ele entrou: confira na Fila antes de fazer de novo.');
      const certo = (dados as { total_centavos?: number } | undefined)?.total_centavos;
      const falha = new ErroDaApi(`${registrado ?? 'O pedido não entrou, e nada foi cobrado.'} ${certo === undefined ? message : `Um preço mudou, e o total certo é ${formatarDinheiro(certo)}. Confirme com o cliente antes de continuar.`}`, status);
      if (certo === undefined) throw recusar(falha, (antes) => ({ ...antes, envio: 'recusado' }));
      const produtos = await listarProdutos().catch(() => null);
      throw recusar(falha, (antes) => alterar({ ...antes, envio: 'recusado' }, produtos ? trocarPrecos(antes, produtos) : { totalCerto: certo }));
    }
  };
  const enviar = async (terminar: (pedido: Pedido) => Aviso | null | Promise<Aviso>) => {
    setEstado((antes) => ({ ...antes, enviando: venda.identificador, avisos: { ...antes.avisos, [quem]: null } }));
    trocar((antes) => (lerRegistrado(antes) ? antes : { ...antes, envio: 'sem resposta' }));
    try {
      const pedido = await registrar();
      const aviso = pedido ? await terminar(pedido) : TINHA_ENTRADO;
      if (aviso) trocar(nova, aviso);
      else trocar((antes) => antes, undefined, contar(pedido!)); // the payment is left, for who is still here
    } finally {
      setEstado((antes) => ({ ...antes, enviando: antes.enviando === venda.identificador ? null : antes.enviando }));
    }
  };
  // Asked again after a payment whose answer was lost, the API says whether it entered.
  const contar = (pedido: Pedido): Aviso => (foiCancelado(pedido) ? { tone: 'warning', message: `O pedido ${pedido.numero} foi cancelado em outro aparelho: não está na cozinha, e não há o que receber.` } : { tone: 'success', pedido: pedido.id, message: pedido.pagamentos.length ? contarVenda(pedido) : `Pedido ${pedido.numero} enviado para a cozinha. Falta receber ${formatarDinheiro(pedido.total_centavos)}.` });
  const receber = (partes: Parte[]) => enviar(async (pedido) => {
    if (foiCancelado(pedido)) return contar(pedido);
    // Who sent it is gone, and nobody else pays in their name.
    if (lerSessao()?.token !== sessao?.token) return { tone: 'warning', pedido: pedido.id, message: `A sua sessão terminou antes do pagamento. ${contar(pedido).message}` };
    const pago = await pagarPedido(pedido.id, partes).catch((causa) => {
      const { status, message } = lerFalha(causa);
      const falha = new ErroDaApi(`O pedido ${pedido.numero} já foi para a cozinha. ${message}`, status);
      throw RECUSAS.includes(status) ? recusar(falha) : duvidar(falha, semPagamento(pedido.numero));
    });
    return { tone: 'success', pedido: pago.id, message: contarVenda(pago) };
  });
  const receberDepois = () => enviar(contar);

  // A sale that came back and had already entered goes again at once, as it was: the API recognizes it, and then only the payment is left. While there is no answer it cannot change.
  const conferir = useEffectEvent(() => { void enviar((pedido) => (pedido.pagamentos.length || foiCancelado(pedido) ? contar(pedido) : null)).catch(lerFalha); });
  useEffect(() => { if (aConferir) conferir(); }, [aConferir]);
  // The API is asked about what was sent and had no answer, before anything can change. What did not enter comes back by the catalog of today, like what was never sent, and nothing goes to the kitchen until the person sends it. The number is still the same, so the API never takes a second order for it.
  // What entered comes back as it went, and `conferir` finds it. A delivery cannot, because its address is not in the browser, so it is over here.
  const retomarVenda: Valor['retomar'] = async (cliente, produtos, acabou) => {
    if (!interrompida || enviando) return;
    const { envio, enviado } = interrompida;
    const perdida = envio === 'sem resposta';
    setEstado((antes) => ({ ...antes, enviando: venda.identificador, avisos: { ...antes.avisos, [quem]: null } }));
    try {
      const entrou = perdida && (await jaEntrou(enviado));
      const igual = entrou && enviado.tipo !== 'entrega';
      const { venda: volta, faltas } = retomar({ ...interrompida, envio: perdida && !igual ? null : envio }, cliente, produtos, acabou);
      const message = [perdida && naoEntrou(enviado.tipo), faltas.length && `Confira com o cliente: ${faltas.join('; ')}.`].filter(Boolean).join(' ');
      setEstado((antes) => (antes.interrompida !== interrompida ? antes : {
        ...antes, venda: entrou && !igual ? nova() : volta, interrompida: null, aConferir: igual ? enviado.identificador : null,
        avisos: { ...antes.avisos, [quem]: igual || !message ? null : entrou ? TINHA_ENTRADO : { tone: 'warning', message } },
      }));
    } catch (causa) {
      avisar({ tone: 'failure', message: `Não sabemos se o pedido entrou. ${lerFalha(causa).message}` });
    } finally {
      setEstado((antes) => ({ ...antes, enviando: antes.enviando === venda.identificador ? null : antes.enviando }));
    }
  };

  const mudar: Valor['mudar'] = (como) => setEstado((antes) => (antes.interrompida ? antes : { ...antes, venda: alterar(antes.venda, como(antes.venda)) }));
  const descartar = () => setEstado((antes) => ({ ...antes, interrompida: null }));
  return <Contexto value={{ venda, enviando: enviando === venda.identificador, aviso: avisos[quem] ?? null, avisar, mudar, receber, receberDepois, semLugar, interrompida, retomar: retomarVenda, descartar }}>{children}</Contexto>;
}
export const useVenda = () => useContext(Contexto)!; // App puts every screen inside the provider
