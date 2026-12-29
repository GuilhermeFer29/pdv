import { useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import { listarPedidosDoCliente, type Cliente, type DadosDoCliente, type Endereco } from '../../api/clientes';
import { ligar, useCadastro, type Campos, type Erros } from '../../cadastro';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';
import { formatarDinheiro, formatarTelefone, lerTelefone } from '../../formato';

const MAIS_ENDERECOS = 5; // the limit of the API
export const ENDERECO_NOVO: Endereco = { logradouro: '', numero: '', bairro: '', complemento: '', referencia: '' };

/** The client as it is typed: the phone is the words of the person until it is saved. */
export type FichaDeCliente = DadosDoCliente & { id: number | null };
export const FICHA_NOVA: FichaDeCliente = { id: null, nome: '', telefone: '', observacao: '', enderecos: [] };
export const abrirFicha = (cliente: Cliente): FichaDeCliente => ({ ...cliente, telefone: formatarTelefone(cliente.telefone) });

const exigir = (texto: string, frase: string) => (texto.trim() ? undefined : frase);
export const conferirEndereco = ({ logradouro, numero, bairro }: Endereco): Erros<Endereco> => ({ logradouro: exigir(logradouro, 'Digite a rua.'), numero: exigir(numero, 'Digite o número, ou s/n.'), bairro: exigir(bairro, 'Digite o bairro.') });

export const apararEndereco = ({ logradouro, numero, bairro, complemento, referencia }: Endereco): Endereco => ({ logradouro: logradouro.trim(), numero: numero.trim(), bairro: bairro.trim(), complemento: complemento.trim(), referencia: referencia.trim() });

export function conferirCliente({ nome, telefone, observacao, enderecos }: FichaDeCliente) {
  const lido = lerTelefone(telefone);
  const erros: Erros<FichaDeCliente> = {
    nome: exigir(nome, 'Digite o nome.'),
    telefone: lido ? undefined : 'Digite o telefone com DDD, como (43) 99999-0000.',
    enderecos: enderecos.some((endereco) => Object.values(conferirEndereco(endereco)).some(Boolean)) ? 'Falta algo num endereço.' : undefined, // each address writes its own sentences
  };
  const dados: DadosDoCliente = {
    nome: nome.trim(), telefone: lido ?? '', observacao: observacao.trim(), enderecos: enderecos.map(apararEndereco),
  };
  return { erros, dados };
}

/** What this client asked for lately, inside the window. If it does not come, the record can still be changed. */
function UltimosPedidos({ clienteId }: { clienteId: number }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const { dados, pagina: { loading, failure } } = useCadastro(useCallback(() => listarPedidosDoCliente(clienteId), [clienteId]));
  return (
    <section className="grid gap-sm rounded-md bg-background p-md">
      <h3 ref={titulo} tabIndex={-1} className="outline-none t-item">Últimos pedidos</h3>
      {loading && <p role="status">Carregando os pedidos…</p>}
      {failure && <p role="alert">Os pedidos não apareceram. {failure.message}</p>}
      {failure && <div><Button onClick={() => { titulo.current?.focus(); failure.onRetry(); }}>Tentar de novo</Button></div>}
      {dados?.length === 0 && <p>Nenhum pedido ainda.</p>}
      <ul className="grid gap-md empty:hidden">
        {dados?.map(({ id, dia, itens, total_centavos }) => (
          <li key={id} className="grid grid-cols-[1fr_auto] gap-x-md">
            <span className="t-number">{dia.split('-').reverse().join('/')}</span>
            <span className="row-start-2 min-w-0 wrap-anywhere">{itens.map(({ nome, unidades }) => `${unidades} ${nome}`).join(', ')}</span>
            <span className="row-start-2 t-number">{formatarDinheiro(total_centavos)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CamposDoEndereco(campos: Campos<Endereco>) {
  return (
    <>
      <TextField label="Rua" maxLength={120} {...ligar(campos, 'logradouro')} />
      <div className="grid grid-cols-2 items-start gap-md">
        <TextField label="Número" maxLength={10} {...ligar(campos, 'numero')} />
        <TextField label="Bairro" maxLength={60} {...ligar(campos, 'bairro')} />
      </div>
      <TextField label="Complemento" maxLength={60} {...ligar(campos, 'complemento')} />
      <TextField label="Referência" maxLength={120} {...ligar(campos, 'referencia')} />
    </>
  );
}

export function CamposDoCliente(campos: Campos<FichaDeCliente>) {
  const { valores: { id, enderecos }, erros, mudar } = campos;
  const lugar = useRef<HTMLDivElement>(null);
  // What had the focus may go away with its address, so the focus goes to what comes next as soon as it is drawn.
  const trocar = (novos: Endereco[], foco: string) => {
    flushSync(() => mudar({ enderecos: novos }));
    lugar.current?.querySelector<HTMLElement>(foco)?.focus();
  };
  return (
    <>
      <TextField label="Nome" maxLength={120} {...ligar(campos, 'nome')} />
      {/* No `maxLength`: it would cut a number pasted with the country and the marks of WhatsApp. */}
      <TextField label="Telefone com DDD" inputMode="tel" {...ligar(campos, 'telefone')} />
      <TextField label="Observação" maxLength={300} {...ligar(campos, 'observacao')} />
      <div ref={lugar} className="grid gap-md">
        {enderecos.map((endereco, qual) => (
          <fieldset key={qual} className="grid min-w-0 gap-md rounded-md border border-border p-md">
            <legend className="px-xs t-label">Endereço {qual + 1}</legend>
            <CamposDoEndereco valores={endereco} erros={erros.enderecos ? conferirEndereco(endereco) : {}} mudar={(parte) => mudar({ enderecos: enderecos.map((cada) => (cada === endereco ? { ...cada, ...parte } : cada)) })} />
            <div><Button aria-label={`Tirar endereço ${qual + 1}`} onClick={() => trocar(enderecos.filter((cada) => cada !== endereco), '[name="por"]')}>Tirar endereço</Button></div>
          </fieldset>
        ))}
        <div className="flex flex-wrap items-center gap-md">
          <Button name="por" disabled={enderecos.length >= MAIS_ENDERECOS} onClick={() => trocar([...enderecos, { ...ENDERECO_NOVO }], 'fieldset:last-of-type input')}>Pôr endereço</Button>
          {enderecos.length >= MAIS_ENDERECOS && <p>Cabem até {MAIS_ENDERECOS} endereços.</p>}
        </div>
      </div>
      {id !== null && <UltimosPedidos clienteId={id} />}
    </>
  );
}
