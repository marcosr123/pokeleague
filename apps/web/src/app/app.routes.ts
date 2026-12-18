import { Route } from '@angular/router';
import {
  authGuard,
  playerProfileGuard,
  storeRoleGuard,
} from './core/auth/auth.guards';

const loadPlayerPage = () =>
  import('./features/player/player.page').then((module) => module.PlayerPage);
const loadAdminPage = () =>
  import('./features/admin/admin.page').then((module) => module.AdminPage);

export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: 'jogador/visao-geral' },
  {
    path: 'entrar',
    loadComponent: () =>
      import('./features/auth/auth.page').then((module) => module.AuthPage),
  },
  { path: 'jogador/visao-geral', loadComponent: loadPlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'overview', title: 'Visão geral' } },
  { path: 'jogador/torneios', loadComponent: loadPlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'events', title: 'Explorar torneios' } },
  { path: 'jogador/inscricoes', loadComponent: loadPlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'registrations', title: 'Minhas inscrições' } },
  { path: 'jogador/pagamentos', loadComponent: loadPlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'payments', title: 'Pagamentos' } },
  { path: 'jogador/deck-lists', loadComponent: loadPlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'decks', title: 'Deck lists' } },
  { path: 'jogador/perfil', loadComponent: loadPlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'profile', title: 'Meu perfil' } },
  { path: 'loja/dashboard', loadComponent: loadAdminPage, canActivate: [authGuard], data: { view: 'overview', title: 'Dashboard' } },
  { path: 'loja/torneios', loadComponent: loadAdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'events', title: 'Torneios', storeRoles: ['STORE_OWNER', 'STORE_ORGANIZER'] } },
  { path: 'loja/participantes', loadComponent: loadAdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'participants', title: 'Participantes', storeRoles: ['STORE_OWNER', 'STORE_ORGANIZER', 'STORE_FINANCE', 'STORE_JUDGE'] } },
  { path: 'loja/pagamentos', loadComponent: loadAdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'payments', title: 'Pagamentos', storeRoles: ['STORE_OWNER', 'STORE_FINANCE'] } },
  { path: 'loja/deck-lists', loadComponent: loadAdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'decks', title: 'Deck lists', storeRoles: ['STORE_OWNER', 'STORE_ORGANIZER', 'STORE_JUDGE'] } },
  { path: 'loja/exportacoes', loadComponent: loadAdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'exports', title: 'Exportações', storeRoles: ['STORE_OWNER', 'STORE_ORGANIZER', 'STORE_FINANCE', 'STORE_JUDGE'] } },
  { path: 'loja/configuracoes', loadComponent: loadAdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'settings', title: 'Configurações da loja', storeRoles: ['STORE_OWNER'] } },
  { path: '**', redirectTo: 'jogador/visao-geral' },
];
