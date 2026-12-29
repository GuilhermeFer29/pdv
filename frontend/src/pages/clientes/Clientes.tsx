import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Page } from '../../components/Page';
import { Table } from '../../components/Table';
import { TextField } from '../../components/TextField';
import { formatarTelefone } from '../../formato';
import { contarAchados, useBuscaDeClientes } from './buscaDeClientes';
import { abrirFicha, FICHA_NOVA } from './CamposDoCliente';
import { comecarFicha, comLetras, JanelaDoCliente, useFichaDeCliente } from './JanelaDoCliente';

/** Who buys from the store, found by a piece of the name or of the phone. What is typed stays in this screen only: a client never goes to the address of the page. */
export function Clientes() {
  const { digitado, setDigitado, procurada, respondida, procurando, clientes, tela } = useBuscaDeClientes();
  const ficha = useFichaDeCliente(tela, clientes);

  return (
    <>
      <Page title="Clientes" {...tela.pagina}
        search={<TextField label="Buscar por nome ou telefone" autoComplete="off" maxLength={120} value={digitado} onChange={(evento) => setDigitado(evento.target.value)} />}
        footer={<Button variant="primary" onClick={() => ficha.abrir(FICHA_NOVA)}>Novo cliente</Button>}>
        <Card>
          <h2 className="mb-md t-section"><span role="status">{procurando ? 'Procurando…' : respondida.busca ? contarAchados(clientes.length) : 'Últimos cadastrados'}</span></h2>
          <Table label="Clientes" rows={clientes} rowKey={({ id }) => id} onOpen={(cliente) => ficha.abrir(abrirFicha(cliente))}
            empty={respondida.busca ? 'Confira o que foi digitado ou faça o cadastro agora.' : 'Nenhum cliente no cadastro ainda. Toque em Novo cliente para cadastrar o primeiro.'}
            columns={[
              { header: 'Cliente', cell: ({ nome }) => nome },
              { header: 'Telefone', cell: ({ telefone }) => <span className="t-number">{formatarTelefone(telefone)}</span> },
              { header: 'Endereço', cell: ({ enderecos: [primeiro] }) => <span className="wrap-anywhere">{primeiro ? `${primeiro.logradouro}, ${primeiro.numero}, ${primeiro.bairro}` : 'Sem endereço'}</span> },
            ]} />
          {procurada && !procurando && clientes.length === 0 && <div className="mt-lg"><Button onClick={() => ficha.abrir(comecarFicha(procurada))}>Cadastrar com esse {comLetras(procurada) ? 'nome' : 'telefone'}</Button></div>}
        </Card>
      </Page>
      <JanelaDoCliente ficha={ficha} />
    </>
  );
}
