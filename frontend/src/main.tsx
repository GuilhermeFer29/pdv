import './identificador';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Banner } from './components/Banner';
import { AVISO, DEMONSTRACAO } from './demonstracao';
import './styles/app.css';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    {DEMONSTRACAO && <Banner>{AVISO}</Banner>}
    <App />
  </StrictMode>,
);
