import type { ReactElement } from 'react';
import type { Perfil } from './api/acesso';
import type { SidebarItem } from './components/Sidebar';
import { Produtos } from './pages/produtos/Produtos';
import { Relatorios } from './pages/relatorios/Relatorios';

/** Every screen of the system, in the order of the menu. A new one enters here and nowhere else: the address, the word, the drawing, who uses it and what it shows. */
export const TELAS: readonly (SidebarItem & { perfis: readonly Perfil[]; tela: ReactElement })[] = [
  { to: '/produtos', label: 'Produtos', icon: 'produtos', perfis: ['dono'], tela: <Produtos /> },
  { to: '/relatorios', label: 'Relatórios', icon: 'relatorios', perfis: ['dono'], tela: <Relatorios /> },
];
