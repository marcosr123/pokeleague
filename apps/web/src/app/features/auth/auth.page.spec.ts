import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { AuthPage } from './auth.page';

describe('AuthPage login', () => {
  const session = {
    login: jest.fn(),
    register: jest.fn(),
    defaultRoute: jest.fn(() => '/jogador/visao-geral'),
  };
  let navigate: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [AuthPage],
      providers: [
        provideRouter([]),
        { provide: SessionService, useValue: session },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: new URLSearchParams() } } },
      ],
    });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  it('disables submission and displays validation errors for invalid fields', async () => {
    const fixture = TestBed.createComponent(AuthPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const submit = element.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submit?.disabled).toBe(true);

    fixture.componentInstance.loginForm.controls.email.setValue('invalido');
    fixture.componentInstance.loginForm.controls.email.markAsTouched();
    fixture.componentInstance.loginForm.controls.password.markAsTouched();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('Informe um e-mail válido.');
    expect(element.textContent).toContain('Informe sua senha.');
    expect(submit?.disabled).toBe(true);
  });

  it('keeps loading state and navigates after a successful login', async () => {
    let finishLogin!: () => void;
    session.login.mockReturnValue(new Promise<void>((resolve) => { finishLogin = resolve; }));
    const fixture = TestBed.createComponent(AuthPage);
    const page = fixture.componentInstance;
    fixture.detectChanges();
    page.loginForm.setValue({ email: 'jogador@example.test', password: 'senha-de-teste' });

    const result = page.submitLogin();
    fixture.detectChanges();
    expect(session.login).toHaveBeenCalledWith({ email: 'jogador@example.test', password: 'senha-de-teste' });
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Aguarde...');
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);

    finishLogin();
    await result;
    expect(navigate).toHaveBeenCalledWith('/jogador/visao-geral');
    expect(page.busy).toBe(false);
  });

  it('displays API errors and keeps registration available', async () => {
    session.login.mockRejectedValue(new HttpErrorResponse({
      status: 401,
      error: { message: 'Credenciais inválidas.' },
    }));
    const fixture = TestBed.createComponent(AuthPage);
    const page = fixture.componentInstance;
    page.loginForm.setValue({ email: 'jogador@example.test', password: 'senha-invalida' });
    await page.submitLogin();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain('Credenciais inválidas.');
    expect(page.busy).toBe(false);
    expect(navigate).not.toHaveBeenCalled();

    page.toggleMode();
    fixture.detectChanges();
    expect(page.mode).toBe('register');
  });
});
