import { useState } from 'react';
import type { Endereco } from '../../api/clientes';
import { FormDialog } from '../../components/FormDialog';
import { useRascunho } from '../../rascunho';
import { escreverEndereco } from '../../venda';
import { CamposDoEndereco, conferirEndereco, ENDERECO_NOVO } from '../clientes/CamposDoCliente';

type Props = { open: boolean; doCadastro: readonly Endereco[]; escolhido: Endereco | null; onChoose: (endereco: Endereco) => void; onClose: () => void };

/** Where the order goes: one touch in an address of the register, or another one, written for today only, which does not go to the register. One that was already written comes back to be corrected. */
export function JanelaDoEndereco({ open, doCadastro, escolhido, onChoose, onClose }: Props) {
  const [escrito, escrever] = useState<Endereco | null>(null);
  const [tentativas, setTentativas] = useState(0);
  useRascunho('endereco', () => escrito, escrever);
  const valores = escrito ?? (escolhido && !doCadastro.includes(escolhido) ? escolhido : ENDERECO_NOVO);
  const erros = conferirEndereco(valores);
  const terminar = (fim: () => void) => { escrever(null); setTentativas(0); fim(); };
  const usarEscrito = () => (Object.values(erros).some(Boolean) ? setTentativas(tentativas + 1) : terminar(() => onChoose(valores)));
  return (
    <FormDialog title="Endereço da entrega" saveLabel="Usar este endereço" open={open} changed={escrito !== null} attempts={tentativas} sending={false} error={null} onSave={usarEscrito} onClose={() => terminar(onClose)}>
      {doCadastro.map((cada, qual) => (
        <button key={qual} type="button" onClick={() => terminar(() => onChoose(cada))} className="min-h-touch-lg rounded-md border border-field-border bg-surface px-md py-sm text-left t-item wrap-anywhere active:bg-highlight">{escreverEndereco(cada)}</button>
      ))}
      <fieldset className="grid min-w-0 gap-md rounded-md border border-border p-md">
        <legend className="px-xs t-label">{doCadastro.length ? 'Outro endereço, só para hoje' : 'Endereço, só para hoje'}</legend>
        <CamposDoEndereco valores={valores} erros={tentativas ? erros : {}} mudar={(parte) => escrever({ ...valores, ...parte })} />
      </fieldset>
    </FormDialog>
  );
}
