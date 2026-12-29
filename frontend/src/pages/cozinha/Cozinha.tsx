import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { focarTitulo } from '../../cadastro';
import { Button } from '../../components/Button';
import { formatarEspera, formatarHora } from '../../formato';
import { useSessao } from '../../sessao';
import { useSom, useTelaAcesa } from './aparelho';
import { CartaoDoPedido } from './CartaoDoPedido';
import { useCartoes } from './cartoes';

const SOM = { ligado: 'Som ligado', desligado: 'Som desligado', impossivel: 'Este aparelho não toca som' };
const LISTA = new Intl.ListFormat('pt-BR');
const contar = (quantos: number) => `${quantos} ${quantos === 1 ? 'pedido' : 'pedidos'}`;

/** The time now, second by second. Only the piece that shows it is drawn again. */
function useAgora() {
  const [agora, setAgora] = useState(Date.now);
  useEffect(() => { const relogio = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(relogio); }, []);
  return agora;
}
const Hora = () => <span className="t-number-lg">{formatarHora(useAgora())}</span>;

/** A screen reader hears once that the connection is lost, and not each second of it. */
function SemConexao({ desde }: { desde: number }) {
  const agora = useAgora();
  const segundos = Math.floor((agora - desde) / 1000);
  return (
    <div className="bg-kitchen-late px-lg py-md t-kitchen-item text-on-kitchen-ready">
      <p role="alert">Sem conexão com o sistema.</p>
      <p>A tela está parada há {segundos < 60 ? `${segundos} s` : formatarEspera(new Date(desde).toISOString(), agora)}. Pedidos novos não aparecem até a conexão voltar.</p>
    </div>
  );
}

/** The screen of who is at the grill, in the dark palette. For who only cooks it takes the place of the menu too, so it has the name of the store and "Sair". */
export function Cozinha() {
  const { sessao, sair } = useSessao();
  const semMenu = sessao?.perfil === 'cozinha';
  const { cartoes, chegaram, semRespostaDesde, carregando, vazia, ...acoes } = useCartoes();
  const { som, tocar, ligar } = useSom();
  const [embaixo, setEmbaixo] = useState(0);
  const lista = useRef<HTMLDivElement>(null);
  const medir = () => {
    const fim = lista.current!.getBoundingClientRect().bottom + 1; // a fraction of a pixel does not hide a card
    setEmbaixo([...lista.current!.querySelectorAll('article')].filter((cartao) => cartao.getBoundingClientRect().bottom > fim).length);
  };
  useTelaAcesa();
  useEffect(() => { if (chegaram.length) tocar(); }, [chegaram, tocar]);
  useLayoutEffect(medir); // at each reading too, so a window that changed size is measured again
  useEffect(() => { if (document.activeElement === document.body) focarTitulo(); }, [cartoes.length]); // the card that had the focus is gone
  return (
    <section className="kitchen flex h-full flex-col bg-kitchen-background text-kitchen-text">
      <header className="flex flex-wrap items-center gap-lg p-lg t-kitchen-note">
        <h1 tabIndex={-1} className="grid min-h-touch items-center t-kitchen-item outline-none">Cozinha</h1>
        <p className="min-w-0 flex-1 truncate text-kitchen-muted">{semMenu && sessao.loja}</p>
        <p>{contar(cartoes.filter(({ passo }) => passo === 'preparar').length)}, <Hora /></p>
        <p role="status">{SOM[som]}</p>
        {som === 'desligado' && <Button variant="kitchen" onClick={() => { focarTitulo(); void ligar(); }}>Ligar som</Button>}
        {semMenu && <Button variant="kitchen" onClick={sair}>Sair</Button>}
      </header>
      <p role="status" className="sr-only">{chegaram.length > 0 && `${chegaram.length === 1 ? 'Chegou o pedido' : 'Chegaram os pedidos'} ${LISTA.format(chegaram.map(String))}`}</p>
      <div ref={lista} onScroll={medir} className="relative min-h-0 flex-1 overflow-y-auto px-lg pb-lg">
        {(carregando || vazia) && <p role="status" className="grid h-full place-items-center text-center t-kitchen-item">{carregando ? 'Carregando…' : 'Nenhum pedido para preparar. O próximo aparece aqui.'}</p>}
        <ul aria-label="Pedidos para preparar" className="grid min-h-full gap-lg empty:hidden sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {cartoes.map((cartao) => <li key={cartao.pedido.id} className="flex"><CartaoDoPedido cartao={cartao} {...acoes} /></li>)}
        </ul>
      </div>
      {embaixo > 0 && <p className="border-t border-kitchen-border p-sm text-center t-kitchen-note">Mais {contar(embaixo)} embaixo</p>}
      {semRespostaDesde !== null && <SemConexao desde={semRespostaDesde} />}
    </section>
  );
}
