import { useState } from 'react';
import { Card } from '../../components/Card';
import { Sidebar } from '../../components/Sidebar';
import { StockMeter } from '../../components/StockMeter';
import { Table } from '../../components/Table';
import { formatarDinheiro, formatarQuantidade } from '../../formato';

// The screens do not exist yet. "Estoque" goes to the gallery itself, so it is the current item here.
const MENU = [
  { to: '/venda', label: 'Venda', icon: 'venda' },
  { to: '/fila', label: 'Fila', icon: 'fila' },
  { to: '/galeria', label: 'Estoque', icon: 'estoque' },
  { to: '/clientes', label: 'Clientes', icon: 'clientes' },
  { to: '/caixa', label: 'Caixa', icon: 'caixa' },
  { to: '/produtos', label: 'Produtos', icon: 'produtos' },
  { to: '/loja', label: 'Loja', icon: 'loja' },
  { to: '/relatorios', label: 'Relatórios', icon: 'relatorios' },
] as const;
type Produto = { nome: string; preco: number; saldo: number; minimo: number; unidade: string; situacao: 'ok' | 'acabando' | 'esgotado' };
// Above the minimum, far above it, at the minimum, at zero and below zero. The third one has a name of more than one line.
const PRODUTOS: Produto[] = [
  { nome: 'Pão de hambúrguer', preco: 150, saldo: 30000, minimo: 20000, unidade: 'un', situacao: 'ok' },
  { nome: 'Batata palito', preco: 1890, saldo: 100000, minimo: 5000, unidade: 'kg', situacao: 'ok' },
  { nome: 'Queijo muçarela fatiado para lanche, peça inteira de quatro quilos, da marca que o fornecedor de quinta-feira entrega', preco: 123456, saldo: 2000, minimo: 2000, unidade: 'kg', situacao: 'acabando' },
  { nome: 'Guardanapo', preco: 490, saldo: 0, minimo: 10000, unidade: 'un', situacao: 'esgotado' },
  { nome: 'Bacon em fatias', preco: 5200, saldo: -1250, minimo: 3000, unidade: 'kg', situacao: 'esgotado' },
];

/** Sidebar with its icons, Table and StockMeter in every state. Every touch is written down, so a test sees what each touch does. */
export function PecasDeCadastro() {
  const [toques, setToques] = useState<string[]>([]);
  const anotar = (toque: string) => setToques((antes) => [...antes, toque]);
  return (
    <div className="flex items-start gap-xl">
      <Card title="Menu"><Sidebar storeName="Lanchonete da Praça" items={MENU} onSignOut={() => anotar('sair')} /></Card>
      <div className="grid min-w-0 flex-1 gap-xl">
        <Card title="Tabela e medidor de estoque">
          <Table
            label="Produtos"
            columns={[
              { header: 'Produto', cell: ({ nome }) => nome },
              { header: 'Preço', cell: ({ preco }) => formatarDinheiro(preco), numeric: true },
              { header: 'Mínimo', cell: ({ minimo, unidade }) => formatarQuantidade(minimo, unidade), numeric: true },
              { header: 'Saldo', cell: ({ saldo, minimo, unidade, situacao }) => <StockMeter balanceThousandths={saldo} minimumThousandths={minimo} unit={unidade} status={situacao} /> },
            ]}
            rows={PRODUTOS} rowKey={({ nome }) => nome} onOpen={({ nome }) => anotar(`${nome} aberto`)}
            empty="Nenhum produto cadastrado."
          />
        </Card>
        <Card title="Tabela vazia">
          <Table label="Clientes" columns={[{ header: 'Cliente', cell: (nome: string) => nome }]} rows={[]} rowKey={(nome) => nome} onOpen={anotar} empty="Nenhum cliente cadastrado. O primeiro aparece aqui depois de um pedido para entrega." />
        </Card>
        <p className="t-label text-text-muted">Toques nas peças de cadastro: {toques.join(', ') || 'nenhum'}</p>
      </div>
    </div>
  );
}
