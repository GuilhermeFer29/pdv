import type { Perfil } from './acesso';
import { api } from './cliente';

export interface Loja { nome: string; minutos_atraso: number }
/** `null` when there is no copy yet. */
export interface Backup { ultima: string | null; atrasado: boolean }
export interface Pessoa { id: number; nome: string; email: string; perfil: Perfil; ativo: boolean }
export type NovaPessoa = Pick<Pessoa, 'nome' | 'email' | 'perfil'> & { senha: string };

export const listarPessoas = () => api<Pessoa[]>('/usuarios');
/** The data of the store, who works in it and the last copy of the data, which is `null` where nobody makes copies. */
export const verLojaInteira = () => Promise.all([api<Loja>('/loja'), listarPessoas(), api<Backup | null>('/loja/backup')]).then(([loja, pessoas, backup]) => ({ loja, pessoas, backup }));
export const salvarLoja = (dados: Loja) => api<Loja>('/loja', { metodo: 'PUT', corpo: dados });
export const criarPessoa = (dados: NovaPessoa) => api<Pessoa>('/usuarios', { corpo: dados });
export const desativarPessoa = (id: number) => api<Pessoa>(`/usuarios/${id}/desativar`, { metodo: 'POST' });
export const reativarPessoa = (id: number) => api<Pessoa>(`/usuarios/${id}/reativar`, { metodo: 'POST' });
export const criarSenha = (id: number, senha: string) => api<Pessoa>(`/usuarios/${id}/senha`, { metodo: 'PUT', corpo: { senha } });

/** The number of who is in. The API writes it in the token (`sub`) and nowhere else. What cannot be read is nobody, and then the API itself refuses that someone turns off their own access. */
export function lerNumeroDeQuemEntrou(token: string): number | null {
  try {
    return Number((JSON.parse(atob(token.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/'))) as { sub?: unknown }).sub);
  } catch {
    return null;
  }
}
