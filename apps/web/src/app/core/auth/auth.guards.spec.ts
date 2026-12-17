import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { authGuard, playerProfileGuard } from './auth.guards';
import { SessionService } from './session.service';

describe('auth guards', () => {
  const requestedUrl = { toString: () => '/entrar?returnUrl=%2Floja%2Fpagos' };
  const router = {
    createUrlTree: jest.fn(() => requestedUrl),
    parseUrl: jest.fn((url: string) => url),
  };
  const session = {
    isBrowser: true,
    user: signal<{ player: object | null } | null>(null),
    initialize: jest.fn<Promise<void>, []>(),
    reportError: jest.fn(),
  };

  beforeEach(() => {
    router.createUrlTree.mockClear();
    router.parseUrl.mockClear();
    session.user.set(null);
    session.initialize.mockReset().mockResolvedValue();
    session.reportError.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: SessionService, useValue: session },
      ],
    });
  });

  it('redirects an unauthenticated user to login with the requested URL', async () => {
    const result = await TestBed.runInInjectionContext(() =>
      authGuard(
        {} as ActivatedRouteSnapshot,
        { url: '/loja/pagamentos' } as RouterStateSnapshot,
      ),
    );

    expect(router.createUrlTree).toHaveBeenCalledWith(['/entrar'], {
      queryParams: { returnUrl: '/loja/pagamentos' },
    });
    expect(result).toBe(requestedUrl);
  });

  it('allows a user with a player profile into the player area', () => {
    session.user.set({ player: {} });

    const result = TestBed.runInInjectionContext(() =>
      playerProfileGuard(
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
      ),
    );

    expect(result).toBe(true);
    expect(router.parseUrl).not.toHaveBeenCalled();
  });
});
