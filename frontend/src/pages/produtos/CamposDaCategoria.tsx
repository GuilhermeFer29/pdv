import type { Categoria } from '../../api/produtos';
import type { Erros } from '../../cadastro';
import { ChoiceField } from '../../components/ChoiceField';
import { TextField } from '../../components/TextField';

export type FichaDeCategoria = Omit<Categoria, 'id' | 'controla_estoque'> & { id: number | null; controla_estoque: boolean | null };

export function conferirCategoria({ nome, ordem, controla_estoque }: FichaDeCategoria) {
  const erros: Erros<FichaDeCategoria> = {
    nome: nome.trim() ? undefined : 'Digite o nome.',
    controla_estoque: controla_estoque === null ? 'Escolha sim ou não.' : undefined,
  };
  return { erros, dados: { nome: nome.trim(), ordem, controla_estoque: controla_estoque === true } };
}

/** A yes or no in words. `null` is no choice yet. */
export function SimOuNao({ label, value, sim = 'Sim', nao = 'Não', onChange, error }: { label: string; value: boolean | null; sim?: string; nao?: string; onChange: (value: boolean) => void; error?: string }) {
  return <ChoiceField label={label} options={[{ value: 1, label: sim }, { value: 0, label: nao }]} value={value === null ? null : Number(value)} onChange={(escolhido) => onChange(escolhido === 1)} error={error} />;
}

type Props = { valores: FichaDeCategoria; erros: Erros<FichaDeCategoria>; mudar: (parte: Partial<FichaDeCategoria>) => void };

export function CamposDaCategoria({ valores, erros, mudar }: Props) {
  return (
    <>
      <TextField label="Nome" autoComplete="off" maxLength={60} value={valores.nome} onChange={(evento) => mudar({ nome: evento.target.value })} error={erros.nome} />
      <SimOuNao label="Controlar o estoque desta categoria?" value={valores.controla_estoque} onChange={(controla_estoque) => mudar({ controla_estoque })} error={erros.controla_estoque} />
      <p className="text-text-muted">Com controle, a tela mostra quanto tem e avisa quando está acabando, como nas bebidas. Sem controle, vende sem contar, como um lanche feito na hora.</p>
    </>
  );
}
