import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { focarTitulo } from '../cadastro';
import { Button } from '../components/Button';
import { Page } from '../components/Page';
import { Sidebar } from '../components/Sidebar';
import { useSessao } from '../sessao';
import { TELAS } from '../telas';

const useTelas = () => {
  const { sessao } = useSessao();
  return TELAS.filter(({ perfis }) => sessao && perfis.includes(sessao.perfil));
};

/** The frame of every screen: the menu, with the screens that this person uses, and the screen itself, whose title takes the focus when it opens. For who only cooks, the kitchen takes the place of the menu too; any other address keeps it, because it is the way back. */
export function Moldura() {
  const { sessao, sair } = useSessao();
  const { pathname } = useLocation();
  const telas = useTelas();
  const soCozinha = useMatch('/cozinha') && sessao?.perfil === 'cozinha';
  useEffect(focarTitulo, [pathname]);
  return (
    <div className="flex h-full">
      {!soCozinha && <Sidebar storeName={sessao?.loja ?? ''} items={telas} onSignOut={sair} />}
      <main className="min-w-0 flex-1"><Outlet /></main>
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
