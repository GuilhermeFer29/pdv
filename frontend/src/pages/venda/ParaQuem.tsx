import { useCallback, useState, type ChangeEvent } from 'react';
import { listarPedidosDoCliente, type Cliente, type PedidoDoCliente } from '../../api/clientes';
import { useCadastro } from '../../cadastro';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { TextField } from '../../components/TextField';
import { formatarTelefone } from '../../formato';
import { escreverEndereco, lerTaxa, type Venda } from '../../venda';
import { contarAchados, type BuscaDeClientes } from '../clientes/buscaDeClientes';
import { comLetras } from '../clientes/JanelaDoCliente';
import { Escolhas } from './JanelaDoItem';

const [GRATIS, SEM_TAXA] = ['Grátis', '0,00'];
type DoCliente = { travado: boolean; onChoose: (cliente: Cliente | null) => void; onRepeat: (pedido: PedidoDoCliente) => void };

/** Who was chosen in the register. The last order is already here when the button is touched, and it comes back only once: a second touch would ask for everything twice. `travado`: the order was already sent, and does not change. */
function ClienteEscolhido({ cliente, travado, onChoose, onRepeat }: DoCliente & { cliente: Cliente }) {
  const [repetido, setRepetido] = useState(false);
  const { dados, atualizar, pagina: { failure } } = useCadastro(useCallback(() => listarPedidosDoCliente(cliente.id), [cliente.id]));
  const ultimo = dados?.[0];
  return (
    <>
      <div className="flex items-center gap-md">
        <p className="min-w-0 flex-1"><span className="line-clamp-1 t-item wrap-anywhere">{cliente.nome}</span><span className="t-number">{formatarTelefone(cliente.telefone)}</span></p>
        <Button name="cliente" aria-label="Trocar cliente" onClick={() => onChoose(null)}>Trocar</Button>
      </div>
      {failure
        ? <Button onClick={() => void atualizar()}>Buscar o último pedido de novo</Button>
        : <Button disabled={!ultimo || repetido} onClick={() => { onRepeat(ultimo!); setRepetido(!travado); }}>{repetido ? 'Último pedido repetido' : dados && !ultimo ? 'Nenhum pedido para repetir' : 'Repetir último pedido'}</Button>}
    </>
  );
}

type Props = DoCliente & { venda: Venda; busca: BuscaDeClientes; sugerindo: boolean; onChange: (parte: Partial<Venda>) => void; onAddress: () => void };

/** Who the order is for. A client of the register is looked for in the three types and takes the place of the name. At the counter nothing is required, who comes to pick it up is called by the name, and a delivery needs the client, the address and its value, even if it is free. While there are suggestions (`sugerindo`), they take the place of the rest. */
export function ParaQuem({ venda, busca, sugerindo, onChange, onAddress, ...doCliente }: Props) {
  const { tipo, cliente, endereco } = venda;
  const escrever = (name: 'nome' | 'mesa' | 'taxa') => ({ name, autoComplete: 'off', value: venda[name], onChange: ({ target }: ChangeEvent<HTMLInputElement>) => onChange({ [name]: target.value }) });
  return (
    <>
      {cliente ? <ClienteEscolhido key={cliente.id} cliente={cliente} {...doCliente} />
        : <TextField label={tipo === 'entrega' ? 'Cliente' : 'Cliente (opcional)'} name="cliente" placeholder="Telefone ou nome (F4)" autoComplete="off" maxLength={120} value={busca.digitado} onChange={(evento) => busca.digitar(evento.target.value)} />}
      {!sugerindo && tipo !== 'entrega' && (
        <div className="grid auto-cols-fr grid-flow-col gap-sm empty:hidden">
          {!cliente && <TextField label={tipo === 'balcao' ? 'Nome (opcional)' : 'Nome de quem vem buscar'} maxLength={120} {...escrever('nome')} />}
          {tipo === 'balcao' && <TextField label="Mesa (opcional)" maxLength={20} {...escrever('mesa')} />}
        </div>
      )}
      {!sugerindo && tipo === 'entrega' && (
        <>
          {cliente && (
            <div className="flex items-center gap-md">
              <p className="line-clamp-3 min-w-0 flex-1 t-label wrap-anywhere">{endereco ? escreverEndereco(endereco) : 'Nenhum endereço escolhido.'}</p>
              <Button aria-label={`${endereco ? 'Trocar' : 'Escolher'} endereço`} onClick={onAddress}>{endereco ? 'Trocar' : 'Escolher'}</Button>
            </div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-sm">
            <TextField label="Taxa de entrega" inputMode="decimal" maxLength={12} {...escrever('taxa')} />
            <Escolhas titulo="Ou sem taxa" opcoes={[{ nome: GRATIS }]} marcadas={lerTaxa(venda) === 0 ? [GRATIS] : []} onChange={({ length }) => onChange({ taxa: length ? SEM_TAXA : '' })} />
          </div>
        </>
      )}
    </>
  );
}

/** Who has what was typed, in the place of the items of the order while someone is looked for. The button below them registers who is not there. */
export function Sugestoes({ busca: { procurada, procurando, clientes, tela: { pagina: { failure } } }, onChoose, onNew }: { busca: BuscaDeClientes; onChoose: (cliente: Cliente) => void; onNew: () => void }) {
  return (
    <section aria-label="Clientes" className="flex flex-1 flex-col gap-sm overflow-hidden pb-lg">
      <p role="status" className="px-lg t-label text-text-muted empty:absolute">{failure ? '' : procurando ? 'Procurando…' : contarAchados(clientes.length)}</p>
      {failure && <div className="px-lg"><Notice tone="failure" message={failure.message} action={{ label: 'Tentar de novo', onClick: failure.onRetry }} /></div>}
      <ul className="min-h-queue-bar flex-1 overflow-y-auto px-lg pb-sm">
        {clientes.map((cliente) => (
          <li key={cliente.id}>
            <button type="button" onClick={() => onChoose(cliente)} className="grid min-h-touch-lg w-full content-center border-b border-border bg-surface py-sm text-left wrap-anywhere active:bg-highlight">
              <span className="t-item">{cliente.nome}</span>
              <span className="t-number">{formatarTelefone(cliente.telefone)}</span>
              {cliente.enderecos[0] && <span className="line-clamp-1 t-label text-text-muted">{escreverEndereco(cliente.enderecos[0])}</span>}
            </button>
          </li>
        ))}
      </ul>
      <div className="grid px-lg"><Button onClick={onNew}>Cadastrar com esse {comLetras(procurada) ? 'nome' : 'telefone'}</Button></div>
    </section>
  );
}
