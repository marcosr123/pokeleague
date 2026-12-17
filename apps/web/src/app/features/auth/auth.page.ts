import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { getApiErrorMessage } from '../../core/api/api-error';
import { SessionService } from '../../core/auth/session.service';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  template: `
    <section class="auth-layout">
      <a class="auth-back" routerLink="/jogador/torneios">← Explorar torneios</a>
      <section class="auth-card">
        <span class="brand-mark auth-mark">P</span>
        <p class="eyebrow">SUA PRÓXIMA BATALHA COMEÇA AQUI</p>
        <h1>{{ mode === 'login' ? 'Boas-vindas de volta' : 'Crie sua conta' }}</h1>
        <p class="muted">
          {{ mode === 'login' ? 'Entre para continuar sua jornada.' : 'Crie uma conta de jogador PokéLeague.' }}
        </p>
        <div class="notice error-notice" *ngIf="error" role="alert">{{ error }}</div>
        <form *ngIf="mode === 'login'" [formGroup]="loginForm" (ngSubmit)="submitLogin()">
          <label class="form-field">E-mail
            <input formControlName="email" type="email" autocomplete="email"
              placeholder="voce@exemplo.com" required>
          </label>
          <label class="form-field">Senha
            <input formControlName="password" type="password" autocomplete="current-password"
              placeholder="Sua senha" required>
          </label>
          <button class="button button-primary full-button" type="submit"
            [disabled]="loginForm.invalid || busy">
            {{ busy ? 'Aguarde...' : 'Entrar' }}
          </button>
        </form>
        <form *ngIf="mode === 'register'" [formGroup]="registerForm" (ngSubmit)="submitRegister()">
          <label class="form-field">Nome completo
            <input formControlName="name" autocomplete="name" required>
          </label>
          <label class="form-field">E-mail
            <input formControlName="email" type="email" autocomplete="email" required>
          </label>
          <label class="form-field">Senha
            <input formControlName="password" type="password" autocomplete="new-password"
              minlength="8" required>
          </label>
          <label class="form-field">Data de nascimento
            <input formControlName="birthDate" type="date" autocomplete="bday" required>
          </label>
          <label class="form-field">Pokémon Player ID
            <input formControlName="pokemonPlayerId" inputmode="numeric" required>
          </label>
          <button class="button button-primary full-button" type="submit"
            [disabled]="registerForm.invalid || busy">
            {{ busy ? 'Aguarde...' : 'Criar conta' }}
          </button>
        </form>
        <button class="text-button" type="button" (click)="toggleMode()" [disabled]="busy">
          {{ mode === 'login' ? 'Ainda não tenho conta' : 'Já tenho uma conta' }}
        </button>
      </section>
    </section>
  `,
})
export class AuthPage {
  private readonly formBuilder = inject(FormBuilder);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly loginForm = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  readonly registerForm = this.formBuilder.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(1)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    birthDate: ['', Validators.required],
    pokemonPlayerId: ['', Validators.required],
  });

  mode: 'login' | 'register' = 'login';
  busy = false;
  error = '';

  toggleMode(): void {
    this.error = '';
    this.mode = this.mode === 'login' ? 'register' : 'login';
  }

  async submitLogin(): Promise<void> {
    if (this.loginForm.invalid || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      await this.session.login(this.loginForm.getRawValue());
      await this.navigateAfterAuthentication();
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async submitRegister(): Promise<void> {
    if (this.registerForm.invalid || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      await this.session.register(this.registerForm.getRawValue());
      await this.navigateAfterAuthentication();
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  private async navigateAfterAuthentication(): Promise<void> {
    const requestedUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    const returnUrl =
      requestedUrl?.startsWith('/') && !requestedUrl.startsWith('//')
        ? requestedUrl
        : this.session.defaultRoute();
    await this.router.navigateByUrl(returnUrl);
  }
}
