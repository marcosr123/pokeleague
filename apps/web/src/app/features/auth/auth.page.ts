import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { getApiErrorMessage } from '../../core/api/api-error';
import { SessionService } from '../../core/auth/session.service';

@Component({
  standalone: true,
  styleUrl: './auth.page.scss',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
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
        <form class="auth-login-form" *ngIf="mode === 'login'" [formGroup]="loginForm" (ngSubmit)="submitLogin()">
          <mat-form-field appearance="outline">
            <mat-label>E-mail</mat-label>
            <mat-icon matPrefix aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
                <path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 4-8 5-8-5V6l8 5 8-5v2Z" />
              </svg>
            </mat-icon>
            <input matInput formControlName="email" type="email" autocomplete="email"
              placeholder="voce@exemplo.com" required>
            <mat-error *ngIf="loginForm.controls.email.hasError('required')">Informe seu e-mail.</mat-error>
            <mat-error *ngIf="loginForm.controls.email.hasError('email')">Informe um e-mail válido.</mat-error>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Senha</mat-label>
            <mat-icon matPrefix aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
                <path d="M18 8h-1V6a5 5 0 0 0-10 0v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2ZM9 6a3 3 0 0 1 6 0v2H9V6Zm3 11a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z" />
              </svg>
            </mat-icon>
            <input matInput formControlName="password" type="password" autocomplete="current-password"
              placeholder="Sua senha" required>
            <mat-error *ngIf="loginForm.controls.password.hasError('required')">Informe sua senha.</mat-error>
          </mat-form-field>
          <button mat-flat-button class="button button-primary full-button" type="submit"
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
