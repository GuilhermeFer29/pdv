import type { ReactElement } from 'react';
import type { Perfil } from './api/acesso';
import type { SidebarItem } from './components/Sidebar';
import { Caixa } from './pages/caixa/Caixa';
import { Clientes } from './pages/clientes/Clientes';
import { Cozinha } from './pages/cozinha/Cozinha';
import { Estoque } from './pages/estoque/Estoque';
import { Fila } from './pages/fila/Fila';
import { Loja } from './pages/loja/Loja';
import { Produtos } from './pages/produtos/Produtos';
import { Relatorios } from './pages/relatorios/Relatorios';
import { Venda } from './pages/venda/Venda';

/** Every screen of the system, in the order of the menu. A new one enters here and nowhere else: the address, the word, the drawing, who uses it and what it shows. */
export const TELAS: readonly (SidebarItem & { perfis: readonly Perfil[]; tela: ReactElement })[] = [
  { to: '/venda', label: 'Venda', icon: 'venda', perfis: ['dono', 'atendente'], tela: <Venda /> },
  { to: '/fila', label: 'Fila', icon: 'fila', perfis: ['dono', 'atendente'], tela: <Fila /> },
  { to: '/estoque', label: 'Estoque', icon: 'estoque', perfis: ['dono', 'atendente'], tela: <Estoque /> },
  { to: '/clientes', label: 'Clientes', icon: 'clientes', perfis: ['dono', 'atendente'], tela: <Clientes /> },
  { to: '/caixa', label: 'Caixa', icon: 'caixa', perfis: ['dono', 'atendente'], tela: <Caixa /> },
  { to: '/cozinha', label: 'Cozinha', icon: 'cozinha', perfis: ['dono', 'atendente', 'cozinha'], tela: <Cozinha /> },
  { to: '/produtos', label: 'Produtos', icon: 'produtos', perfis: ['dono'], tela: <Produtos /> },
  { to: '/loja', label: 'Loja', icon: 'loja', perfis: ['dono'], tela: <Loja /> },
  { to: '/relatorios', label: 'Relatórios', icon: 'relatorios', perfis: ['dono'], tela: <Relatorios /> },
];
