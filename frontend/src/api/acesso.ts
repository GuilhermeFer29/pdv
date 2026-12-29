import { api } from './cliente';

export type Perfil = 'dono' | 'atendente' | 'cozinha';
export interface Eu { nome: string; perfil: Perfil; loja: string }
export interface Sessao extends Eu { token: string }

export const abrirSessao = (email: string, senha: string) => api<Sessao>('/entrar', { corpo: { email, senha }, semSessao: true });

/** Only in the demonstration: in any other store this address does not exist. */
export const verComo = (perfil: Perfil) => api<Sessao>('/demonstracao/entrar', { corpo: { perfil }, semSessao: true });

/** The owner changes the password of whoever is in. The session that comes back is the only one of theirs that is still valid. */
export const trocarMinhaSenha = (atual: string, nova: string) => api<Sessao>('/eu/senha', { metodo: 'PUT', corpo: { senha_atual: atual, senha_nova: nova } });

export const verQuemEntrou = () => api<Eu>('/eu');
