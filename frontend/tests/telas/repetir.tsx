import { createRoot } from 'react-dom/client';
import { verFila } from '../../src/api/cozinha';
import { useRepetir } from '../../src/repetir';

/** A screen like any other that reads again by itself. The browser of the test opens it in place of the site. */
function Tela() {
  const { dados, semRespostaDesde } = useRepetir(verFila, 3000);
  return <p>{dados?.length} pedidos{semRespostaDesde !== null && ', sem resposta'}</p>;
}
createRoot(document.body.appendChild(document.createElement('div'))).render(<Tela />);
