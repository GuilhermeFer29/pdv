import { useState, type SubmitEvent } from 'react';
import { Navigate, useSearchParams, type Location } from 'react-router-dom';
import { abrirSessao } from '../api/acesso';
import { ErroDaApi } from '../api/cliente';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { TextField } from '../components/TextField';
import { DEMONSTRACAO } from '../demonstracao';
import { useSessao } from '../sessao';
import { VerComo } from './VerComo';

/** The address of this screen for someone who wanted to go somewhere else: it carries that place, with its slashes readable. */
export function levarAEntrar({ pathname, search, hash }: Location): string {
  const destino = `${pathname}${search}${hash}`;
  return destino === '/' ? '/entrar' : `/entrar?voltar=${encodeURIComponent(destino).replaceAll('%2F', '/')}`;
}

/** Where to go after entering. Anyone can write a link with `voltar`, so only a place of this site is followed; "//name" would be another site. */
function lerDestino(voltar: string | null): string {
  try {
    const { origin, pathname, search, hash } = new URL(voltar ?? '/', window.location.origin);
    return origin === window.location.origin && !pathname.startsWith('//') ? `${pathname}${search}${hash}` : '/';
  } catch {
    return '/';
  }
}

export function Entrar() {
  const { sessao, terminou, entrar } = useSessao();
  const [parametros] = useSearchParams();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<{ email?: string; senha?: string; geral?: string } | null>(null);
  if (sessao) return <Navigate to={lerDestino(parametros.get('voltar'))} replace />;
  if (DEMONSTRACAO) return <VerComo />;

  const enviar = async (evento: SubmitEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (enviando) return;
    // The password is read from its field only now: it is never kept in the state of the page.
    const formulario = evento.currentTarget;
    const { email, senha } = formulario.elements as unknown as Record<'email' | 'senha', HTMLInputElement>;
    const recusar = (campo: HTMLInputElement, frase: string) => {
      setErro({ [campo.name]: frase });
      campo.focus();
    };
    if (!email.value) return recusar(email, 'Digite o e-mail.');
    if (!senha.value) return recusar(senha, 'Digite a senha.');
    setErro(null);
    setEnviando(true);
    try {
      const nova = await abrirSessao(email.value, senha.value);
      // The form leaves the page when someone enters in another tab. If that person has left since, an answer to the old form would bring in who no longer asks.
      if (formulario.isConnected) entrar(nova);
    } catch (falha) {
      if (!(falha instanceof ErroDaApi)) throw falha;
      if (falha.status !== 401) return setErro({ geral: falha.message });
      senha.value = '';
      recusar(senha, falha.message);
    } finally {
      setEnviando(false);
    }
  };

  // The reason for being here gives way to what happened after it.
  const aviso = terminou && !enviando && !erro ? 'Sua sessão terminou. Entre de novo.' : undefined;
  return (
    <main className="flex min-h-full items-center justify-center p-lg">
      <div className="w-order-panel max-w-full">
        <Card>
          <h1 className="mb-xl t-title">PDV Balcão</h1>
          <form noValidate onSubmit={enviar} className="grid gap-lg">
            {aviso && <p role="alert" className="rounded-md bg-highlight p-md">{aviso}</p>}
            <TextField label="E-mail" name="email" type="email" autoComplete="username" spellCheck={false} required autoFocus error={erro?.email} />
            <TextField label="Senha" name="senha" type="password" autoComplete="current-password" required error={erro?.senha} />
            {erro?.geral && <p role="alert" className="rounded-md bg-danger-soft p-md text-on-danger-soft">{erro.geral}</p>}
            {/* Not `disabled`: that would take the focus from whoever uses the keyboard. */}
            <Button type="submit" variant="primary" aria-disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</Button>
          </form>
          <p className="mt-lg text-text-muted">Esqueceu a senha? Peça uma nova ao dono da loja.</p>
        </Card>
      </div>
    </main>
  );
}
