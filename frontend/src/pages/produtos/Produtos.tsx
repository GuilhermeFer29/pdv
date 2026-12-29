import { useState } from 'react';
import { listarCatalogo, listarCategorias, listarProdutos, salvarCategoria, salvarProduto, type Produto, type Saldo } from '../../api/produtos';
import { useCadastro, useFicha } from '../../cadastro';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { CategoryTabs } from '../../components/CategoryTabs';
import { FormDialog } from '../../components/FormDialog';
import { Page } from '../../components/Page';
import { Table } from '../../components/Table';
import { formatarDinheiro, formatarQuantidade } from '../../formato';
import { CamposDaCategoria, conferirCategoria, type FichaDeCategoria } from './CamposDaCategoria';
import { abrirFicha, CamposDoProduto, conferirProduto, FICHA_NOVA, type FichaDeProduto } from './CamposDoProduto';

const SEM_DADOS: Awaited<ReturnType<typeof listarCatalogo>> = { categorias: [], produtos: [], saldos: new Map() };
// The API counts the stock of a product without a category.
const SEM_CATEGORIA = { id: null, nome: 'Sem categoria', controla_estoque: true };
const MAIOR_ORDEM = 9999;

/** Out of the sale wins: an ingredient that was turned off is not used either. */
const porQueNaoVende = ({ ativo, vendavel }: Produto) => (!ativo ? 'Fora da venda' : !vendavel ? 'Ingrediente' : null);

/** A product made of others, or turned off, has no line in the stock of the API. */
const escreverSaldo = (saldo: Saldo | undefined, unidade: string) => (!saldo ? '—' : saldo.situacao === 'sem_contagem' ? 'Sem contagem' : formatarQuantidade(saldo.saldo, unidade));

/** What the store sells, by category, and the windows that register it. */
export function Produtos() {
  const tela = useCadastro(listarCatalogo);
  const { categorias, produtos, saldos } = tela.dados ?? SEM_DADOS;
  const [filtro, setFiltro] = useState<number | null>(null);
  // Without the chosen category in the list, all of them are there.
  const escolhida = categorias.find(({ id }) => id === filtro);
  const categoriaDe = ({ categoria_id }: Produto) => categorias.find(({ id }) => id === categoria_id)?.id ?? null;
  const secoes = escolhida ? [escolhida] : [...categorias, ...(produtos.some((produto) => categoriaDe(produto) === null) ? [SEM_CATEGORIA] : [])];
  const vazia = categorias.length === 0;

  const produto = useFicha<FichaDeProduto, ReturnType<typeof conferirProduto>['dados']>(tela, {
    conferir: (ficha) => conferirProduto(ficha, categorias, produtos.find(({ id }) => id === ficha.id)),
    salvar: salvarProduto, lista: produtos, listar: listarProdutos,
    contar: (nome, novo) => `${nome} ${novo ? 'cadastrado' : 'alterado'}.`,
  });
  const categoria = useFicha<FichaDeCategoria, ReturnType<typeof conferirCategoria>['dados']>(tela, {
    conferir: conferirCategoria, salvar: salvarCategoria, lista: categorias, listar: listarCategorias,
    contar: (nome, nova) => `Categoria ${nome} ${nova ? 'criada' : 'alterada'}.`,
  });
  const novaCategoria = () => categoria.abrir({ id: null, nome: '', controla_estoque: null, ordem: Math.min(Math.max(0, ...categorias.map(({ ordem }) => ordem)) + 1, MAIOR_ORDEM) });

  return (
    <>
      <Page title="Produtos" {...tela.pagina}
        actions={<Button variant={vazia ? 'primary' : 'secondary'} onClick={novaCategoria}>Nova categoria</Button>}
        footer={!vazia && <Button variant="primary" onClick={() => produto.abrir({ ...FICHA_NOVA, categoria: escolhida?.id ?? null })}>Novo produto</Button>}>
        {vazia ? <p>Comece criando uma categoria, como Lanches ou Bebidas. Depois, cadastre os produtos dentro dela.</p> : <CategoryTabs label="Mostrar categoria" first="Todas" categories={categorias} value={escolhida?.id ?? null} onChange={setFiltro} />}
        {secoes.map((secao) => (
          <Card key={secao.id}>
            <div className="mb-md flex flex-wrap items-center gap-md">
              <h2 className="min-w-0 t-section wrap-anywhere">{secao.nome}</h2>
              <Badge tone="neutral">{secao.controla_estoque ? 'Controla estoque' : 'Não controla estoque'}</Badge>
              {'ordem' in secao && <div className="ml-auto"><Button aria-label={`Editar categoria ${secao.nome}`} onClick={() => categoria.abrir(secao)}>Editar categoria</Button></div>}
            </div>
            <Table label={secao.nome} empty="Nenhum produto nesta categoria. Toque em Novo produto para cadastrar o primeiro." rows={produtos.filter((cada) => categoriaDe(cada) === secao.id)} rowKey={({ id }) => id} onOpen={(cada) => produto.abrir(abrirFicha(cada))}
              columns={[
                { header: 'Produto', cell: (cada) => <span className="inline-flex flex-wrap items-center gap-sm">{cada.nome}{porQueNaoVende(cada) && <Badge tone="neutral">{porQueNaoVende(cada)}</Badge>}</span> },
                { header: 'Preço', cell: ({ preco_centavos }) => formatarDinheiro(preco_centavos), numeric: true },
                ...(secao.controla_estoque ? [{ header: 'Em estoque', cell: ({ id, unidade }: Produto) => escreverSaldo(saldos.get(id), unidade), numeric: true }] : []),
              ]} />
          </Card>
        ))}
      </Page>
      <FormDialog title={produtos.find(({ id }) => id === produto.valores?.id)?.nome ?? 'Novo produto'} saveLabel="Salvar produto" {...produto.janela}>
        {produto.valores && <CamposDoProduto valores={produto.valores} erros={produto.erros} mudar={produto.mudar} categorias={categorias} produtos={produtos} />}
      </FormDialog>
      <FormDialog title={categoria.valores?.id ? 'Editar categoria' : 'Nova categoria'} saveLabel="Salvar categoria" {...categoria.janela}>
        {categoria.valores && <CamposDaCategoria valores={categoria.valores} erros={categoria.erros} mudar={categoria.mudar} />}
      </FormDialog>
    </>
  );
}
