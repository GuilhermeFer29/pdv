import { useState, type ReactNode } from 'react';
import { ligar, type Campos, type Erros } from '../../cadastro';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';

const [MENOR_SENHA, MAIOR_SENHA] = [8, 128]; // the limits of the API

export const conferirTamanho = (senha: string) => (senha.length < MENOR_SENHA ? `A senha precisa de pelo menos ${MENOR_SENHA} letras ou números.` : undefined);

/** A password that is being chosen, which can be seen before it is saved, and what to do with it. */
export function SenhaEscolhida<Valores extends { senha: string }>({ label, children, ...campos }: Campos<Valores> & { label: string; children: ReactNode }) {
  const [visivel, setVisivel] = useState(false);
  return (
    <div className="grid gap-sm">
      {/* "new-password" keeps the browser from filling the password of the owner here. */}
      <TextField label={label} maxLength={MAIOR_SENHA} {...ligar(campos, 'senha')} type={visivel ? 'text' : 'password'} autoComplete="new-password" />
      <div><Button onClick={() => setVisivel(!visivel)}>{visivel ? 'Esconder senha' : 'Mostrar senha'}</Button></div>
      <p className="text-text-muted">{children}</p>
    </div>
  );
}

/** A new password for someone of the store or, with the current one (`atual`), for the owner who is in (`minha`). */
export type FichaDaSenha = { id: number; nome: string; minha: boolean; atual: string; senha: string };

export function conferirSenha(ficha: FichaDaSenha) {
  const erros: Erros<FichaDaSenha> = { atual: ficha.minha && !ficha.atual ? 'Digite a sua senha atual.' : undefined, senha: conferirTamanho(ficha.senha) };
  return { erros, dados: ficha };
}

export function CamposDaSenha(campos: Campos<FichaDaSenha>) {
  const { minha } = campos.valores;
  return (
    <>
      {minha && <TextField label="Senha atual" maxLength={MAIOR_SENHA} {...ligar(campos, 'atual')} type="password" autoComplete="current-password" />}
      <SenhaEscolhida label="Senha nova" {...campos}>
        {minha ? 'Nos outros aparelhos em que você entrou, vai ser preciso entrar de novo.' : 'Anote a senha para passar à pessoa. Onde ela já estiver dentro do sistema, vai precisar entrar de novo.'}
      </SenhaEscolhida>
    </>
  );
}
