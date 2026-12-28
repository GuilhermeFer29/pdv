import { Button } from '../components/Button';
import { useSessao } from '../sessao';

/** For now, only who is in and the way out. The screens of the system take this place. */
export function Inicio() {
  const { sessao, sair } = useSessao();
  return (
    <main className="grid justify-items-start gap-lg p-xl">
      <h1 className="t-title wrap-anywhere">{sessao?.loja}</h1>
      <p className="wrap-anywhere">{sessao?.nome}</p>
      <Button onClick={sair}>Sair</Button>
    </main>
  );
}
