import { useState } from 'react';
import { Card } from '../../components/Card';
import { CategoryTab } from '../../components/CategoryTab';
import { OrderLine } from '../../components/OrderLine';
import { ProductTile } from '../../components/ProductTile';
import { QueueCard } from '../../components/QueueCard';
import { SegmentedControl } from '../../components/SegmentedControl';

const TIPOS = [{ value: 'balcao', label: 'Balcão' }, { value: 'retirada', label: 'Retirada' }, { value: 'entrega', label: 'Entrega' }] as const;
const CATEGORIAS = ['Mais vendidos', 'Lanches', 'Bebidas'] as const;
// With stock, running low, sold out and, in the last one, a name too long for the two lines next to a badge.
const PRODUTOS = [
  { name: 'X-bacon', priceCents: 2200 },
  { name: 'X-frango com catupiry', priceCents: 2400, stock: 'low' },
  { name: 'Suco de laranja 400 ml', priceCents: 1100, stock: 'out' },
  { name: 'Combo (2) X-salada, batata frita média e refrigerante lata', priceCents: 3900, stock: 'low' },
] as const;
const LINHAS = [{ quantityThousandths: 2000, name: 'X-bacon', note: 'sem cebola', totalCents: 4400 }, { quantityThousandths: 1000, name: 'Refrigerante lata', totalCents: 700 }];
const FILA = [
  { number: 45, label: 'Balcão', minutes: 11, status: 'ready' },
  { number: 42, label: 'Retirada', minutes: 19, status: 'late' },
  { number: 46, label: 'Ana Souza', minutes: 8, status: 'preparing' },
  { number: 47, label: 'Maria Aparecida dos Santos Oliveira', minutes: 3, status: 'preparing' },
] as const;

/** SegmentedControl, CategoryTab, ProductTile, OrderLine and QueueCard in every state. Every touch is written down, so a test sees what each touch does. */
export function PecasDeVenda() {
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]['value']>('balcao');
  const [categoria, setCategoria] = useState<string>(CATEGORIAS[0]);
  const [toques, setToques] = useState<string[]>([]);
  const anotar = (toque: string) => setToques((antes) => [...antes, toque]);
  return (
    <>
      <Card title="Tipo de pedido e categorias">
        <div className="grid justify-items-start gap-lg">
          <SegmentedControl label="Tipo de pedido" options={TIPOS} value={tipo} onChange={setTipo} />
          <div role="radiogroup" aria-label="Categorias" className="flex gap-sm">
            {CATEGORIAS.map((nome) => <CategoryTab key={nome} name="categoria" label={nome} active={nome === categoria} onSelect={() => setCategoria(nome)} />)}
          </div>
        </div>
      </Card>
      <Card title="Blocos de produto">
        <div className="grid grid-cols-5 gap-md">
          {PRODUTOS.map((produto) => <ProductTile key={produto.name} {...produto} onAdd={() => anotar(`${produto.name} adicionado`)} onSoldOutTouch={() => anotar(`${produto.name} esgotado`)} />)}
        </div>
      </Card>
      <Card title="Linhas do pedido">
        <div className="w-order-panel">
          {LINHAS.map((linha) => <OrderLine key={linha.name} {...linha} onOpen={() => anotar(`linha de ${linha.name} aberta`)} />)}
        </div>
      </Card>
      <Card title="Cartões da fila">
        <div className="flex flex-wrap gap-md">
          {FILA.map((pedido) => <QueueCard key={pedido.number} {...pedido} onOpen={() => anotar(`pedido ${pedido.number} aberto`)} />)}
        </div>
      </Card>
      <p className="t-label text-text-muted">Toques nas peças de venda: {toques.join(', ') || 'nenhum'}</p>
    </>
  );
}
