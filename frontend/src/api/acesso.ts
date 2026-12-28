import { api } from './cliente';

export interface Sessao { token: string; nome: string; perfil: 'dono' | 'atendente' | 'cozinha'; loja: string }

export const abrirSessao = (email: string, senha: string) => api<Sessao>('/entrar', { corpo: { email, senha }, semSessao: true });
