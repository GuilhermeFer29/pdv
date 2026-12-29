import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { lerPendente } from '../api/caixa';
import { focarTitulo } from '../cadastro';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Page } from '../components/Page';
import { Sidebar } from '../components/Sidebar';
import { useSessao } from '../sessao';
import { TELAS } from '../telas';
import { lerRegistrado } from '../venda';
import { useVenda } from '../vendaAberta';
import { dizerDuvida } from './caixa/JanelaDeMovimento';

const useTelas = () => {
  const { sessao } = useSessao();
  return TELAS.filter(({ perfis }) => sessao && perfis.includes(sessao.perfil));
};

/** Money of the drawer that was sent and has no answer yet: whoever leaves forgets it. */
const dizerSemResposta = () => {
  const enviado = lerPendente('sangria') ?? lerPendente('suprimento');
  return enviado && `${dizerDuvida(enviado)} Se você sair, este aparelho esquece o que foi enviado. Para saber, abra o Caixa e toque em Tentar de novo antes de sair.`;
};

/** The frame of every screen: the menu, with the screens that this person uses, and the screen itself, whose title takes the focus when it opens. For who only cooks, the kitchen takes the place of the menu too; any other address keeps it, because it is the way back. Who leaves the system with an order on its way, or that was not paid, or with money of the drawer that has no answer, reads first what comes of it, until there is nothing to say. */
export function Moldura() {
  const { sessao, sair } = useSessao();
  const { pathname } = useLocation();
  const telas = useTelas();
  const soCozinha = useMatch('/cozinha') && sessao?.perfil === 'cozinha';
  const { venda, enviando, interrompida } = useVenda();
  const [saindo, perguntar] = useState(false);
  const registrado = lerRegistrado(venda);
  const daVenda = enviando && !interrompida ? 'O pedido ainda está sendo enviado. Se você sair agora, o resultado aparece quando você entrar de novo neste aparelho.'
    : registrado ? `O pedido ${registrado.numero} já foi para a cozinha, e o pagamento não foi confirmado. Se você sair, ele fica no Caixa, nos pedidos a receber.`
    : (interrompida ?? venda).envio === 'sem resposta' ? 'O último pedido foi enviado, e a resposta não chegou. Se ele entrou, fica no Caixa, nos pedidos a receber.' : null;
  const pendente = daVenda ?? dizerSemResposta();
  useEffect(focarTitulo, [pathname]);
  return (
    <div className="flex h-full">
      {!soCozinha && <Sidebar storeName={sessao?.loja ?? ''} items={telas} onSignOut={() => (daVenda ?? dizerSemResposta() ? perguntar(true) : sair())} />}
      <main className="min-w-0 flex-1"><Outlet /></main>
      <Dialog title="Sair do sistema" open={saindo && pendente !== null} onClose={() => perguntar(false)} actions={<><Button onClick={() => perguntar(false)}>Continuar aqui</Button><Button variant="danger" onClick={sair}>Sair mesmo assim</Button></>}>
        <p>{pendente}</p>
      </Dialog>
    </div>
  );
}

/** The address of the site itself: the first screen of who is in, or, while there is none, a word about it. */
export function Inicio() {
  const { sessao } = useSessao();
  const [primeira] = useTelas();
  if (primeira) return <Navigate to={primeira.to} replace />;
  return <Page title={`Olá, ${sessao?.nome}`}><p>As telas do seu perfil ainda não ficaram prontas. Quando ficarem, elas aparecem no menu ao lado.</p></Page>;
}

/** A screen of the list, for who uses it. The others read whose it is, and nothing of it is mounted, so nothing is asked to the API. */
export function Tela({ to }: { to: string }) {
  const tela = useTelas().find((cada) => cada.to === to);
  const donos = TELAS.find((cada) => cada.to === to)?.perfis.join(' e do ');
  return tela?.tela ?? <Page title={`Esta tela é do ${donos}`}><p>O seu perfil não usa esta tela. Se precisar de algo que está nela, fale com o dono da loja.</p></Page>;
}

export function EnderecoQueNaoExiste() {
  const irPara = useNavigate();
  return (
    <Page title="Este endereço não existe">
      <p>Confira o que foi digitado ou volte para o começo.</p>
      <div><Button variant="primary" onClick={() => irPara('/')}>Voltar para o começo</Button></div>
    </Page>
  );
}
