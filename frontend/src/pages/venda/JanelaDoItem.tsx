import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { TextField } from '../../components/TextField';
import { formatarDinheiro } from '../../formato';
import { valorDaLinha, type Linha } from '../../venda';

/** Buttons that turn choices on and off. The chosen one is pine and has the mark, as in ChoiceField. The choices stay in the order of the product, so two equal lines are always written the same way. */
export function Escolhas({ titulo, opcoes, marcadas, onChange }: { titulo: string; opcoes: { nome: string; preco_centavos?: number }[]; marcadas: string[]; onChange: (marcadas: string[]) => void }) {
  if (!opcoes.length) return null;
  return (
    <fieldset className="min-w-0">
      <legend className="pb-xs t-label">{titulo}</legend>
      <div className="flex flex-wrap gap-sm">
        {opcoes.map(({ nome, preco_centavos }) => {
          const marcada = marcadas.includes(nome);
          return (
            <button key={nome} type="button" aria-pressed={marcada} onClick={() => onChange(opcoes.map((cada) => cada.nome).filter((cada) => (cada === nome ? !marcada : marcadas.includes(cada))))}
              className={`flex min-h-touch items-center gap-sm rounded-md border px-md py-sm text-left t-button wrap-anywhere ${marcada ? 'border-text bg-text text-surface' : 'border-field-border bg-surface text-text active:bg-highlight'}`}>
              <span aria-hidden="true" className="grid size-lg shrink-0 place-items-center rounded-sm border border-current">{marcada && <span className="size-sm bg-current" />}</span>
              {nome}{preco_centavos !== undefined && <span className="t-number">{formatarDinheiro(preco_centavos)}</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

type Props = { linha?: Linha; acabou: boolean; onChange: (parte: Partial<Linha>) => void; onRemove: () => void; onClose: () => void };

/** One line of the order: how many, what to take out, what to add and what was asked. Everything is already in the order as it is touched, so closing it in any way loses nothing. `acabou`: the stock has no other unit. */
export function JanelaDoItem({ linha, acabou, onChange, onRemove, onClose }: Props) {
  return (
    <Dialog title={linha?.produto.nome ?? ''} open={linha !== undefined} onClose={onClose} actions={<><Button variant="danger" onClick={onRemove}>Remover do pedido</Button><Button variant="primary" onClick={onClose}>Voltar ao pedido</Button></>}>
      {linha && (
        <>
          <div className="flex items-center gap-md">
            <Button aria-label="Uma unidade a menos" disabled={linha.unidades === 1} onClick={() => onChange({ unidades: linha.unidades - 1 })}>−</Button>
            <span role="status" className="min-w-touch text-center t-number-lg">{linha.unidades}</span>
            <Button aria-label="Uma unidade a mais" disabled={acabou} onClick={() => onChange({ unidades: linha.unidades + 1 })}>+</Button>
            <span className="ml-auto t-number">{formatarDinheiro(valorDaLinha(linha))}</span>
          </div>
          {acabou && <p className="t-label text-text-muted">O estoque não tem mais nenhuma unidade.</p>}
          <Escolhas titulo="Tirar" opcoes={linha.produto.remocoes.map((nome) => ({ nome }))} marcadas={linha.remocoes} onChange={(remocoes) => onChange({ remocoes })} />
          <Escolhas titulo="Adicionais" opcoes={linha.produto.adicionais} marcadas={linha.adicionais} onChange={(adicionais) => onChange({ adicionais })} />
          <TextField label="Observação" autoComplete="off" maxLength={140} value={linha.observacao} onChange={(evento) => onChange({ observacao: evento.target.value })} />
        </>
      )}
    </Dialog>
  );
}
