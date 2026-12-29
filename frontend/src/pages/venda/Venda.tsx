import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { verCaixa } from '../../api/caixa';
import { listarMaisVendidos } from '../../api/pedidos';
import { listarCatalogo, type Produto } from '../../api/produtos';
import { focarTitulo, lerFalha } from '../../cadastro';
import { Button } from '../../components/Button';
import { CategoryTabs } from '../../components/CategoryTabs';
import { Notice } from '../../components/Notice';
import { ProductTile } from '../../components/ProductTile';
import { SegmentedControl } from '../../components/SegmentedControl';
import { TextField } from '../../components/TextField';
import { formatarDinheiro } from '../../formato';
import { useLeitor } from '../../leitor';
import { useAssentar, useRepetir } from '../../repetir';
import { aceitaDepois, adicionar, calcularTotal, escolherProdutos, estaAVenda, juntarIguais, lerRegistrado, listarAbas, porQueNaoRecebe, trocarPrecos, verDeHoje, verEstoque, type Linha } from '../../venda';
import { useVenda } from '../../vendaAberta';
import { JanelaDoCupom } from '../cupom/JanelaDoCupom';
import { JanelaDePagamento } from '../pagamento/JanelaDePagamento';
import { BarraDaFila } from './BarraDaFila';
import { JanelaDoItem } from './JanelaDoItem';
import { PainelDoPedido } from './PainelDoPedido';

const TIPOS = [{ value: 'balcao', label: 'Balcão' }, { value: 'retirada', label: 'Retirada' }] as const;
const CAMPOS: Record<string, string> = { F2: 'busca', F4: 'nome' };
const NENHUMA = -1; // no tab is chosen while the search looks in all of them
const verCatalogo = () => Promise.all([listarCatalogo(), listarMaisVendidos(), verCaixa()]).then(([catalogo, maisVendidos, caixa]) => ({ ...catalogo, maisVendidos, caixaFechado: caixa === null }));
const INICIO = { busca: '', aba: null as number | null, vendoPedido: false, avisosFechados: 0 };
/** The sale: products, the order and the queue in one screen, for one person with a line in front. One window at a time: a line of the order, by its number, or the payment. `vendoPedido` only matters on a phone, where the products and the order are two screens. */
export function Venda() {
  const { venda, enviando, aviso, avisar, mudar, receber, receberDepois } = useVenda();
  const { dados, semRespostaDesde, atualizar } = useRepetir(verCatalogo, venda.totalCerto === undefined ? 60_000 : 3000); // what another device sold or changed arrives by itself
  const [{ busca, aba, vendoPedido, avisosFechados }, setTela] = useState(INICIO);
  const [janela, setJanela] = useState<number | 'pagamento' | null>(null);
  const [cupom, setCupom] = useState<number | null>(null); // apart from `janela`: with it open, the keys and the reader of this screen do nothing
  const { linhas, identificador } = venda;
  const registrado = lerRegistrado(venda);
  const [motivo, total] = [porQueNaoRecebe(venda), calcularTotal(venda)];
  const parado = enviando ? null : registrado ? `O pedido ${registrado.numero} já foi para a cozinha, e o pagamento não foi confirmado. Receba agora, ou toque em Receber depois para começar outro.`
    : venda.envio === 'sem resposta' ? `Este pedido foi enviado, e a resposta não chegou. Toque em Receber${aceitaDepois(venda) ? ' ou em Receber depois' : ''} para saber se ele entrou: nada entra duas vezes.` : null;
  const [maisVendidos, fixar] = useState<number[]>([]); // they change at each sale, and the hand learns where they are: the order is the one of when the screen opened
  if (dados && !maisVendidos.length && dados.maisVendidos.length) fixar(dados.maisVendidos);
  const catalogo = dados && { ...dados, maisVendidos };
  const estoque = catalogo && verEstoque(venda, catalogo);
  const abas = catalogo ? listarAbas(catalogo) : [];
  const escolhida = abas.some(({ id }) => id === aba) ? aba : null;
  const produtos = catalogo ? escolherProdutos(catalogo, busca, escolhida) : [];
  const [semToque, produtosSemToque] = [useAssentar(`${janela} ${cupom} ${vendoPedido} ${avisosFechados}`), useAssentar(String(produtos.map(({ id }) => id)))];
  const linha = linhas.find(({ id }) => id === janela);
  // The API has just answered something about the order, sent by this screen or before it opened: the stock and the prices may be others.
  const enviava = useRef(enviando);
  useEffect(() => { if (enviava.current && !enviando) void atualizar(); enviava.current = enviando; }, [enviando, atualizar]);
  useEffect(() => { if (dados && venda.totalCerto !== undefined) mudar((antes) => trocarPrecos(antes, dados.produtos)); }, [dados]);
  const acabou = linha !== undefined && estoque?.(verDeHoje(linha.produto, catalogo?.produtos)).resta === 0;
  // What had the focus may be gone: a line that was removed, a button of the order before. Just after a window closes, the focus may still be inside it.
  useEffect(() => { if (document.activeElement === document.body || !document.activeElement?.checkVisibility()) focarTitulo(); }, [janela, identificador]);

  const mexerNaTela = (parte: Partial<typeof INICIO>) => setTela((antes) => ({ ...antes, ...parte }));
  const dizer = (message: string | null) => avisar(message === null ? null : { tone: 'warning', message });
  /** Every touch in the order goes through here, and takes away what was said before. */
  const mexer: typeof mudar = (como) => { dizer(null); mudar(como); };
  const mudarLinha = (parte: Partial<Linha>) => mexer((antes) => ({ linhas: antes.linhas.map((cada) => (cada.id === janela ? { ...cada, ...parte } : cada)) }));
  const fecharLinha = () => { if (linha) { setJanela(null); mudar((antes) => ({ linhas: juntarIguais(antes.linhas) })); } };
  const tocar = (produto: Produto) => {
    if (estoque?.(produto).resta !== 0) return mexer((antes) => ({ linhas: adicionar(antes.linhas, produto) }));
    const noPedido = linhas.some((cada) => cada.produto.id === produto.id);
    dizer(`${noPedido ? `Tudo o que resta de ${produto.nome} já está neste pedido.` : `${produto.nome} acabou no estoque e não pode ser vendido.`} Se chegou mais, lance a entrada em Estoque.`);
  };
  /** The window that asks before leaving the system, or any other that is not of this screen. */
  const temOutraJanela = () => janela === null && document.querySelector('dialog[open]') !== null;
  useLeitor(janela !== 'pagamento' && catalogo !== undefined, (codigo) => {
    if (temOutraJanela()) return;
    fecharLinha();
    const produto = catalogo?.produtos.find(({ codigo_de_barras }) => codigo_de_barras === codigo);
    if (produto && estaAVenda(produto)) tocar(produto);
    else dizer(produto ? `${produto.nome} tem este código, mas não está à venda.` : `Nenhum produto tem o código ${codigo}. Leia de novo ou busque pelo nome.`);
  });

  /** The order was sent whole: the screen starts over for the next one. */
  const recomecar = () => { setTela(INICIO); setJanela(null); };
  const abrirPagamento = () => { if (!motivo && !enviando) { dizer(null); setJanela('pagamento'); } };
  const aoTeclar = useEffectEvent((tecla: KeyboardEvent) => {
    const campo = CAMPOS[tecla.key];
    if (janela !== null || temOutraJanela() || (!campo && tecla.key !== 'F9')) return;
    tecla.preventDefault();
    if (!campo) return abrirPagamento();
    const alvo = document.querySelector<HTMLInputElement>(`main [name="${campo}"]`);
    alvo?.focus();
    alvo?.select();
  });
  useEffect(() => { window.addEventListener('keydown', aoTeclar); return () => window.removeEventListener('keydown', aoTeclar); }, []);
  const dito = aviso ?? (parado === null ? null : { tone: 'warning' as const, message: parado });
  return (
    <div className={`relative grid h-full grid-cols-1 grid-rows-[minmax(0,1fr)_auto_auto_auto] lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_var(--spacing-order-panel)] ${semToque}`}>
      <h1 tabIndex={-1} className="sr-only">Venda</h1>
      <div className={`${vendoPedido ? 'hidden' : 'flex'} min-h-0 min-w-0 flex-col lg:col-start-1 lg:row-start-1 lg:flex`}>
        <div className="grid min-w-0 gap-md p-lg pb-sm">
          <div className="flex flex-wrap gap-md">
            <SegmentedControl label="Tipo de pedido" options={TIPOS} value={venda.tipo} onChange={(tipo) => mexer(() => ({ tipo }))} />
            {/* As in the picture of the screen, the word of the search is inside the field. A screen reader still has the label. */}
            <div className="min-w-0 flex-1 basis-[20ch] [&_label]:sr-only"><TextField label="Buscar produto" name="busca" placeholder="Buscar produto (F2)" autoComplete="off" value={busca} onChange={(evento) => mexerNaTela({ busca: evento.target.value })} /></div>
          </div>
          <CategoryTabs label="Categorias" first="Mais vendidos" categories={abas} value={busca.trim() ? NENHUMA : escolhida} onChange={(nova) => mexerNaTela({ aba: nova, busca: '' })} />
        </div>
        <div role="group" aria-label="Produtos" className={`grid min-h-0 flex-1 grid-cols-1 content-start gap-md overflow-y-auto p-lg pt-sm sm:grid-cols-2 lg:pb-queue-bar md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 ${produtosSemToque}`}>
          {produtos.map((produto) => <ProductTile key={produto.id} name={produto.nome} priceCents={produto.preco_centavos} stock={estoque?.(produto).selo} onAdd={() => tocar(produto)} onSoldOutTouch={() => tocar(produto)} />)}
          <div className="col-span-full empty:hidden">
            {!catalogo && semRespostaDesde === null && <p role="status">Carregando…</p>}
            {!catalogo && semRespostaDesde !== null && <Notice tone="failure" message="Os produtos não chegaram. Confira a internet e tente de novo." action={{ label: 'Tentar de novo', onClick: () => void atualizar() }} />}
            {catalogo && !produtos.length && <p className="text-text-muted">{busca.trim() ? 'Nenhum produto com esse nome. Confira o que foi digitado.' : 'Os mais vendidos aparecem aqui depois das primeiras vendas. Escolha uma categoria ou busque pelo nome.'}</p>}
          </div>
        </div>
      </div>
      <aside aria-label="Pedido" className={`${vendoPedido ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-col overflow-y-auto border-border bg-surface lg:col-start-2 lg:row-span-full lg:row-start-1 lg:flex lg:border-l`}>
        <PainelDoPedido venda={venda} motivo={motivo} enviando={enviando} onChange={(parte) => mexer(() => parte)} onOpen={(id) => (parado || enviando ? dizer(null) : setJanela(id))} onLater={() => void receberDepois().then(recomecar, lerFalha)} onReceive={abrirPagamento} onBack={() => mexerNaTela({ vendoPedido: false })} />
      </aside>
      {/* Over the end of the products, whose list has room for it: a notice that comes or goes moves nothing under a finger. On a phone it would cover the order. */}
      <div className={`min-w-0 px-lg lg:col-start-1 lg:row-start-1 lg:self-end ${dito ? 'py-sm' : ''}`}>
        <Notice tone={dito?.tone ?? 'success'} message={dito?.message ?? null} action={aviso?.pedido ? { label: 'Ver cupom', onClick: () => setCupom(aviso.pedido!) } : undefined} onClose={!aviso ? undefined : () => { dizer(null); mexerNaTela({ avisosFechados: avisosFechados + 1 }); focarTitulo(); }} />
      </div>
      {!vendoPedido && (
        <div className="flex flex-wrap items-center justify-between gap-md border-t border-border bg-surface px-lg py-md lg:hidden">
          <span className="t-number-lg">{total === null ? '' : formatarDinheiro(total)}</span>
          <Button variant="primary" onClick={() => mexerNaTela({ vendoPedido: true })}>Ver pedido ({linhas.reduce((soma, { unidades }) => soma + unidades, 0)})</Button>
        </div>
      )}
      <BarraDaFila />
      <JanelaDoItem linha={linha} acabou={acabou} onChange={mudarLinha} onRemove={() => { mexer((antes) => ({ linhas: antes.linhas.filter(({ id }) => id !== janela) })); setJanela(null); }} onClose={fecharLinha} />
      <JanelaDePagamento title={registrado ? `Receber pedido ${registrado.numero}` : 'Receber o pedido'} total={total ?? 0} open={janela === 'pagamento'} caixaFechado={catalogo?.caixaFechado} receber={(partes) => receber(partes).then(recomecar)} onClose={() => { setJanela(null); void atualizar(); }} />
      <JanelaDoCupom id={cupom} onClose={() => setCupom(null)} />
    </div>
  );
}
