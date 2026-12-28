import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Entrar } from './pages/Entrar';
import { Galeria } from './pages/galeria/Galeria';
import { Inicio } from './pages/Inicio';
import { ProvedorDeSessao, useSessao } from './sessao';

/** The screens inside it are only for who is in. Anyone else goes to /entrar. */
function ComSessao() {
  const { sessao } = useSessao();
  return sessao ? <Outlet /> : <Navigate to="/entrar" replace />;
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
