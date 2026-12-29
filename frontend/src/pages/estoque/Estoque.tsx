import { useState } from 'react';
import { lancarNoEstoque, listarEstoque } from '../../api/estoque';
import { useCadastro, useFicha, usePorCategoria } from '../../cadastro';
import { Card } from '../../components/Card';
import { CategoryTabs } from '../../components/CategoryTabs';
import { FormDialog } from '../../components/FormDialog';
import { Page } from '../../components/Page';
import { SegmentedControl } from '../../components/SegmentedControl';
import { StockMeter } from '../../components/StockMeter';
import { Table } from '../../components/Table';
import { formatarQuantidade } from '../../formato';
import { useSessao } from '../../sessao';
import { abrirFicha, conferirLancamento, LANCAMENTOS, ProdutoDoEstoque, type DadosDoLancamento, type FichaDeLancamento } from './ProdutoDoEstoque';

const SEM_DADOS: Awaited<ReturnType<typeof listarEstoque>> = { categorias: [], saldos: [] };

/** How much there is of what the store counts, by category, and the window that writes what came in, what was lost and what was counted. */
export function Estoque() {
  const { sessao } = useSessao();
  const tela = useCadastro(listarEstoque);
  const { categorias, saldos } = tela.dados ?? SEM_DADOS;
  const { escolhida, filtrar, secoes } = usePorCategoria(categorias, saldos);
  const [mostrar, setMostrar] = useState<'tudo' | 'atencao'>('tudo');
  const visiveis = mostrar === 'tudo' ? secoes : secoes.map((secao) => ({ ...secao, itens: secao.itens.filter(({ situacao }) => situacao !== 'ok') })).filter(({ itens }) => itens.length > 0);

  const ficha = useFicha<FichaDeLancamento, DadosDoLancamento>(tela, {
    conferir: conferirLancamento, lista: [], listar: async () => [],
    salvar: ({ tipo, lancamento }) => lancarNoEstoque(tipo, lancamento),
    contar: (nome, _, { tipo, unidade, lancamento }) => `${LANCAMENTOS[tipo].palavra} de ${formatarQuantidade(lancamento.quantidade, unidade)} em ${nome}.`,
    // To count again changes nothing. An entry or a loss written twice would.
    duvidar: ({ tipo }) => (tipo === 'contagens' ? undefined : `Não dá para saber se a ${LANCAMENTOS[tipo].palavra.toLowerCase()} foi gravada, porque a resposta não chegou. Confira os últimos movimentos antes de lançar de novo.`),
  });
  const { valores, janela } = ficha;

  return (
    <>
      <Page title="Estoque" {...tela.pagina}>
        {saldos.length === 0 ? <p>Nenhum produto com estoque ainda. Na tela Produtos, o dono cria uma categoria que controla estoque, como Bebidas, e cadastra os produtos dentro dela.</p> : (
          <>
            <CategoryTabs label="Mostrar categoria" first="Todas" categories={categorias} value={escolhida} onChange={filtrar} />
            <SegmentedControl label="Mostrar produtos" options={[{ value: 'tudo', label: 'Todos os produtos' }, { value: 'atencao', label: 'Só o que precisa de atenção' }]} value={mostrar} onChange={setMostrar} />
            {visiveis.length === 0 && <p role="status">Nada precisa de atenção aqui. Tudo está acima do mínimo.</p>}
          </>
        )}
        {saldos.length > 0 && visiveis.map(({ id, nome, itens }) => (
          <Card key={id}>
            <h2 className="mb-md t-section wrap-anywhere">{nome}</h2>
            <Table label={nome} empty="Nenhum produto nesta categoria ainda. O cadastro é na tela Produtos." rows={itens} rowKey={({ produto_id }) => produto_id} onOpen={(produto) => ficha.abrir(abrirFicha(produto))}
              columns={[
                { header: 'Produto', cell: (produto) => produto.nome },
                { header: 'Em estoque', cell: ({ saldo, estoque_minimo, unidade, situacao }) => <StockMeter balanceThousandths={saldo} minimumThousandths={estoque_minimo} unit={unidade} status={situacao} /> },
                { header: 'Mínimo', cell: ({ estoque_minimo, unidade }) => formatarQuantidade(estoque_minimo, unidade), numeric: true },
              ]} />
          </Card>
        ))}
      </Page>
      {/* To have chosen what to do is not something typed. */}
      <FormDialog title={valores?.produto.nome ?? ''} saveLabel={valores?.tipo ? `Salvar ${LANCAMENTOS[valores.tipo].palavra.toLowerCase()}` : undefined} {...janela} changed={Boolean(valores?.quantidade.trim() || valores?.motivo.trim())}>
        {valores && <ProdutoDoEstoque valores={valores} erros={ficha.erros} mudar={ficha.mudar} dono={sessao?.perfil === 'dono'} falhou={janela.error !== null} />}
      </FormDialog>
    </>
  );
}
