import { useCallback, useEffect, useState } from 'react';
import { buscarClientes, MAIS_NA_BUSCA, salvarCliente, type DadosDoCliente } from '../../api/clientes';
import { useCadastro, useFicha } from '../../cadastro';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { FormDialog } from '../../components/FormDialog';
import { Page } from '../../components/Page';
import { Table } from '../../components/Table';
import { TextField } from '../../components/TextField';
import { formatarTelefone } from '../../formato';
import { abrirFicha, CamposDoCliente, conferirCliente, FICHA_NOVA, type FichaDeCliente } from './CamposDoCliente';

/** How long without a key, in milliseconds, until what was typed is searched. */
const PAUSA = 300;

function contarAchados(busca: string, quantos: number) {
  if (!busca) return 'Últimos cadastrados';
  if (quantos >= MAIS_NA_BUSCA) return `Os ${MAIS_NA_BUSCA} mais novos. Digite mais para achar outro.`;
  return quantos === 0 ? 'Ninguém encontrado' : `${quantos} ${quantos === 1 ? 'cliente encontrado' : 'clientes encontrados'}`;
}

/** Who buys from the store, found by a piece of the name or of the phone. What is typed stays in this screen only: a client never goes to the address of the page. */
export function Clientes() {
  const [digitado, setDigitado] = useState('');
  const [busca, setBusca] = useState('');
  const procurada = digitado.trim();
  useEffect(() => {
    const espera = setTimeout(() => setBusca(procurada), PAUSA);
    return () => clearTimeout(espera);
  }, [procurada]);
  const tela = useCadastro(useCallback(async () => ({ busca, clientes: await buscarClientes(busca) }), [busca]));
  const { clientes, ...respondida } = tela.dados ?? { busca: '', clientes: [] };
  const procurando = respondida.busca !== procurada;
  const vazia = clientes.length === 0;

  const ficha = useFicha<FichaDeCliente, DadosDoCliente>(tela, {
    conferir: conferirCliente, salvar: salvarCliente, unico: 'telefone', lista: clientes,
    // Who has that phone is the lost one only if the rest is also what was sent. If not, it was there before, and must stay as it is.
    listar: async (enviado) => (await buscarClientes(enviado.telefone)).filter((cliente) => JSON.stringify(conferirCliente(abrirFicha(cliente)).dados) === JSON.stringify(enviado)),
    contar: (nome, novo) => `Cadastro de ${nome} ${novo ? 'criado' : 'alterado'}.`,
  });
  const comLetras = /\p{L}/u.test(procurada);

  return (
    <>
      <Page title="Clientes" {...tela.pagina}
        search={<TextField label="Buscar por nome ou telefone" autoComplete="off" maxLength={120} value={digitado} onChange={(evento) => setDigitado(evento.target.value)} />}
        footer={<Button variant="primary" onClick={() => ficha.abrir(FICHA_NOVA)}>Novo cliente</Button>}>
        <Card>
          <h2 className="mb-md t-section"><span role="status">{procurando ? 'Procurando…' : contarAchados(respondida.busca, clientes.length)}</span></h2>
          <Table label="Clientes" rows={clientes} rowKey={({ id }) => id} onOpen={(cliente) => ficha.abrir(abrirFicha(cliente))}
            empty={respondida.busca ? 'Confira o que foi digitado ou faça o cadastro agora.' : 'Nenhum cliente no cadastro ainda. Toque em Novo cliente para cadastrar o primeiro.'}
            columns={[
              { header: 'Cliente', cell: ({ nome }) => nome },
              { header: 'Telefone', cell: ({ telefone }) => <span className="t-number">{formatarTelefone(telefone)}</span> },
              { header: 'Endereço', cell: ({ enderecos: [primeiro] }) => <span className="wrap-anywhere">{primeiro ? `${primeiro.logradouro}, ${primeiro.numero}, ${primeiro.bairro}` : 'Sem endereço'}</span> },
            ]} />
          {vazia && procurada && !procurando && <div className="mt-lg"><Button onClick={() => ficha.abrir({ ...FICHA_NOVA, [comLetras ? 'nome' : 'telefone']: procurada })}>Cadastrar com esse {comLetras ? 'nome' : 'telefone'}</Button></div>}
        </Card>
      </Page>
      <FormDialog title={ficha.valores?.id ? 'Editar cliente' : 'Novo cliente'} saveLabel="Salvar cliente" {...ficha.janela}>
        {ficha.valores && <CamposDoCliente valores={ficha.valores} erros={ficha.erros} mudar={ficha.mudar} />}
      </FormDialog>
    </>
  );
}
