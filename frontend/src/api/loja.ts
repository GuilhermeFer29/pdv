import type { Perfil } from './acesso';
import { api } from './cliente';

export interface Loja { nome: string; minutos_atraso: number }
export interface Pessoa { id: number; nome: string; email: string; perfil: Perfil; ativo: boolean }
export type NovaPessoa = Pick<Pessoa, 'nome' | 'email' | 'perfil'> & { senha: string };

export const listarPessoas = () => api<Pessoa[]>('/usuarios');
/** The data of the store and who works in it. */
export const verLojaInteira = () => Promise.all([api<Loja>('/loja'), listarPessoas()]).then(([loja, pessoas]) => ({ loja, pessoas }));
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
