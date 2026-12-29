import { createContext, useContext, useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { pagarPedido, type Parte, type Pedido } from './api/caixa';
import { ErroDaApi, lerSessao } from './api/cliente';
import { listarPedidosDoCliente, type Cliente, type Endereco } from './api/clientes';
import { registrarPedido } from './api/pedidos';
import { listarProdutos, type Produto } from './api/produtos';
import { lerFalha } from './cadastro';
import { formatarDinheiro } from './formato';
import { contarVenda } from './pagamento';
import { useSessao } from './sessao';
import { acharEnviado, alterar, calcularTotal, interromper, lerRegistrado, montarPedido, paraQuem, retomar, trocarPrecos, type Interrompida, type Venda } from './venda';

const RECUSAS = [404, 409, 422]; // the API looked at what was sent and did not keep it. After any other answer nobody knows
const nova = (): Venda => ({ identificador: crypto.randomUUID(), tipo: 'balcao', nome: '', mesa: '', cliente: null, endereco: null, taxa: '', quando: Date.now(), linhas: [], envio: null });
const NAO_GUARDADO: Endereco = { logradouro: 'Não guardado', numero: '-', bairro: '-', complemento: '', referencia: '' };
const JA_ENTROU = 'Esse identificador já é de outro pedido'; // the number is in the API, with other data
const TINHA_ENTRADO: Aviso = { tone: 'warning', message: 'Este pedido já tinha entrado antes da interrupção, com os dados daquela hora. Nada foi criado nem cobrado agora. Confira na fila e receba no Caixa.' };
const NAO_ENTROU = 'O pedido enviado antes da interrupção não entrou. O endereço não fica guardado neste navegador: escolha-o de novo e envie.';
/** Whether a delivery entered, asked by its number and without the address, which the browser does not keep. The total is one that no order has, so the API refuses it either way and never registers it: what it says tells whether the number was already there. */
const jaEntrou = (enviado: Interrompida['enviado']) => registrarPedido({ ...enviado, endereco: NAO_GUARDADO, total_centavos: Number.MAX_SAFE_INTEGER }).then(() => true, (causa) => {
  const { status, message } = lerFalha(causa);
  if (!RECUSAS.includes(status)) throw causa;
  return message === JA_ENTROU;
});

const CHAVE = 'pdv-venda';
const diaDe = (quando: number) => new Date(quando).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }); // "2026-12-29", which compares as a text
/** What this person left in the middle today. What is of another day goes away, whoever it is from, and what cannot be read counts as nothing. */
function lerInterrompida(quem: string): Interrompida | null {
  try {
    const { de, ...interrompida } = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Interrompida & { de?: string };
    if (de !== undefined && diaDe(interrompida.quando) < diaDe(Date.now())) localStorage.removeItem(CHAVE);
    else if (de === quem && interrompida.enviado.itens.length) return interrompida;
  } catch { /* it was not written by this version */ }
  return null;
}
/** One sale for each browser: the one of who is selling now. It goes away as soon as it is registered or has nothing in it. */
function guardar(quem: string, venda: Venda) {
  if (venda.linhas.length && !lerRegistrado(venda)) localStorage.setItem(CHAVE, JSON.stringify({ de: quem, ...interromper(venda) }));
  else if (lerInterrompida(quem)) localStorage.removeItem(CHAVE);
}
type Aviso = { tone: 'success' | 'warning' | 'failure'; message: string };
/** `enviando` is the number of the order that is on its way. The notices are kept by person: nobody reads the ones of someone else. `interrompida` is what `lido`, who is in, left in the browser before the page opened, until that person decides; `aConferir` is the number of a sale that came back from there without an answer. */
type Estado = { venda: Venda; enviando: string | null; avisos: Record<string, Aviso | null>; lido: string; interrompida: Interrompida | null; aConferir: string | null };
type Valor = {
  venda: Venda; enviando: boolean; aviso: Aviso | null; avisar: (aviso: Aviso | null) => void; mudar: (como: (antes: Venda) => Parameters<typeof alterar>[1]) => void;
  receber: (partes: Parte[]) => Promise<void>; receberDepois: () => Promise<void>;
  interrompida: Interrompida | null; retomar: (cliente: Cliente | null, produtos: readonly Produto[], acabou: (produto: Produto) => boolean) => Promise<void>; descartar: () => void;
};
const Contexto = createContext<Valor | null>(null);

/**
 * The order being put together, sending it, and what came of that. All of it lives above the screens: whoever leaves the sale in the middle and comes back finds it as if they had never left, also after a session that ended. Leaving by the button throws the order away. After reloading the page or a power cut it is `interrompida`, kept in the browser, and nothing else starts until the person resumes it (`retomar`) or throws it away (`descartar`).
 * An answer may come when the order on the screen is already another. It changes only the order that it is about (`identificador`). Whatever it is, only who sent the order is told, also when that person had already left the system: then the notice waits for them and says which order it is about.
 * `receber` registers and then pays, and `receberDepois` only registers. Both send the same order again when they are called again, and the API recognizes it and answers how it is now. What they throw is for the window of the payment; the screen reads the rest here.
 */
export function ProvedorDeVenda({ children }: { children: ReactNode }) {
  const { sessao, saiu } = useSessao();
  const [{ venda, enviando, avisos, lido, interrompida, aConferir }, setEstado] = useState<Estado>(() => ({ venda: nova(), enviando: null, avisos: {}, lido: '', interrompida: null, aConferir: null }));
  const quem = sessao ? `${sessao.loja}, ${sessao.nome}` : '';
  const avisar = (aviso: Aviso | null) => setEstado((antes) => ({ ...antes, avisos: { ...antes.avisos, [quem]: aviso } }));
  if (quem && quem !== lido) setEstado((antes) => ({ ...antes, lido: quem, interrompida: antes.venda.linhas.length ? null : lerInterrompida(quem) }));
  useEffect(() => { if (quem && quem === lido && !interrompida) guardar(quem, venda); }, [quem, lido, interrompida, venda]);
  useEffect(() => { if (saiu) { localStorage.removeItem(CHAVE); setEstado((antes) => ({ ...antes, venda: nova(), lido: '', interrompida: null })); } }, [saiu]);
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
  const contar = (pedido: Pedido): Aviso => ({ tone: 'success', message: pedido.pagamentos.length ? contarVenda(pedido) : `Pedido ${pedido.numero} enviado para a cozinha. Falta receber ${formatarDinheiro(pedido.total_centavos)}.` });
  const receber = (partes: Parte[]) => enviar(async (pedido) => {
    // Who sent it is gone, and nobody else pays in their name.
    if (lerSessao()?.token !== sessao?.token) return { tone: 'warning', message: `A sua sessão terminou antes do pagamento. ${contar(pedido).message}` };
    const pago = await pagarPedido(pedido.id, partes).catch((causa) => {
      const { status, message } = lerFalha(causa);
      const falha = new ErroDaApi(`O pedido ${pedido.numero} já foi para a cozinha. ${message}`, status);
      throw RECUSAS.includes(status) ? recusar(falha) : duvidar(falha, semPagamento(pedido.numero));
    });
    return { tone: 'success', message: contarVenda(pago) };
  });
  const receberDepois = () => enviar(contar);

  // A sale that came back without an answer goes again at once, as it was, and then only the payment is left. While there is no answer it cannot change.
  const conferir = useEffectEvent(() => { void enviar((pedido) => (pedido.pagamentos.length ? contar(pedido) : null)).catch(lerFalha); });
  useEffect(() => { if (aConferir) conferir(); }, [aConferir]);
  // What was not sent comes back by the catalog of today. What was sent and had no answer comes back as it went, and `conferir` sends it again before anything can change.
  // The address of a delivery is not in the browser: if the order entered, it is in the order itself, among the last ones of the client. If it did not, the person chooses the address again. The number is still the same, so the API never takes a second order for it.
  const retomarVenda: Valor['retomar'] = async (cliente, produtos, acabou) => {
    if (!interrompida || enviando) return;
    const { envio, enviado } = interrompida;
    const perdida = envio === 'sem resposta';
    const semEndereco = perdida && enviado.tipo === 'entrega';
    setEstado((antes) => ({ ...antes, enviando: venda.identificador, avisos: { ...antes.avisos, [quem]: null } }));
    try {
      const igual = semEndereco ? await jaEntrou(enviado) : perdida;
      const endereco = semEndereco && igual ? acharEnviado(await listarPedidosDoCliente(enviado.cliente_id!), enviado)?.endereco ?? NAO_GUARDADO : null;
      const { venda: volta, faltas } = retomar({ ...interrompida, envio: perdida && !igual ? null : envio }, cliente, produtos, acabou);
      const message = [perdida && !igual && NAO_ENTROU, faltas.length && `Confira com o cliente: ${faltas.join('; ')}.`].filter(Boolean).join(' ');
      setEstado((antes) => (antes.interrompida !== interrompida ? antes : {
        ...antes, venda: { ...volta, endereco }, interrompida: null, aConferir: igual ? enviado.identificador : null, avisos: { ...antes.avisos, [quem]: message ? { tone: 'warning', message } : null },
      }));
    } catch (causa) {
      avisar({ tone: 'failure', message: `Não sabemos se o pedido entrou. ${lerFalha(causa).message}` });
    } finally {
      setEstado((antes) => ({ ...antes, enviando: antes.enviando === venda.identificador ? null : antes.enviando }));
    }
  };

  const mudar: Valor['mudar'] = (como) => setEstado((antes) => (antes.interrompida ? antes : { ...antes, venda: alterar(antes.venda, como(antes.venda)) }));
  const descartar = () => setEstado((antes) => ({ ...antes, interrompida: null }));
  return <Contexto value={{ venda, enviando: enviando === venda.identificador, aviso: avisos[quem] ?? null, avisar, mudar, receber, receberDepois, interrompida, retomar: retomarVenda, descartar }}>{children}</Contexto>;
}
export const useVenda = () => useContext(Contexto)!; // App puts every screen inside the provider
