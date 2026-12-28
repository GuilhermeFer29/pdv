import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Galeria } from './pages/galeria/Galeria';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {import.meta.env.DEV && <Route path="/galeria" element={<Galeria />} />}
        <Route path="*" element={<p className="p-xl t-title">PDV Balcão</p>} />
      </Routes>
    </BrowserRouter>
  );
}
