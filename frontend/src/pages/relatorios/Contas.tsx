import { useState, type ComponentProps, type ReactNode } from 'react';
import type { Relatorio } from '../../api/relatorios';
import { Bar } from '../../components/Bar';
import { Card } from '../../components/Card';
import { ChoiceField } from '../../components/ChoiceField';
import { Notice } from '../../components/Notice';
import { Table } from '../../components/Table';
import { formatarDia, formatarDinheiro, formatarQuantidade } from '../../formato';

const FORMAS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', total: 'Total' };
const TIPOS = { balcao: 'Balcão', retirada: 'Retirada', entrega: 'Entrega' };
const ORDENS = [{ value: 'unidades', label: 'Maior quantidade' }, { value: 'vendido_centavos', label: 'Maior valor' }] as const;
const NOME = { cell: ({ nome }: { nome: string }) => nome };
const MOTIVO = { header: 'Motivo', cell: ({ motivo }: { motivo: string }) => <span className="wrap-anywhere">{motivo}</span> };
const QUANTIDADE = { header: 'Quantidade', cell: ({ unidades }: { unidades: number }) => `${unidades} un`, numeric: true };
const VENDIDO = { header: 'Vendido', cell: ({ vendido_centavos }: { vendido_centavos: number }) => formatarDinheiro(vendido_centavos), numeric: true };

/** The big numbers of a block. DESIGN.md has no block for them: each one is the `amount-display`, in the letter of `order-total`, so the total of a whole year fits. In a phone it is the letter of a price. */
const Numeros = ({ valores }: { valores: Record<string, string> }) => (
  <dl className="grid gap-md sm:grid-cols-2">
    {Object.entries(valores).map(([nome, valor]) => (
      <div key={nome} className="rounded-md bg-background p-lg">
        <dt className="t-label text-text-muted">{nome}</dt>
        <dd className="text-right t-number sm:t-number-lg">{valor}</dd>
      </div>
    ))}
  </dl>
);

/** A block with one table, which only shows. */
const Lista = <Linha,>({ title, before, children, ...tabela }: { title: string; before?: ReactNode; children?: ReactNode } & Omit<ComponentProps<typeof Table<Linha>>, 'label' | 'onOpen'>) => (
  <Card title={title}>
    {before && <div className="mb-md">{before}</div>}
    <Table label={title} {...tabela} />
    {children && <p className="mt-md text-text-muted">{children}</p>}
  </Card>
);

function OQueSaiu({ produtos, adicionais, tipos, horas }: Relatorio) {
  const [ordem, setOrdem] = useState<(typeof ORDENS)[number]['value']>('unidades');
  const maisCheia = Math.max(...horas.map(({ pedidos }) => pedidos));
  return (
    <>
      <Lista title="Produtos que saíram" empty="Nenhum produto vendido neste período." rows={[...produtos].sort((um, outro) => outro[ordem] - um[ordem])} rowKey={({ produto_id }) => produto_id}
        before={<ChoiceField label="Mostrar primeiro" options={ORDENS} value={ordem} onChange={setOrdem} />} columns={[{ header: 'Produto', ...NOME }, QUANTIDADE, VENDIDO]} />
      <Lista title="Adicionais que saíram" empty="Nenhum adicional vendido neste período." rows={adicionais} rowKey={({ nome }) => nome} columns={[{ header: 'Adicional', ...NOME }, QUANTIDADE, VENDIDO]}>
        O valor dos adicionais está só aqui. Os produtos, os adicionais e as taxas de entrega somam o vendido.
      </Lista>
      <Lista title="Por tipo de pedido" empty="" rows={tipos} rowKey={({ tipo }) => tipo} columns={[{ header: 'Tipo', cell: ({ tipo }) => TIPOS[tipo] }, { header: 'Pedidos', cell: ({ pedidos }) => pedidos, numeric: true }, VENDIDO]} />
      <Lista title="Por hora do dia" empty="" rows={horas} rowKey={({ hora }) => hora}
        columns={[
          { header: 'Hora', cell: ({ hora }) => `${hora}h às ${(hora + 1) % 24}h` },
          { header: 'Pedidos', cell: ({ pedidos }) => <span className="flex items-center gap-md"><Bar value={pedidos} max={maisCheia} className="min-w-queue-bar flex-1 text-text" />{pedidos}</span>, numeric: true },
          VENDIDO,
        ]} />
    </>
  );
}

/** The products left out of the sum, in words: how many and which. */
function escreverSemCusto(nomes: string[]): string | null {
  if (nomes.length === 0) return null;
  const quantos = nomes.length === 1 ? '1 produto sem custo ficou' : `${nomes.length} produtos sem custo ficaram`;
  return `${quantos} fora desta conta: ${new Intl.ListFormat('pt-BR').format(nomes)}. Cadastre o custo em Produtos: ele vale para as vendas seguintes.`;
}

const Ganho = ({ ganho, sem_custo }: Relatorio) => (
  <Card title="Quanto ganhou">
    <div className="grid gap-md">
      {ganho && <Numeros valores={{ 'Vendido dos produtos com custo': formatarDinheiro(ganho.vendido_centavos), 'Custo desses produtos': formatarDinheiro(ganho.custo_centavos), Ganhou: formatarDinheiro(ganho.ganho_centavos) }} />}
      <p className="text-text-muted">{ganho ? 'Ganhou é o vendido menos o custo dos produtos. A taxa de entrega fica fora, porque costuma ir para quem entrega. Salário, aluguel e outras contas da loja também não entram. O adicional não tem custo no cadastro: o valor dele entra inteiro no ganho.' : 'Nenhum produto vendido neste período tinha custo no cadastro.'}</p>
      <Notice tone="warning" message={escreverSemCusto(sem_custo)} />
    </div>
  </Card>
);

/** The whole report. Without a sale, only what can still have happened: money of another day and what was lost. */
export function Contas(contas: Relatorio) {
  const { resumo, recebido, formas, perdas, cancelamentos } = contas;
  const [vendeu, semDinheiro] = [resumo.pedidos > 0, recebido.recebido_centavos === 0 && recebido.devolvido_centavos === 0];
  return (
    <>
      <Card title="Resumo">
        {vendeu
          ? <Numeros valores={{ Vendido: formatarDinheiro(resumo.vendido_centavos), 'Taxas de entrega, já no vendido': formatarDinheiro(resumo.taxas_de_entrega_centavos), Pedidos: String(resumo.pedidos), 'Valor médio por pedido': formatarDinheiro(resumo.medio_centavos), 'Falta receber': formatarDinheiro(resumo.a_receber_centavos), Cancelado: formatarDinheiro(resumo.cancelado_centavos) }} />
          : <p>Nenhuma venda neste período. Escolha outro período para ver os números.</p>}
      </Card>
      <Lista title="Como pagaram" empty="Nenhum dinheiro entrou nem saiu neste período." rows={semDinheiro ? [] : [...formas, { forma: 'total' as const, ...recebido }]} rowKey={({ forma }) => forma}
        columns={[
          { header: 'Forma', cell: ({ forma }) => FORMAS[forma] },
          { header: 'Recebido', cell: ({ recebido_centavos }) => formatarDinheiro(recebido_centavos), numeric: true },
          { header: 'Devolvido', cell: ({ devolvido_centavos }) => formatarDinheiro(devolvido_centavos), numeric: true },
          { header: 'Ficou', cell: ({ ficou_centavos }) => formatarDinheiro(ficou_centavos), numeric: true },
        ]}>
        O vendido e o cancelado contam no dia em que o pedido entrou. O dinheiro conta no dia em que foi recebido ou devolvido. Por isso os números podem ser diferentes.
      </Lista>
      {vendeu && <><OQueSaiu {...contas} /><Ganho {...contas} /></>}
      <Lista title="Perdas do estoque" empty="Nenhuma perda lançada neste período." rows={perdas} rowKey={({ produto_id, motivo }) => `${produto_id} ${motivo}`}
        columns={[{ header: 'Produto', ...NOME }, MOTIVO, { header: 'Quantidade', cell: ({ quantidade, unidade }) => formatarQuantidade(quantidade, unidade), numeric: true }]} />
      <Lista title="Pedidos cancelados" empty="Nenhum pedido cancelado neste período." rows={cancelamentos} rowKey={({ dia, numero }) => `${dia} ${numero}`}
        columns={[
          { header: 'Pedido', cell: ({ dia, numero }) => `Pedido ${numero} de ${formatarDia(dia)}` }, MOTIVO,
          { header: 'Quem cancelou', cell: ({ cancelado_por }) => <span className="wrap-anywhere">{cancelado_por}</span> },
          { header: 'Valor', cell: ({ total_centavos }) => formatarDinheiro(total_centavos), numeric: true },
        ]} />
    </>
  );
}
