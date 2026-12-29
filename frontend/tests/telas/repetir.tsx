import { createRoot } from 'react-dom/client';
import { useRepetir } from '../../src/repetir';

const buscar = () => fetch('/api/fila').then((resposta) => resposta.json() as Promise<unknown[]>);

/** A screen like any other that reads again by itself. The browser of the test opens it in place of the site. */
function Tela() {
  const { dados } = useRepetir(buscar, 3000);
  return <p>{dados?.length} pedidos</p>;
}
createRoot(document.body.appendChild(document.createElement('div'))).render(<Tela />);
