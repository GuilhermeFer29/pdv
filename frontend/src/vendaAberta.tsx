import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { pagarPedido, type Parte, type Pedido } from './api/caixa';
import { ErroDaApi, lerSessao } from './api/cliente';
import { registrarPedido } from './api/pedidos';
import { listarProdutos } from './api/produtos';
import { lerFalha } from './cadastro';
import { formatarDinheiro } from './formato';
import { contarVenda } from './pagamento';
import { useSessao } from './sessao';
import { alterar, calcularTotal, lerRegistrado, montarPedido, paraQuem, trocarPrecos, type Venda } from './venda';

const RECUSAS = [404, 409, 422]; // the API looked at what was sent and did not keep it. After any other answer nobody knows
const nova = (): Venda => ({ identificador: crypto.randomUUID(), tipo: 'balcao', nome: '', mesa: '', linhas: [], envio: null });
/** `pedido` is the number of the record of the order that was made, whose receipt can be seen. */
type Aviso = { tone: 'success' | 'warning' | 'failure'; message: string; pedido?: number };
/** `enviando` is the number of the order that is on its way. The notices are kept by person: nobody reads the ones of someone else. */
type Estado = { venda: Venda; enviando: string | null; avisos: Record<string, Aviso | null> };
type Valor = {
  venda: Venda; enviando: boolean; aviso: Aviso | null; avisar: (aviso: Aviso | null) => void; mudar: (como: (antes: Venda) => Parameters<typeof alterar>[1]) => void;
  receber: (partes: Parte[]) => Promise<void>; receberDepois: () => Promise<void>;
};
const Contexto = createContext<Valor | null>(null);

/**
 * The order being put together, sending it, and what came of that. All of it lives above the screens: whoever leaves the sale in the middle and comes back finds it as if they had never left, also after a session that ended. Leaving by the button throws the order away, and so does reloading the page. Only `venda` is worth keeping: the rest is of this moment.
 * An answer may come when the order on the screen is already another. It changes only the order that it is about (`identificador`). Whatever it is, only who sent the order is told, also when that person had already left the system: then the notice waits for them and says which order it is about.
 * `receber` registers and then pays, and `receberDepois` only registers. Both send the same order again when they are called again, and the API recognizes it and answers how it is now. What they throw is for the window of the payment; the screen reads the rest here.
 */
export function ProvedorDeVenda({ children }: { children: ReactNode }) {
  const { sessao, saiu } = useSessao();
  const [{ venda, enviando, avisos }, setEstado] = useState<Estado>(() => ({ venda: nova(), enviando: null, avisos: {} }));
  const quem = sessao ? `${sessao.loja}, ${sessao.nome}` : '';
  const avisar = (aviso: Aviso | null) => setEstado((antes) => ({ ...antes, avisos: { ...antes.avisos, [quem]: aviso } }));
  useEffect(() => { if (saiu) setEstado((antes) => ({ ...antes, venda: nova() })); }, [saiu]);
  useEffect(() => () => setEstado((antes) => ({ ...antes, avisos: { ...antes.avisos, [quem]: null } })), [quem]); // what was said before is old for who comes back

  /** Changes the order that was sent, if it is still the one of now, and tells who sent it. `longe` is what is told when that person left before the answer: the order is no longer on the screen to say it by itself. */
  const trocar = (como: (antes: Venda) => Venda, aviso?: Aviso, longe = aviso) => setEstado((antes) => {
    const atual = antes.venda.identificador === venda.identificador;
    const dito = atual ? aviso : longe && { ...longe, message: `Sobre o pedido que você enviou antes de sair (${paraQuem(venda)}, ${formatarDinheiro(calcularTotal(venda) ?? 0)}): ${longe.message}` };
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
      if (!RECUSAS.includes(status)) throw duvidar(new ErroDaApi(`${registrado ?? 'O pedido também não foi confirmado.'} ${message}`, status), numero ? semPagamento(numero) : 'Não sabemos se ele entrou: confira na Fila antes de fazer de novo.');
      const certo = (dados as { total_centavos?: number } | undefined)?.total_centavos;
      const falha = new ErroDaApi(`${registrado ?? 'O pedido não entrou, e nada foi cobrado.'} ${certo === undefined ? message : `Um preço mudou, e o total certo é ${formatarDinheiro(certo)}. Confirme com o cliente antes de continuar.`}`, status);
      if (certo === undefined) throw recusar(falha, (antes) => ({ ...antes, envio: 'recusado' }));
      const produtos = await listarProdutos().catch(() => null);
      throw recusar(falha, (antes) => alterar({ ...antes, envio: 'recusado' }, produtos ? trocarPrecos(antes, produtos) : { totalCerto: certo }));
    }
  };
  const enviar = async (terminar: (pedido: Pedido) => Aviso | Promise<Aviso>) => {
    setEstado((antes) => ({ ...antes, enviando: venda.identificador, avisos: { ...antes.avisos, [quem]: null } }));
    trocar((antes) => (lerRegistrado(antes) ? antes : { ...antes, envio: 'sem resposta' }));
    try {
      const aviso = await terminar(await registrar());
      trocar(nova, aviso);
    } finally {
      setEstado((antes) => ({ ...antes, enviando: antes.enviando === venda.identificador ? null : antes.enviando }));
    }
  };
  // Asked again after a payment whose answer was lost, the API says whether it entered.
  const contar = (pedido: Pedido): Aviso => ({ tone: 'success', pedido: pedido.id, message: pedido.pagamentos.length ? contarVenda(pedido) : `Pedido ${pedido.numero} enviado para a cozinha. Falta receber ${formatarDinheiro(pedido.total_centavos)}.` });
  const receber = (partes: Parte[]) => enviar(async (pedido) => {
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

  const mudar: Valor['mudar'] = (como) => setEstado((antes) => ({ ...antes, venda: alterar(antes.venda, como(antes.venda)) }));
  return <Contexto value={{ venda, enviando: enviando === venda.identificador, aviso: avisos[quem] ?? null, avisar, mudar, receber, receberDepois }}>{children}</Contexto>;
}
export const useVenda = () => useContext(Contexto)!; // App puts every screen inside the provider
