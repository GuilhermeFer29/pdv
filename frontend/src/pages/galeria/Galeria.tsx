import { PecasBase } from './PecasBase';
import { PecasDeCadastro } from './PecasDeCadastro';
import { PecasDeFormulario } from './PecasDeFormulario';
import { PecasDePagamento } from './PecasDePagamento';
import { PecasDeVenda } from './PecasDeVenda';

/** Every piece of DESIGN.md in every state. Development only: the screen tests read it. Each group of pieces has its own file. */
export function Galeria() {
  return (
    <main className="grid gap-xl p-xl">
      <h1 className="t-title">Galeria de peças</h1>
      <PecasBase />
      <PecasDeVenda />
      <PecasDePagamento />
      <PecasDeCadastro />
      <PecasDeFormulario />
    </main>
  );
}
