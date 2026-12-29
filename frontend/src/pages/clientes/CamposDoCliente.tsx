import { useRef } from 'react';
import { flushSync } from 'react-dom';
import type { Cliente, DadosDoCliente, Endereco } from '../../api/clientes';
import { ligar, type Campos, type Erros } from '../../cadastro';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';
import { formatarTelefone, lerTelefone } from '../../formato';
import { UltimosPedidos } from './UltimosPedidos';

// The limit of the API.
const MAIS_ENDERECOS = 5;
const ENDERECO_NOVO: Endereco = { logradouro: '', numero: '', bairro: '', complemento: '', referencia: '' };

/** The client as it is typed: the phone is the words of the person until it is saved. */
export type FichaDeCliente = DadosDoCliente & { id: number | null };
export const FICHA_NOVA: FichaDeCliente = { id: null, nome: '', telefone: '', observacao: '', enderecos: [] };
export const abrirFicha = (cliente: Cliente): FichaDeCliente => ({ ...cliente, telefone: formatarTelefone(cliente.telefone) });

const exigir = (texto: string, frase: string) => (texto.trim() ? undefined : frase);
const conferirEndereco = ({ logradouro, numero, bairro }: Endereco): Erros<Endereco> => ({ logradouro: exigir(logradouro, 'Digite a rua.'), numero: exigir(numero, 'Digite o número, ou s/n.'), bairro: exigir(bairro, 'Digite o bairro.') });

export function conferirCliente({ nome, telefone, observacao, enderecos }: FichaDeCliente) {
  const lido = lerTelefone(telefone);
  const erros: Erros<FichaDeCliente> = {
    nome: exigir(nome, 'Digite o nome.'),
    telefone: lido ? undefined : 'Digite o telefone com DDD, como (43) 99999-0000.',
    // Each address writes its own sentences.
    enderecos: enderecos.some((endereco) => Object.values(conferirEndereco(endereco)).some(Boolean)) ? 'Falta algo num endereço.' : undefined,
  };
  const dados: DadosDoCliente = {
    nome: nome.trim(), telefone: lido ?? '', observacao: observacao.trim(),
    enderecos: enderecos.map((endereco) => ({ logradouro: endereco.logradouro.trim(), numero: endereco.numero.trim(), bairro: endereco.bairro.trim(), complemento: endereco.complemento.trim(), referencia: endereco.referencia.trim() })),
  };
  return { erros, dados };
}

export function CamposDoCliente(campos: Campos<FichaDeCliente>) {
  const { valores: { id, enderecos }, erros, mudar } = campos;
  const lugar = useRef<HTMLDivElement>(null);
  const doEndereco = (endereco: Endereco, campo: keyof Endereco) => ligar({
    valores: endereco, erros: erros.enderecos ? conferirEndereco(endereco) : {}, mudar: (parte) => mudar({ enderecos: enderecos.map((cada) => (cada === endereco ? { ...cada, ...parte } : cada)) }),
  }, campo);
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
            <TextField label="Rua" maxLength={120} {...doEndereco(endereco, 'logradouro')} />
            <div className="grid grid-cols-2 items-start gap-md">
              <TextField label="Número" maxLength={10} {...doEndereco(endereco, 'numero')} />
              <TextField label="Bairro" maxLength={60} {...doEndereco(endereco, 'bairro')} />
            </div>
            <TextField label="Complemento" maxLength={60} {...doEndereco(endereco, 'complemento')} />
            <TextField label="Referência" maxLength={120} {...doEndereco(endereco, 'referencia')} />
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
