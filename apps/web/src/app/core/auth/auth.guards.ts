import { HttpErrorResponse } from '@angular/common/http';
import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { SessionService } from './session.service';
import { StoreRole } from '../api/api.models';

function apiFailureMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    return error.status
      ? `Não foi possível validar suas permissões (HTTP ${error.status}).`
      : 'Não foi possível conectar à API para validar suas permissões.';
  }
  return 'Não foi possível validar suas permissões.';
}

export const authGuard: CanActivateFn = async (route, state) => {
  const session = inject(SessionService);
  const router = inject(Router);
  if (!session.isBrowser) return true;
  try {
    await session.initialize();
  } catch (error) {
    session.reportError(apiFailureMessage(error));
  }
  if (session.user()) return true;
  return router.createUrlTree(['/entrar'], {
    queryParams: { returnUrl: state.url },
  });
};

export const playerProfileGuard: CanActivateFn = () => {
  const session = inject(SessionService);
  const router = inject(Router);
  if (!session.isBrowser || session.user()?.player) return true;
  session.reportError('Sua conta não possui um perfil de jogador.');
  return router.parseUrl('/loja/dashboard');
};

export const storeRoleGuard: CanActivateFn = async (route) => {
  const session = inject(SessionService);
  const router = inject(Router);
  if (!session.isBrowser) return true;
  try {
    await session.initialize();
    await session.loadStores();
  } catch (error) {
    session.reportError(apiFailureMessage(error));
    return router.parseUrl('/loja/dashboard');
  }

  if (!session.activeStore()) {
    session.reportError('Crie ou selecione uma loja para continuar.');
    return router.parseUrl('/loja/dashboard');
  }
  const roles = route.data['storeRoles'] as StoreRole[] | undefined;
  if (!roles || session.canAccessStore(roles)) return true;
  session.reportError('Seu papel não permite acessar esta área da loja.');
  return router.parseUrl('/loja/dashboard');
};
