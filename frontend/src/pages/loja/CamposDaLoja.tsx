import { useState } from 'react';
import type { Perfil } from '../../api/acesso';
import type { Loja, NovaPessoa } from '../../api/loja';
import { ligar, type Campos, type Erros } from '../../cadastro';
import { Button } from '../../components/Button';
import { ChoiceField } from '../../components/ChoiceField';
import { TextField } from '../../components/TextField';

/** Each profile in words, and what it can do. */
export const PERFIS: Record<Perfil, { nome: string; faz: string }> = {
  dono: { nome: 'Dono', faz: 'faz tudo, inclusive mudar preços, a loja e as pessoas.' },
  atendente: { nome: 'Atendente', faz: 'vende e cuida dos clientes. Não muda preços nem pessoas.' },
  cozinha: { nome: 'Cozinha', faz: 'vê os pedidos e avisa quando ficam prontos.' },
};
const ESCOLHAS = (Object.keys(PERFIS) as Perfil[]).map((value) => ({ value, label: PERFIS[value].nome }));
// The limits of the API.
const [MAIS_MINUTOS, MENOR_NOME, MENOR_SENHA] = [240, 2, 8];
// The API has the last word about an e-mail: this one catches what was left half typed.
const EMAIL = /^[\w%+-]+(\.[\w%+-]+)*@[\w-]+(\.[\w-]+)+$/;

/** The minutes are the words of the person until they are saved. The API has only one store, so any number does for `id`: it exists. */
export type FichaDaLoja = { id: number; nome: string; minutos: string };

export function conferirLoja({ nome, minutos }: FichaDaLoja) {
  const lidos = /^\d{1,3}$/.test(minutos.trim()) ? Number(minutos) : 0;
  const erros: Erros<FichaDaLoja> = {
    nome: nome.trim().length < MENOR_NOME ? `Digite o nome da loja, com pelo menos ${MENOR_NOME} letras.` : undefined,
    minutos: lidos < 1 || lidos > MAIS_MINUTOS ? `Digite um número de 1 a ${MAIS_MINUTOS}.` : undefined,
  };
  return { erros, dados: { nome: nome.trim(), minutos_atraso: lidos } satisfies Loja };
}

export function CamposDaLoja(campos: Campos<FichaDaLoja>) {
  return (
    <>
      <TextField label="Nome da loja" maxLength={120} {...ligar(campos, 'nome')} />
      <TextField label="Minutos para contar como atrasado" inputMode="numeric" {...ligar(campos, 'minutos')} />
    </>
  );
}

/** `null` is a profile not chosen yet. */
export type FichaDePessoa = Omit<NovaPessoa, 'perfil'> & { id: null; perfil: Perfil | null };
export const PESSOA_NOVA: FichaDePessoa = { id: null, nome: '', email: '', perfil: null, senha: '' };

export function conferirPessoa({ nome, email, perfil, senha }: FichaDePessoa) {
  // The API keeps the e-mail in small letters. The password goes as it was typed.
  const dados = { nome: nome.trim(), email: email.trim().toLowerCase(), perfil: perfil ?? 'atendente', senha } satisfies NovaPessoa;
  const erros: Erros<FichaDePessoa> = {
    nome: dados.nome.length < MENOR_NOME ? `Digite o nome, com pelo menos ${MENOR_NOME} letras.` : undefined,
    email: EMAIL.test(dados.email) ? undefined : 'Digite o e-mail inteiro, como ana@lanchonete.com.br.',
    perfil: perfil ? undefined : 'Escolha o perfil.',
    senha: senha.length < MENOR_SENHA ? `A senha precisa de pelo menos ${MENOR_SENHA} letras ou números.` : undefined,
  };
  return { erros, dados };
}

export function CamposDaPessoa(campos: Campos<FichaDePessoa>) {
  const [visivel, setVisivel] = useState(false);
  return (
    <>
      <TextField label="Nome" maxLength={120} {...ligar(campos, 'nome')} />
      <TextField label="E-mail" inputMode="email" spellCheck={false} maxLength={254} {...ligar(campos, 'email')} />
      <ChoiceField label="Perfil" options={ESCOLHAS} value={campos.valores.perfil} onChange={(perfil) => campos.mudar({ perfil })} error={campos.erros.perfil} />
      <ul className="grid gap-sm text-text-muted">{ESCOLHAS.map(({ value, label }) => <li key={value}>{label}: {PERFIS[value].faz}</li>)}</ul>
      <div className="grid gap-sm">
        {/* "new-password" keeps the browser from filling the password of the owner here. */}
        <TextField label="Senha inicial" maxLength={128} {...ligar(campos, 'senha')} type={visivel ? 'text' : 'password'} autoComplete="new-password" />
        <div><Button onClick={() => setVisivel(!visivel)}>{visivel ? 'Esconder senha' : 'Mostrar senha'}</Button></div>
        <p className="text-text-muted">Anote a senha para passar à pessoa. Ainda não dá para trocar depois.</p>
      </div>
    </>
  );
}
