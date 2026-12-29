import { useState } from 'react';
import { verComo, type Perfil } from '../api/acesso';
import { lerFalha } from '../cadastro';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { useSessao } from '../sessao';

const PERFIS: readonly Perfil[] = ['dono', 'atendente', 'cozinha'];

/** The way in of the demonstration, in the place of the e-mail and the password, which nobody has: so no visitor types a real one either. No button is green, because none of the three is the right one. */
export function VerComo() {
  const { terminou, entrar } = useSessao();
  const [enviando, setEnviando] = useState<Perfil | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const tocar = (perfil: Perfil) => {
    if (enviando) return;
    setErro(null);
    setEnviando(perfil);
    verComo(perfil).then(entrar, (causa) => { setEnviando(null); setErro(lerFalha(causa).message); });
  };
  return (
    <main className="flex min-h-full items-center justify-center p-lg">
      <div className="w-order-panel max-w-full">
        <Card>
          <h1 className="t-title">PDV Balcão</h1>
          <p className="mt-sm mb-xl text-text-muted">Uma lanchonete inventada, para você mexer à vontade. Escolha por onde começar: não precisa de senha.</p>
          <div className="grid gap-md">
            {terminou && !enviando && !erro && <p role="alert" className="rounded-md bg-highlight p-md">Sua sessão terminou. Escolha de novo por onde entrar.</p>}
            {PERFIS.map((perfil) => <Button key={perfil} variant="option" aria-disabled={enviando !== null} onClick={() => tocar(perfil)}>{enviando === perfil ? 'Entrando…' : `Ver como ${perfil}`}</Button>)}
            {erro && <p role="alert" className="rounded-md bg-danger-soft p-md text-on-danger-soft">{erro}</p>}
          </div>
        </Card>
      </div>
    </main>
  );
}
