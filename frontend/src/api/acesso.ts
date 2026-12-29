import { api } from './cliente';

export type Perfil = 'dono' | 'atendente' | 'cozinha';
export interface Eu { nome: string; perfil: Perfil; loja: string }
export interface Sessao extends Eu { token: string }

export const abrirSessao = (email: string, senha: string) => api<Sessao>('/entrar', { corpo: { email, senha }, semSessao: true });

export const verQuemEntrou = () => api<Eu>('/eu');
