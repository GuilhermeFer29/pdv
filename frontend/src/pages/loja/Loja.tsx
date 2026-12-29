import { trocarMinhaSenha } from '../../api/acesso';
import { lerSessao } from '../../api/cliente';
import { criarPessoa, criarSenha, desativarPessoa, lerNumeroDeQuemEntrou, listarPessoas, reativarPessoa, salvarLoja, verLojaInteira, type Loja as DadosDaLoja, type NovaPessoa, type Pessoa } from '../../api/loja';
import { useCadastro, useFicha } from '../../cadastro';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { FormDialog } from '../../components/FormDialog';
import { Page } from '../../components/Page';
import { Table } from '../../components/Table';
import { useSessao } from '../../sessao';
import { Backup } from './Backup';
import { CamposDaLoja, CamposDaPessoa, conferirLoja, conferirPessoa, PERFIS, PESSOA_NOVA, type FichaDaLoja, type FichaDePessoa } from './CamposDaLoja';
import { CamposDaSenha, conferirSenha, type FichaDaSenha } from './CamposDaSenha';
import { JanelaDaPessoa, type FichaDeAcesso } from './JanelaDaPessoa';

/** The name of the store, when an order is late, the last copy of the data and who enters the system. Only the owner comes here. */
export function Loja() {
  const { sessao, entrar } = useSessao();
  const eu = lerNumeroDeQuemEntrou(sessao?.token ?? '');
  const tela = useCadastro(verLojaInteira);
  const { loja, pessoas, backup } = tela.dados ?? { loja: { nome: '', minutos_atraso: 0 }, pessoas: [], backup: null };

  const daLoja = useFicha<FichaDaLoja, DadosDaLoja>(tela, {
    conferir: conferirLoja, lista: [], listar: async () => [],
    salvar: async (dados) => {
      const [{ nome }, guardada] = [await salvarLoja(dados), lerSessao()];
      // The menu reads the name in the session. Whoever left while it was being saved stays out.
      if (guardada) entrar({ ...guardada, loja: nome });
    },
    contar: () => 'Dados da loja alterados.', rascunho: 'loja',
  });
  const nova = useFicha<FichaDePessoa, NovaPessoa>(tela, {
    conferir: conferirPessoa, unico: 'email', lista: pessoas, rascunho: 'pessoa', segredo: 'senha',
    // The API does not change a person. So the lost one only counts as saved if nothing changed since; otherwise the API says that the e-mail is taken.
    listar: async (enviada, agora) => (JSON.stringify(enviada) === JSON.stringify(agora) ? (await listarPessoas()).filter(({ email }) => email === enviada.email) : []),
    salvar: async (dados, id) => id ?? criarPessoa(dados),
    contar: (nome) => `Acesso de ${nome} criado. Passe o e-mail e a senha para essa pessoa.`,
  });
  const acesso = useFicha<FichaDeAcesso, Pessoa>(tela, {
    conferir: ({ pessoa }) => ({ erros: {}, dados: pessoa }), lista: pessoas, listar: listarPessoas,
    salvar: ({ id, ativo }) => (ativo ? desativarPessoa(id) : reativarPessoa(id)),
    contar: (nome, _, { ativo }) => (ativo ? `${nome} não entra mais no sistema.` : `${nome} pode entrar de novo no sistema.`),
  });
  const senha = useFicha<FichaDaSenha, FichaDaSenha>(tela, {
    conferir: conferirSenha, lista: pessoas, listar: listarPessoas,
    acharCampo: (frase) => (frase.startsWith('A senha atual') ? 'atual' : undefined),
    salvar: async ({ id, minha, atual, senha }) => {
      if (!minha) return criarSenha(id, senha);
      const nova = await trocarMinhaSenha(atual, senha);
      // Whoever left while it was being saved, or gave place to someone else in another tab, is not brought back.
      if (lerSessao()?.token === sessao?.token) entrar(nova);
    },
    duvidar: ({ minha }) => `Não dá para saber se a senha foi trocada, porque a resposta não chegou. Salve de novo${minha ? '. Se o sistema pedir para entrar, use a senha nova.' : ': vale a última que você salvar.'}`,
    contar: (nome, _, { minha }) => (minha ? 'A sua senha foi trocada. Nos outros aparelhos, entre de novo com ela.' : `Senha nova de ${nome} criada. Passe a senha para essa pessoa.`),
  });
  /** One window never opens over another: the one of the person closes first, and gives the focus back to the row, where it returns when the one of the password closes. */
  const abrirSenha = ({ id, nome }: Pessoa) => {
    acesso.janela.onClose();
    senha.abrir({ id, nome, minha: id === eu, atual: '', senha: '' });
  };

  return (
    <>
      <Page title="Loja" {...tela.pagina} footer={<Button variant="primary" onClick={() => nova.abrir(PESSOA_NOVA)}>Nova pessoa</Button>}>
        <Card title="Dados da loja">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <p className="min-w-0 wrap-anywhere"><strong className="t-item">{loja.nome}</strong><br />Um pedido conta como atrasado a partir de {loja.minutos_atraso} {loja.minutos_atraso === 1 ? 'minuto' : 'minutos'}.</p>
            <Button onClick={() => daLoja.abrir({ id: 1, nome: loja.nome, minutos: String(loja.minutos_atraso) })}>Editar loja</Button>
          </div>
        </Card>
        <Backup backup={backup} />
        <Card title="Quem entra no sistema">
          <Table label="Pessoas" empty="" rows={pessoas} rowKey={({ id }) => id} onOpen={(pessoa) => acesso.abrir({ id: pessoa.id, pessoa, certeza: false })}
            columns={[
              { header: 'Pessoa', cell: ({ id, nome }) => <span className="inline-flex flex-wrap items-center gap-sm">{nome}{id === eu && <Badge tone="neutral">Você</Badge>}</span> },
              { header: 'E-mail', cell: ({ email }) => <span className="wrap-anywhere">{email}</span> },
              { header: 'Perfil', cell: ({ perfil }) => PERFIS[perfil].nome },
              { header: 'Acesso', cell: ({ ativo }) => <Badge tone={ativo ? 'ok' : 'neutral'}>{ativo ? 'Ativo' : 'Desativado'}</Badge> },
            ]} />
        </Card>
      </Page>
      <FormDialog title="Dados da loja" saveLabel="Salvar loja" {...daLoja.janela}>
        {daLoja.valores && <CamposDaLoja valores={daLoja.valores} erros={daLoja.erros} mudar={daLoja.mudar} />}
      </FormDialog>
      <FormDialog title="Nova pessoa" saveLabel="Salvar pessoa" {...nova.janela}>
        {nova.valores && <CamposDaPessoa valores={nova.valores} erros={nova.erros} mudar={nova.mudar} />}
      </FormDialog>
      <JanelaDaPessoa {...acesso} euMesmo={acesso.valores?.id === eu} onPassword={abrirSenha} />
      <FormDialog title={senha.valores?.minha ? 'Trocar a minha senha' : `Senha nova de ${senha.valores?.nome}`} saveLabel="Salvar senha" {...senha.janela}>
        {senha.valores && <CamposDaSenha valores={senha.valores} erros={senha.erros} mudar={senha.mudar} />}
      </FormDialog>
    </>
  );
}
