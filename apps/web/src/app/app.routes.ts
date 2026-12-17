import { Route } from '@angular/router';
import { AdminPage } from './features/admin/admin.page';
import { AuthPage } from './features/auth/auth.page';
import { PlayerPage } from './features/player/player.page';
import {
  authGuard,
  playerProfileGuard,
  storeRoleGuard,
} from './core/auth/auth.guards';

export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: 'jogador/visao-geral' },
  { path: 'entrar', component: AuthPage },
  { path: 'jogador/visao-geral', component: PlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'overview', title: 'Visão geral' } },
  { path: 'jogador/torneios', component: PlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'events', title: 'Explorar torneios' } },
  { path: 'jogador/inscricoes', component: PlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'registrations', title: 'Minhas inscrições' } },
  { path: 'jogador/pagamentos', component: PlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'payments', title: 'Pagamentos' } },
  { path: 'jogador/deck-lists', component: PlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'decks', title: 'Deck lists' } },
  { path: 'jogador/perfil', component: PlayerPage, canActivate: [authGuard, playerProfileGuard], data: { view: 'profile', title: 'Meu perfil' } },
  { path: 'loja/dashboard', component: AdminPage, canActivate: [authGuard], data: { view: 'overview', title: 'Dashboard' } },
  { path: 'loja/torneios', component: AdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'events', title: 'Torneios', storeRoles: ['STORE_OWNER', 'STORE_ORGANIZER'] } },
  { path: 'loja/participantes', component: AdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'participants', title: 'Participantes', storeRoles: ['STORE_OWNER', 'STORE_ORGANIZER', 'STORE_FINANCE', 'STORE_JUDGE'] } },
  { path: 'loja/pagamentos', component: AdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'payments', title: 'Pagamentos', storeRoles: ['STORE_OWNER', 'STORE_FINANCE'] } },
  { path: 'loja/deck-lists', component: AdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'decks', title: 'Deck lists', storeRoles: ['STORE_OWNER', 'STORE_ORGANIZER', 'STORE_JUDGE'] } },
  { path: 'loja/exportacoes', component: AdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'exports', title: 'Exportações', storeRoles: ['STORE_OWNER', 'STORE_ORGANIZER', 'STORE_FINANCE', 'STORE_JUDGE'] } },
  { path: 'loja/configuracoes', component: AdminPage, canActivate: [authGuard, storeRoleGuard], data: { view: 'settings', title: 'Configurações da loja', storeRoles: ['STORE_OWNER'] } },
  { path: '**', redirectTo: 'jogador/visao-geral' },
];
