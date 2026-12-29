import { createBrowserRouter, Navigate, Route, RouterProvider, Routes, useLocation } from 'react-router-dom';
import { Entrar, levarAEntrar } from './pages/Entrar';
import { Galeria } from './pages/galeria/Galeria';
import { EnderecoQueNaoExiste, Inicio, Moldura, Tela } from './pages/Inicio';
import { ProvedorDeSessao, useSessao } from './sessao';
import { TELAS } from './telas';
import { ProvedorDeVenda } from './vendaAberta';

/** The screens inside it are only for who is in. Anyone else goes to /entrar, which brings them back, except who left by the button. */
function ComSessao() {
  const { sessao, saiu } = useSessao();
  const lugar = useLocation();
  return sessao ? <Moldura /> : <Navigate to={saiu ? '/entrar' : levarAEntrar(lugar)} replace />;
}

function Site() {
  return (
    <ProvedorDeSessao>
      <ProvedorDeVenda>
        <Routes>
          {import.meta.env.DEV && <Route path="/galeria" element={<Galeria />} />}
          <Route path="/entrar" element={<Entrar />} />
          <Route element={<ComSessao />}>
            <Route path="/" element={<Inicio />} />
            {TELAS.map(({ to }) => <Route key={to} path={to} element={<Tela to={to} />} />)}
            <Route path="*" element={<EnderecoQueNaoExiste />} />
          </Route>
        </Routes>
      </ProvedorDeVenda>
    </ProvedorDeSessao>
  );
}

/** This kind of router is the one that lets a window hold the back button while it asks (LeaveGuard). */
const caminhos = createBrowserRouter([{ path: '*', element: <Site />, errorElement: <p role="alert">Esta tela parou de funcionar. Recarregue a página para continuar.</p> }]);
export const App = () => <RouterProvider router={caminhos} />;
