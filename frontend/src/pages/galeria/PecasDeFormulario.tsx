import { useState } from 'react';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { CategoryTabs } from '../../components/CategoryTabs';
import { ChoiceField } from '../../components/ChoiceField';
import { Notice } from '../../components/Notice';
import { Page } from '../../components/Page';
import { TextField } from '../../components/TextField';

const CATEGORIAS = ['Lanches', 'Bebidas', 'Porções', 'Pizzas', 'Sobremesas', 'Sucos naturais', 'Cafés', 'Salgados', 'Pratos do dia', 'Saladas', 'Molhos', 'Combos', 'Sorvetes', 'Doces', 'Descartáveis'].map((nome, i) => ({ id: i + 1, nome }));
const AVISOS = [
  { nome: 'sucesso', tone: 'success', message: 'Coca-Cola lata cadastrada.' },
  { nome: 'atenção', tone: 'warning', message: 'Pão de hambúrguer está sem preço.' },
  { nome: 'falha', tone: 'failure', message: 'O produto não foi salvo. Toque em Salvar de novo.' },
] as const;

/** ChoiceField, CategoryTabs, Notice and Page. An error, a failure and a page without its data come after a touch, as in a real screen. */
export function PecasDeFormulario() {
  const [perfil, setPerfil] = useState<string | null>(null);
  const [salvou, setSalvou] = useState(false);
  const [categorias, setCategorias] = useState(CATEGORIAS);
  const [produto, setProduto] = useState<number | null>(1);
  const [controla, setControla] = useState<string | null>('sim');
  const [filtro, setFiltro] = useState<number | null>(null);
  const [daVenda, setDaVenda] = useState<number | null>(CATEGORIAS.length);
  const [avisos, setAvisos] = useState<string[]>(['sucesso', 'atenção']);
  const [tentativas, setTentativas] = useState(0);
  const [dados, setDados] = useState<'carregando' | 'falha' | 'prontos'>('carregando');
  const [cadastrado, setCadastrado] = useState<string | null>(null);
  const [naoSalvou, setNaoSalvou] = useState(false);
  const semDados = { message: 'Os produtos não vieram. Veja se a internet está funcionando.', onRetry: () => setDados('carregando') };
  return (
    <>
      <Card title="Campos de escolha">
        <div className="grid justify-items-start gap-lg">
          <ChoiceField label="Perfil do usuário" options={[{ value: 'dono', label: 'Dono' }, { value: 'atendente', label: 'Atendente' }]} value={perfil} onChange={setPerfil} error={salvou && !perfil ? 'Escolha o perfil do usuário.' : undefined} />
          <Button onClick={() => setSalvou(true)}>Salvar usuário</Button>
          <ChoiceField label="Categoria do produto" options={CATEGORIAS.map(({ id, nome }) => ({ value: id, label: nome }))} value={produto} onChange={setProduto} />
        </div>
      </Card>
      <Card title="Linha de categorias">
        <div className="grid gap-xl">
          <CategoryTabs label="Filtrar por categoria" first="Todas" categories={categorias} value={filtro} onChange={setFiltro} />
          <CategoryTabs label="Filtrar a venda por categoria" first="Mais vendidos" categories={categorias} value={daVenda} onChange={setDaVenda} />
          <div className="flex gap-sm"><Button onClick={() => setCategorias([])}>As categorias não vieram</Button><Button onClick={() => setCategorias([...CATEGORIAS, { id: 16, nome: 'Novidades' }])}>Chegou uma categoria nova</Button></div>
        </div>
      </Card>
      <Card title="Avisos">
        <div className="grid gap-md">
          {AVISOS.map(({ nome, tone, message }) => <Notice key={nome} tone={tone} message={avisos.includes(nome) ? message : null} onClose={() => setAvisos(avisos.filter((aberto) => aberto !== nome))} action={tone === 'failure' ? { label: 'Tentar de novo', onClick: () => setTentativas(tentativas + 1) } : undefined} />)}
          <div className="flex gap-sm">{AVISOS.map(({ nome }) => <Button key={nome} onClick={() => setAvisos([...avisos, nome])}>Mostrar {nome}</Button>)}</div>
          <p className="t-label text-text-muted">Vezes em que se tentou de novo: {tentativas}</p>
        </div>
      </Card>
      <Card title="Página">
        <div className="grid gap-lg">
          <div className="h-order-panel border border-border bg-background">
            <Page title="Nova categoria" actions={<Button>Ver produtos</Button>} footer={<Button variant="primary" onClick={() => setNaoSalvou(true)}>Salvar categoria</Button>} notice={naoSalvou ? { tone: 'failure', message: 'A categoria não foi salva. Toque em Salvar de novo.', onClose: () => setNaoSalvou(false) } : null}>
              <TextField label="Nome da categoria" />
              <TextField label="Ordem na lista" />
              <ChoiceField label="Controlar o estoque desta categoria?" options={[{ value: 'sim', label: 'Sim' }, { value: 'nao', label: 'Não' }]} value={controla} onChange={setControla} />
            </Page>
          </div>
          <div className="border border-border bg-background">
            <Page title="Produtos" actions={<Button>Novo produto</Button>} footer={<Button variant="primary">Imprimir lista</Button>} notice={cadastrado ? { tone: 'success', message: cadastrado, onClose: () => setCadastrado(null) } : null} loading={dados === 'carregando'} failure={dados === 'falha' ? semDados : undefined}>
              <CategoryTabs label="Filtrar os produtos" first="Todas" categories={categorias} value={filtro} onChange={setFiltro} />
              <p>Nenhum produto cadastrado. Toque em Novo produto.</p>
            </Page>
          </div>
          <div className="flex gap-sm">
            <Button onClick={() => setDados('falha')}>Os dados não vieram</Button>
            <Button onClick={() => setDados('prontos')}>Os dados chegaram</Button>
            <Button onClick={() => { setCadastrado('Esfirra de carne cadastrada.'); setDados('carregando'); }}>Cadastrar e buscar de novo</Button>
          </div>
        </div>
      </Card>
    </>
  );
}
