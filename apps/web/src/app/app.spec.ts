import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { appRoutes } from './app.routes';
import { ApiUser, StoreSummary } from './core/api/api.models';
import { authGuard } from './core/auth/auth.guards';
import { SessionService } from './core/auth/session.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(appRoutes)],
    }).compileComponents();
  });

  it('should render title', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.topbar')).toBeTruthy();
    expect(compiled.querySelector('a[routerLink="/entrar"]')).toBeTruthy();
  });

  it('protects the administrative dashboard with authentication', () => {
    const dashboard = appRoutes.find((route) => route.path === 'loja/dashboard');
    expect(dashboard?.canActivate).toContain(authGuard);
  });

  it('updates store navigation for the selected role and platform administrators', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const session = TestBed.inject(SessionService);
    const user: ApiUser = {
      id: 'user', name: 'Teste', email: 'teste@example.test',
      platformRole: null, player: null,
    };
    const stores: StoreSummary[] = [
      { id: 'finance', name: 'Financeiro', slug: 'financeiro', description: null, logoUrl: null,
        address: null, city: null, state: null, status: 'ACTIVE', memberRole: 'STORE_FINANCE' },
      { id: 'judge', name: 'Juiz', slug: 'juiz', description: null, logoUrl: null,
        address: null, city: null, state: null, status: 'ACTIVE', memberRole: 'STORE_JUDGE' },
    ];
    session.user.set(user);
    session.stores.set(stores);
    session.activeStoreId.set('finance');
    fixture.componentInstance.isStoreArea = true;
    fixture.detectChanges();

    const links = () => Array.from(
      fixture.nativeElement.querySelectorAll('.side-nav .mat-mdc-list-item-title') as NodeListOf<HTMLElement>,
      (link) => link.textContent?.trim(),
    );
    expect(links()).toContain('Pagamentos');
    expect(links()).not.toContain('Deck lists');
    expect(links()).not.toContain('Configurações');

    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture.componentInstance.selectStore('judge');
    fixture.detectChanges();
    expect(session.activeStoreId()).toBe('judge');
    expect(navigate).toHaveBeenCalledWith('/loja/dashboard');
    expect(links()).toContain('Deck lists');
    expect(links()).not.toContain('Pagamentos');

    session.stores.set(stores.map((store) =>
      store.id === 'judge' ? { ...store, memberRole: 'STORE_OWNER' } : store,
    ));
    fixture.detectChanges();
    expect(links()).toContain('Configurações');
    expect(links()).toContain('Pagamentos');

    session.stores.set(stores);
    session.user.set({ ...user, platformRole: 'PLATFORM_ADMIN' });
    fixture.detectChanges();
    expect(links()).toContain('Configurações');
    expect(links()).toContain('Pagamentos');
  });
});
