import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { appRoutes } from './app.routes';
import { authGuard } from './core/auth/auth.guards';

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
});
