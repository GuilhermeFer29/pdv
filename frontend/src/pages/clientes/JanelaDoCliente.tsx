import { buscarClientes, salvarCliente, type Cliente, type DadosDoCliente } from '../../api/clientes';
import { useFicha, type useCadastro } from '../../cadastro';
import { FormDialog } from '../../components/FormDialog';
import { abrirFicha, CamposDoCliente, conferirCliente, FICHA_NOVA, type FichaDeCliente } from './CamposDoCliente';

/** The record of a client being written, in the screen of clients or in the sale. `lista` is who is on the screen, and `aoSalvar` receives who was saved, as the API answered. */
export function useFichaDeCliente(tela: Pick<ReturnType<typeof useCadastro>, 'atualizar' | 'recarregar' | 'avisar'>, lista: readonly Cliente[], aoSalvar?: (cliente: Cliente) => void) {
  return useFicha<FichaDeCliente, DadosDoCliente>(tela, {
    conferir: conferirCliente, salvar: (dados, id) => salvarCliente(dados, id).then(aoSalvar), unico: 'telefone', lista,
    // Who has that phone is the lost one only if the rest is also what was sent. If not, it was there before, and must stay as it is.
    listar: async (enviado) => (await buscarClientes(enviado.telefone)).filter((cliente) => JSON.stringify(conferirCliente(abrirFicha(cliente)).dados) === JSON.stringify(enviado)),
    contar: (nome, novo) => `Cadastro de ${nome} ${novo ? 'criado' : 'alterado'}.`,
  });
}

/** The record of who was not found, with what was typed in the search already in its place: letters are a name, and digits, a phone. */
export const comecarFicha = (procurada: string): FichaDeCliente => ({ ...FICHA_NOVA, [comLetras(procurada) ? 'nome' : 'telefone']: procurada });
export const comLetras = (texto: string) => /\p{L}/u.test(texto);

export function JanelaDoCliente({ ficha: { valores, erros, mudar, janela } }: { ficha: ReturnType<typeof useFichaDeCliente> }) {
  return (
    <FormDialog title={valores?.id ? 'Editar cliente' : 'Novo cliente'} saveLabel="Salvar cliente" {...janela}>
      {valores && <CamposDoCliente valores={valores} erros={erros} mudar={mudar} />}
    </FormDialog>
  );
}
