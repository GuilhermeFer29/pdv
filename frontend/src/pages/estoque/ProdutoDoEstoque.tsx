import { useCallback, useEffect, useRef } from 'react';
import { verNoEstoque, type Lancamento, type Movimento, type TipoDeLancamento } from '../../api/estoque';
import type { Saldo } from '../../api/produtos';
import { ligar, useCadastro, type Campos, type Erros } from '../../cadastro';
import { Button } from '../../components/Button';
import { StockMeter } from '../../components/StockMeter';
import { TextField } from '../../components/TextField';
import { conferirQuantidade, formatarMomento, formatarQuantidade, lerQuantidade } from '../../formato';

/** What a person writes in the stock: the word of each button and the label of its quantity. */
export const LANCAMENTOS: Record<TipoDeLancamento, { palavra: string; quanto: string }> = {
  entradas: { palavra: 'Entrada', quanto: 'Quanto entrou' },
  perdas: { palavra: 'Perda', quanto: 'Quanto se perdeu' },
  contagens: { palavra: 'Contagem', quanto: 'Quanto tem agora' },
};
const PALAVRAS: Record<Movimento['tipo'], string> = { entrada: 'Entrada', perda: 'Perda', contagem: 'Contagem', venda: 'Venda', cancelamento: 'Venda cancelada' };

/** `tipo` is `null` while the person has not chosen what to do. The quantity is the words of the person until it is saved. */
export type FichaDeLancamento = { id: number; produto: Saldo; tipo: TipoDeLancamento | null; quantidade: string; motivo: string };
export type DadosDoLancamento = Pick<Saldo, 'nome' | 'unidade'> & { tipo: TipoDeLancamento; lancamento: Lancamento };
export const abrirFicha = (produto: Saldo): FichaDeLancamento => ({ id: produto.produto_id, produto, tipo: null, quantidade: '', motivo: '' });

export function conferirLancamento({ produto, tipo, quantidade, motivo }: FichaDeLancamento) {
  const erros: Erros<FichaDeLancamento> = {
    tipo: tipo ? undefined : 'Escolha o que lançar.',
    quantidade: conferirQuantidade(quantidade, 'Digite só o número, como 12 ou 1,250.', { inteira: produto.unidade === 'un', comZero: tipo === 'contagens' }),
    motivo: tipo === 'perdas' && !motivo.trim() ? 'Diga o motivo, como venceu ou caiu no chão.' : undefined,
  };
  const dados: DadosDoLancamento = { nome: produto.nome, unidade: produto.unidade, tipo: tipo ?? 'contagens', lancamento: { produto_id: produto.produto_id, quantidade: lerQuantidade(quantidade) ?? 0, motivo: motivo.trim() } };
  return { erros, dados };
}

/** How the stock will be, before anything is written. */
function prever({ saldo, situacao, unidade }: Saldo, { tipo, lancamento: { quantidade } }: DadosDoLancamento) {
  const escrever = (milesimos: number) => formatarQuantidade(milesimos, unidade);
  const fica = { entradas: saldo + quantidade, perdas: saldo - quantidade, contagens: quantidade }[tipo];
  if (situacao === 'sem_contagem') return `Primeiro lançamento deste produto: fica com ${escrever(fica)}.`;
  const passo = `De ${escrever(saldo)} para ${escrever(fica)}`;
  if (tipo !== 'contagens') return passo;
  const falta = saldo - fica;
  if (falta === 0) return `A contagem bate com o sistema: ${escrever(fica)}.`;
  // In Portuguese it is plural from two on: "falta 1,500 kg", "faltam 2 un".
  return `${passo}. ${falta > 0 ? 'Falta' : 'Sobra'}${Math.abs(falta) < 2000 ? '' : 'm'} ${escrever(Math.abs(falta))}.`;
}

type Props = Campos<FichaDeLancamento> & { dono: boolean; falhou: boolean };

/**
 * What the window of a product shows: how much there is now, the three things that can be written in its stock, one form at a time, and its last movements.
 * It asks the API when it opens and each time an attempt to write fails (`falhou`): what is on the screen may be old, and an entry whose answer was lost may be there.
 * How much there is and how it will be are never shown from an old answer.
 */
export function ProdutoDoEstoque({ dono, falhou, ...campos }: Props) {
  const { valores: { id, produto, tipo }, valores, mudar } = campos;
  const titulo = useRef<HTMLHeadingElement>(null);
  const { dados, recarregar, pagina: { loading, failure } } = useCadastro(useCallback(() => verNoEstoque(id), [id]));
  useEffect(() => { if (falhou) recarregar(); }, [falhou]);
  const conferido = conferirLancamento(valores);
  // Out of the list of the API, the stock of this product was turned off: the attempt to write says so.
  const atual = dados && (dados.atual ?? produto);
  return (
    <>
      {atual && <StockMeter balanceThousandths={atual.saldo} minimumThousandths={atual.estoque_minimo} unit={atual.unidade} status={atual.situacao} />}
      {atual && !tipo && (
        <div className="flex flex-wrap gap-sm">
          {(Object.keys(LANCAMENTOS) as TipoDeLancamento[]).filter((cada) => dono || cada !== 'contagens').map((cada, qual) => <Button key={cada} autoFocus={qual === 0} onClick={() => mudar({ tipo: cada })}>{LANCAMENTOS[cada].palavra}</Button>)}
        </div>
      )}
      {tipo && (
        <div className="grid gap-md">
          <TextField key={tipo} autoFocus label={`${LANCAMENTOS[tipo].quanto} (${produto.unidade})`} inputMode={produto.unidade === 'un' ? 'numeric' : 'decimal'} {...ligar(campos, 'quantidade')} />
          <p role="status" className="t-number whitespace-normal empty:absolute">{atual && !conferido.erros.quantidade && prever(atual, conferido.dados)}</p>
          <TextField label={tipo === 'perdas' ? 'Motivo' : 'Motivo (se quiser)'} maxLength={200} {...ligar(campos, 'motivo')} />
          <div><Button onClick={() => mudar({ tipo: null, quantidade: '', motivo: '' })}>Voltar</Button></div>
        </div>
      )}
      <section className="grid gap-sm rounded-md bg-background p-md">
        <h3 ref={titulo} tabIndex={-1} className="outline-none t-item">Últimos movimentos</h3>
        {loading && <p role="status">Carregando os movimentos…</p>}
        {failure && <p role="alert">Os movimentos não apareceram. {failure.message}</p>}
        {failure && <div><Button onClick={() => { titulo.current?.focus(); failure.onRetry(); }}>Tentar de novo</Button></div>}
        {dados?.movimentos.length === 0 && <p>Nenhum movimento ainda.</p>}
        <ul className="grid gap-md empty:hidden">
          {dados?.movimentos.map((movimento) => (
            <li key={movimento.id} className="grid grid-cols-[1fr_auto] gap-x-md wrap-anywhere">
              <span className="t-item">{PALAVRAS[movimento.tipo]}</span>
              <span className="t-number">{movimento.quantidade > 0 && '+'}{formatarQuantidade(movimento.quantidade, produto.unidade)}</span>
              <span className="col-span-2"><span className="t-number">{formatarMomento(movimento.criado_em)}</span> {movimento.registrado_por}</span>
              {movimento.motivo && <span className="col-span-2">{movimento.motivo}</span>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
