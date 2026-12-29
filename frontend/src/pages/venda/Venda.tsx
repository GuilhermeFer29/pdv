import { useEffect, useEffectEvent, useState } from 'react';
import { pagarPedido, verCaixa, type Parte } from '../../api/caixa';
import { ErroDaApi } from '../../api/cliente';
import type { Cliente, PedidoDoCliente } from '../../api/clientes';
import { listarMaisVendidos, registrarPedido } from '../../api/pedidos';
import { listarCatalogo, type Produto } from '../../api/produtos';
import { focarTitulo, lerFalha } from '../../cadastro';
import { Button } from '../../components/Button';
import { CategoryTabs } from '../../components/CategoryTabs';
import { Notice } from '../../components/Notice';
import { ProductTile } from '../../components/ProductTile';
import { SegmentedControl } from '../../components/SegmentedControl';
import { TextField } from '../../components/TextField';
import { useEnvio } from '../../envio';
import { formatarDinheiro } from '../../formato';
import { useLeitor } from '../../leitor';
import { contarVenda } from '../../pagamento';
import { useAssentar, useRepetir } from '../../repetir';
import { adicionar, escolherProdutos, estaAVenda, juntarIguais, lerRegistrado, listarAbas, montarPedido, porQueNaoRecebe, refazer, somarTudo, verEstoque, type Linha, type Venda as VendaAberta } from '../../venda';
import { useVenda } from '../../vendaAberta';
import { bastaParaSugerir, useBuscaDeClientes } from '../clientes/buscaDeClientes';
import { ENDERECO_NOVO } from '../clientes/CamposDoCliente';
import { comecarFicha, JanelaDoCliente, useFichaDeCliente } from '../clientes/JanelaDoCliente';
import { JanelaDePagamento } from '../pagamento/JanelaDePagamento';
import { BarraDaFila } from './BarraDaFila';
import { JanelaDoEndereco } from './JanelaDoEndereco';
import { JanelaDoItem } from './JanelaDoItem';
import { PainelDoPedido } from './PainelDoPedido';

const TIPOS = [{ value: 'balcao', label: 'Balcão' }, { value: 'retirada', label: 'Retirada' }, { value: 'entrega', label: 'Entrega' }] as const;
const CAMPOS: Record<string, string> = { F2: 'busca', F4: 'cliente' };
const NENHUMA = -1; // no tab is chosen while the search looks in all of them
const RECUSAS = [404, 409, 422]; // the API looked at the order and did not register it. After any other answer nobody knows
const verCatalogo = () => Promise.all([listarCatalogo(), listarMaisVendidos(), verCaixa()]).then(([catalogo, maisVendidos, caixa]) => ({ ...catalogo, maisVendidos, caixaFechado: caixa === null }));
/** The product as the catalog has it now. One that left the catalog stays as it was in the order. */
const verDeHoje = (produto: Produto, produtos: readonly Produto[] = []) => produtos.find(({ id }) => id === produto.id) ?? produto;
const explicar = (frase: string) => (causa: unknown) => { const { message, status } = lerFalha(causa); throw new ErroDaApi(`${frase} ${message}`, status); };
const INICIO = { busca: '', aba: null as number | null, vendoPedido: false, avisosFechados: 0, aviso: null as { tone: 'success' | 'warning'; message: string } | null };
/** The sale: products, the order and the queue in one screen, for one person with a line in front. One window at a time: a line of the order, by its number, the address, the record of a new client or the payment. `vendoPedido` only matters on a phone, where the products and the order are two screens. */
export function Venda() {
  const { venda, mudar, marcar, recomecar } = useVenda();
  const { dados, semRespostaDesde, atualizar } = useRepetir(verCatalogo, 60_000); // what another device sold or changed arrives by itself
  const [{ busca, aba, vendoPedido, avisosFechados, aviso }, setTela] = useState(INICIO);
  const [janela, setJanela] = useState<number | 'endereco' | 'pagamento' | null>(null);
  const clientes = useBuscaDeClientes(bastaParaSugerir);
  const depois = useEnvio();
  const { linhas, identificador, cliente } = venda;
  const registrado = lerRegistrado(venda);
  const motivo = porQueNaoRecebe(venda);
  const parado = registrado ? `O pedido ${registrado.numero} já foi para a cozinha, e o pagamento não foi confirmado. Receba agora, ou toque em Receber depois para começar outro.`
    : venda.envio === 'sem resposta' ? 'Este pedido foi enviado, e a resposta não chegou. Toque em Receber para saber se ele entrou: nada entra duas vezes.' : null;
  const [maisVendidos, fixar] = useState<number[]>([]); // they change at each sale, and the hand learns where they are: the order is the one of when the screen opened
  if (dados && !maisVendidos.length && dados.maisVendidos.length) fixar(dados.maisVendidos);
  const catalogo = dados && { ...dados, maisVendidos };
  const estoque = catalogo && verEstoque(linhas, catalogo);
  const abas = catalogo ? listarAbas(catalogo) : [];
  const escolhida = abas.some(({ id }) => id === aba) ? aba : null;
  const produtos = catalogo ? escolherProdutos(catalogo, busca, escolhida) : [];
  const [semToque, produtosSemToque] = [useAssentar(`${janela} ${vendoPedido} ${avisosFechados}`), useAssentar(String(produtos.map(({ id }) => id)))];
  const linha = linhas.find(({ id }) => id === janela);
  const acabou = linha !== undefined && estoque?.(verDeHoje(linha.produto, catalogo?.produtos)).resta === 0;
  // What had the focus may be gone: a line that was removed, a button of the order before. Just after a window closes, the focus may still be inside it.
  useEffect(() => { if (document.activeElement === document.body || !document.activeElement?.checkVisibility()) focarTitulo(); }, [janela, identificador]);
  // The client takes the place of the field that looked for one, and the other way around: the focus stays in that place.
  useEffect(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>('main [name="cliente"]')?.focus(); }, [cliente?.id]);

  const mexerNaTela = (parte: Partial<typeof INICIO>) => setTela((antes) => ({ ...antes, ...parte }));
  /** The last thing said takes the place of the one before, unless something is still on its way. */
  const dizer = (message: string | null) => { if (!depois.enviando) depois.limpar(); mexerNaTela({ aviso: message === null ? null : { tone: 'warning', message } }); };
  /** Every change in the order goes through here. What was already sent does not change: the API would not recognize it, or would register another. */
  const mexer = (como: (antes: VendaAberta) => Partial<VendaAberta>) => { dizer(parado); if (!parado) mudar(como); };
  /** The only address of a client is the one of the delivery until the person says another. */
  const escolher = (quem: Cliente | null) => { mexer(() => ({ cliente: quem, endereco: quem?.enderecos.length === 1 ? quem.enderecos[0]! : null })); clientes.digitar(''); };
  const ficha = useFichaDeCliente({ ...clientes.tela, atualizar: async () => {} }, clientes.clientes, escolher);
  const cadastrar = () => (parado ? dizer(parado) : ficha.abrir({ ...comecarFicha(clientes.procurada), enderecos: venda.tipo === 'entrega' ? [{ ...ENDERECO_NOVO }] : [] }));
  const repetir = ({ itens }: PedidoDoCliente) => {
    if (parado || !catalogo) return dizer(parado);
    const { linhas: refeitas, faltas } = refazer(linhas, itens.map((item) => ({ ...item, adicionais: item.adicionais.map(({ nome }) => nome) })), catalogo.produtos, (produto) => estoque?.(produto).resta === 0);
    mexer(() => ({ linhas: refeitas }));
    if (faltas.length) dizer(`Confira com o cliente: ${faltas.join('; ')}.`);
  };
  const mudarLinha = (parte: Partial<Linha>) => mexer((antes) => ({ linhas: antes.linhas.map((cada) => (cada.id === janela ? { ...cada, ...parte } : cada)) }));
  const fecharLinha = () => { if (linha) { setJanela(null); mudar((antes) => ({ linhas: juntarIguais(antes.linhas) })); } };
  const tocar = (produto: Produto) => {
    if (estoque?.(produto).resta !== 0) return mexer((antes) => ({ linhas: adicionar(antes.linhas, produto) }));
    const noPedido = linhas.some((cada) => cada.produto.id === produto.id);
    dizer(`${noPedido ? `Tudo o que resta de ${produto.nome} já está neste pedido.` : `${produto.nome} acabou no estoque e não pode ser vendido.`} Se chegou mais, lance a entrada em Estoque.`);
  };
  useLeitor(janela !== 'pagamento' && catalogo !== undefined, (codigo) => {
    fecharLinha();
    const produto = catalogo?.produtos.find(({ codigo_de_barras }) => codigo_de_barras === codigo);
    if (produto && estaAVenda(produto)) tocar(produto);
    else dizer(produto ? `${produto.nome} tem este código, mas não está à venda.` : `Nenhum produto tem o código ${codigo}. Leia de novo ou busque pelo nome.`);
  });

  /** Sends the order. Sent again, also by an action of an older drawing, it is the same, and the API recognizes it and answers how it is now. */
  const registrar = async (seSePerder = '') => {
    marcar('sem resposta');
    try {
      const pedido = await registrarPedido(montarPedido(venda));
      marcar(pedido);
      return pedido;
    } catch (causa) {
      const falha = lerFalha(causa);
      if (!RECUSAS.includes(falha.status)) return explicar(seSePerder)(falha);
      marcar('recusado');
      const [novo, certo] = [await atualizar(), (falha.dados as { total_centavos?: number } | undefined)?.total_centavos];
      if (certo !== undefined) mudar((antes) => ({ linhas: antes.linhas.map((cada) => ({ ...cada, produto: verDeHoje(cada.produto, novo?.produtos) })) }));
      const porque = certo === undefined ? falha.message : `Um preço mudou, e o total certo é ${formatarDinheiro(certo)}. Confirme com o cliente antes de continuar.`;
      throw new ErroDaApi(`O pedido não entrou, e nada foi cobrado. ${porque}`, falha.status);
    }
  };
  const terminar = (message: string) => { recomecar(); clientes.digitar(''); setJanela(null); setTela({ ...INICIO, aviso: { tone: 'success', message } }); void atualizar(); };
  const receber = async (partes: Parte[]) => {
    const { id, numero } = await registrar('O pedido também não foi confirmado.');
    terminar(contarVenda(await pagarPedido(id, partes).catch(explicar(`O pedido ${numero} já foi para a cozinha.`))));
  };
  const receberDepois = () => depois.enviar(async () => {
    const pedido = await registrar();
    // Asked again after a payment whose answer was lost, the API says whether it entered.
    terminar(pedido.pagamentos.length ? contarVenda(pedido) : `Pedido ${pedido.numero} enviado para a cozinha. Falta receber ${formatarDinheiro(pedido.total_centavos)}.`);
  }, 'Não sabemos se o pedido entrou.');
  const abrirPagamento = () => { if (!motivo && !depois.enviando) { dizer(null); setJanela('pagamento'); } };
  const aoTeclar = useEffectEvent((tecla: KeyboardEvent) => {
    const campo = CAMPOS[tecla.key];
    if (document.querySelector('dialog[open]') || (!campo && tecla.key !== 'F9')) return;
    tecla.preventDefault();
    if (!campo) return abrirPagamento();
    const alvo = document.querySelector<HTMLInputElement>(`main [name="${campo}"]`);
    alvo?.focus();
    alvo?.select?.(); // the button of a client that was chosen has nothing to select
  });
  useEffect(() => { window.addEventListener('keydown', aoTeclar); return () => window.removeEventListener('keydown', aoTeclar); }, []);
  const frase = depois.duvida ?? depois.recusa ?? aviso?.message ?? null;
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
        <PainelDoPedido venda={venda} motivo={motivo} parado={parado} enviando={depois.enviando} busca={clientes} onChange={(parte) => mexer(() => parte)} onChoose={escolher} onNewClient={cadastrar} onAddress={() => (parado ? dizer(parado) : setJanela('endereco'))} onRepeat={repetir}
          onOpen={(id) => (parado ? dizer(parado) : setJanela(id))} onLater={receberDepois} onReceive={abrirPagamento} onBack={() => mexerNaTela({ vendoPedido: false })} />
      </aside>
      {/* Over the end of the products, whose list has room for it: a notice that comes or goes moves nothing under a finger. On a phone it would cover the order. */}
      <div className={`min-w-0 px-lg lg:col-start-1 lg:row-start-1 lg:self-end ${frase ? 'py-sm' : ''}`}>
        <Notice tone={depois.duvida ? 'warning' : depois.recusa ? 'failure' : aviso?.tone ?? 'success'} message={frase}
          action={depois.repetir && !depois.enviando ? { label: 'Tentar de novo', onClick: depois.repetir } : undefined} onClose={depois.duvida ? undefined : () => { dizer(null); mexerNaTela({ avisosFechados: avisosFechados + 1 }); focarTitulo(); }} />
      </div>
      {!vendoPedido && (
        <div className="flex flex-wrap items-center justify-between gap-md border-t border-border bg-surface px-lg py-md lg:hidden">
          <span className="t-number-lg">{formatarDinheiro(somarTudo(venda))}</span>
          <Button variant="primary" onClick={() => mexerNaTela({ vendoPedido: true })}>Ver pedido ({linhas.reduce((soma, { unidades }) => soma + unidades, 0)})</Button>
        </div>
      )}
      <BarraDaFila />
      <JanelaDoItem linha={linha} acabou={acabou} onChange={mudarLinha} onRemove={() => { mexer((antes) => ({ linhas: antes.linhas.filter(({ id }) => id !== janela) })); setJanela(null); }} onClose={fecharLinha} />
      <JanelaDoEndereco open={janela === 'endereco'} doCadastro={cliente?.enderecos ?? []} escolhido={venda.endereco} onChoose={(endereco) => { mexer(() => ({ endereco })); setJanela(null); }} onClose={() => setJanela(null)} />
      <JanelaDoCliente ficha={ficha} />
      <JanelaDePagamento title={registrado ? `Receber pedido ${registrado.numero}` : 'Receber o pedido'} total={somarTudo(venda)} open={janela === 'pagamento'} caixaFechado={catalogo?.caixaFechado} receber={receber} onClose={() => { setJanela(null); void atualizar(); }} />
    </div>
  );
}
