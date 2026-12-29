import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Entrar, levarAEntrar } from './pages/Entrar';
import { Galeria } from './pages/galeria/Galeria';
import { Inicio } from './pages/Inicio';
import { ProvedorDeSessao, useSessao } from './sessao';

/** The screens inside it are only for who is in. Anyone else goes to /entrar, which brings them back. */
function ComSessao() {
  const { sessao } = useSessao();
  const lugar = useLocation();
  return sessao ? <Outlet /> : <Navigate to={levarAEntrar(lugar)} replace />;
}

export function App() {
  return (
    <BrowserRouter>
      <ProvedorDeSessao>
        <Routes>
          {import.meta.env.DEV && <Route path="/galeria" element={<Galeria />} />}
          <Route path="/entrar" element={<Entrar />} />
          <Route element={<ComSessao />}>
            <Route path="*" element={<Inicio />} />
          </Route>
        </Routes>
      </ProvedorDeSessao>
    </BrowserRouter>
  );
}
