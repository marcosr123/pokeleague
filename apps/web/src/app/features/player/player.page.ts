import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  PLATFORM_ID,
  TemplateRef,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import {
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  DeckList,
  PaymentInstructions,
  PaymentRecord,
  PaymentStatus,
  RegistrationStatus,
  Tournament,
  TournamentRegistration,
} from '../../core/api/api.models';
import { getApiErrorMessage } from '../../core/api/api-error';
import { DeckListsApiService } from '../../core/api/deck-lists-api.service';
import { PaymentsApiService } from '../../core/api/payments-api.service';
import { PlayersApiService, PlayerAccount } from '../../core/api/players-api.service';
import { RegistrationsApiService } from '../../core/api/registrations-api.service';
import { TournamentsApiService } from '../../core/api/tournaments-api.service';
import { SessionService } from '../../core/auth/session.service';
import { TournamentCardComponent } from '../../shared/tournament-card.component';

type TournamentFilter = 'Todos' | 'Inscrições abertas' | 'Poucas vagas';

@Component({
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    TournamentCardComponent,
    MatButtonModule,
    MatCardModule,
    MatChipsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatTableModule,
  ],
  styleUrl: './player.page.scss',
  template: `
    <div class="page-heading">
      <div>
        <p class="eyebrow">ESPAÇO DO JOGADOR</p>
        <h1>{{ title }}</h1>
      </div>
      <span class="role-pill">JOGADOR</span>
    </div>

    <div class="notice error-notice" *ngIf="error" role="alert">{{ error }}</div>
    <div class="notice" *ngIf="notice" role="status" aria-live="polite">{{ notice }}</div>
    <mat-card appearance="outlined" class="content-card" *ngIf="loading" role="status">Carregando dados da API...</mat-card>

    <ng-container *ngIf="!loading">
      <ng-container *ngIf="view === 'overview'">
        <mat-card appearance="outlined" class="hero-panel player-hero">
          <div>
            <p class="eyebrow">BEM-VINDO</p>
            <h2>Olá, {{ profile?.firstName || session.user()?.name }} <span aria-hidden="true">✦</span></h2>
            <p>Encontre torneios, acompanhe suas inscrições e prepare sua próxima batalha.</p>
            <span class="pill purple" *ngIf="profile?.playId">PLAYER ID #{{ profile.playId }}</span>
          </div>
          <a mat-flat-button class="button button-primary" routerLink="/jogador/torneios">
            Explorar torneios <span aria-hidden="true">→</span>
          </a>
        </mat-card>

        <section class="stats-grid player-stats" aria-label="Resumo do jogador">
          <mat-card appearance="outlined" class="stat-card">
            <span>Inscrições ativas</span>
            <strong>{{ activeRegistrationCount | number: '2.0' }}</strong>
            <small>Reservadas, confirmadas ou na lista de espera</small>
          </mat-card>
          <mat-card appearance="outlined" class="stat-card">
            <span>Torneios concluídos</span>
            <strong>{{ completedTournamentCount | number: '2.0' }}</strong>
            <small>Com base no seu histórico de inscrições</small>
          </mat-card>
          <mat-card appearance="outlined" class="stat-card">
            <span>Pagamentos pendentes</span>
            <strong>{{ pendingPaymentCount | number: '2.0' }}</strong>
            <small>Inscrições aguardando pagamento ou análise</small>
          </mat-card>
        </section>

        <div class="section-heading">
          <div><p class="eyebrow">AGENDA</p><h2>Próximos torneios</h2></div>
          <a class="text-link" routerLink="/jogador/torneios">Ver todos <span aria-hidden="true">→</span></a>
        </div>
        <div class="card-grid">
          <app-tournament-card
            *ngFor="let tournament of upcomingTournaments"
            [tournament]="tournament"
            (details)="openDetails($event)"
          />
          <mat-card appearance="outlined" class="empty-state" *ngIf="upcomingTournaments.length === 0">
            <h2>Nenhum próximo torneio disponível</h2>
            <p>Confira novamente mais tarde ou explore os eventos publicados.</p>
          </mat-card>
        </div>
      </ng-container>

      <ng-container *ngIf="view === 'events'">
        <mat-card appearance="outlined" class="toolbar-card">
          <mat-form-field appearance="outline" class="tournament-search">
            <mat-label>Buscar torneio ou loja</mat-label>
            <input matInput [(ngModel)]="query" type="search">
          </mat-form-field>
          <mat-form-field appearance="outline" class="tournament-filter">
            <mat-label>Filtrar torneios</mat-label>
            <mat-select [(ngModel)]="statusFilter">
              <mat-option *ngFor="let filter of filters" [value]="filter">{{ filter }}</mat-option>
            </mat-select>
          </mat-form-field>
        </mat-card>
        <div class="card-grid">
          <app-tournament-card
            *ngFor="let tournament of filteredTournaments"
            [tournament]="tournament"
            (details)="openDetails($event)"
          />
          <mat-card appearance="outlined" class="empty-state" *ngIf="filteredTournaments.length === 0">
            <span class="empty-icon" aria-hidden="true">⌕</span>
            <h2>Nenhum torneio encontrado</h2>
            <p>Tente ajustar a busca ou escolher outro filtro.</p>
          </mat-card>
        </div>
      </ng-container>

      <ng-container *ngIf="view === 'registrations'">
        <mat-card appearance="outlined" class="content-card">
          <div class="section-heading compact-heading">
            <div><p class="eyebrow">SUA JORNADA</p><h2>Minhas inscrições</h2></div>
          </div>
          <div class="table-scroll" *ngIf="registrations.length" tabindex="0"
            role="region" aria-label="Tabela de inscrições com rolagem horizontal">
            <table mat-table [dataSource]="registrations" aria-label="Minhas inscrições">
              <ng-container matColumnDef="event">
                <th mat-header-cell *matHeaderCellDef>Torneio</th>
                <td mat-cell *matCellDef="let registration">
                  <div class="registration-info">
                    <strong>{{ registration.tournament.name }}</strong>
                    <span>{{ registration.tournament.store.name }} · {{ registration.tournament.startsAt | date: 'dd MMM yyyy, HH:mm' }}</span>
                    <small *ngIf="registration.paymentDeadline">Prazo de pagamento: {{ registration.paymentDeadline | date: 'dd MMM yyyy, HH:mm' }}</small>
                  </div>
                </td>
              </ng-container>
              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>Status</th>
                <td mat-cell *matCellDef="let registration">
                  <mat-chip-set aria-label="Status da inscrição">
                    <mat-chip [ngClass]="registrationStatusClass(registration.status)">
                      {{ registrationStatusLabel(registration.status) }}
                    </mat-chip>
                  </mat-chip-set>
                </td>
              </ng-container>
              <ng-container matColumnDef="actions">
                <th mat-header-cell *matHeaderCellDef>Ações</th>
                <td mat-cell *matCellDef="let registration">
                  <button mat-stroked-button *ngIf="canCancel(registration)" type="button"
                    [disabled]="busy" (click)="cancelRegistration(registration)">Cancelar</button>
                </td>
              </ng-container>
              <tr mat-header-row *matHeaderRowDef="registrationColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: registrationColumns"></tr>
            </table>
          </div>
          <p class="empty-copy" *ngIf="registrations.length === 0">Você ainda não possui inscrições.</p>
        </mat-card>
      </ng-container>

      <ng-container *ngIf="view === 'payments'">
        <div class="stack-list">
          <mat-card appearance="outlined" class="content-card payment-player-card" *ngFor="let registration of paymentRegistrations">
            <div class="section-heading compact-heading">
              <div>
                <p class="eyebrow">{{ registration.tournament.store.name }}</p>
                <h2>{{ registration.tournament.name }}</h2>
                <span class="muted small">Valor: {{ registration.entryFeeCents / 100 | currency: 'BRL' }}</span>
              </div>
              <mat-chip-set aria-label="Status da inscrição">
                <mat-chip [ngClass]="registrationStatusClass(registration.status)">
                  {{ registrationStatusLabel(registration.status) }}
                </mat-chip>
              </mat-chip-set>
            </div>
            <p class="muted small" *ngIf="registration.paymentDeadline">
              Prazo de pagamento: {{ registration.paymentDeadline | date: 'dd MMM yyyy, HH:mm' }}
            </p>
            <button
              mat-stroked-button
              type="button"
              [disabled]="busy"
              (click)="loadPaymentInstructions(registration)"
            >Ver instruções de pagamento</button>
            <div class="payment-instructions" *ngIf="paymentInstructions[registration.id] as instructions">
              <p *ngIf="instructions.pixKey"><strong>PIX:</strong> {{ instructions.pixKey }}</p>
              <p *ngIf="instructions.pixInstructions">{{ instructions.pixInstructions }}</p>
              <p class="muted" *ngIf="!instructions.pixKey && !instructions.pixInstructions">
                A loja ainda não informou os dados de pagamento.
              </p>
            </div>
            <label class="form-field upload-field" *ngIf="canUploadProof(registration)">
              Enviar comprovante (PDF, JPG ou PNG; até 10 MB)
              <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                (change)="selectProofFile(registration.id, $event)">
            </label>
            <button
              mat-flat-button
              class="button button-primary button-small"
              type="button"
              *ngIf="canUploadProof(registration)"
              [disabled]="busy || !proofFiles[registration.id]"
              (click)="uploadProof(registration)"
            >{{ uploadingProofId === registration.id ? 'Enviando comprovante...' : 'Enviar comprovante' }}</button>
            <div class="payment-history" *ngFor="let payment of registration.payments">
              <div class="history-heading">
                <mat-chip-set aria-label="Status do pagamento">
                  <mat-chip [ngClass]="paymentStatusClass(payment.status)">{{ paymentStatusLabel(payment.status) }}</mat-chip>
                </mat-chip-set>
                <span class="muted small">{{ payment.createdAt | date: 'dd MMM yyyy, HH:mm' }}</span>
              </div>
              <p class="error-copy" *ngIf="payment.rejectionReason">Motivo da rejeição: {{ payment.rejectionReason }}</p>
              <div class="review-history" *ngFor="let review of payment.reviews">
                <span>{{ paymentStatusLabel(review.status) }}</span>
                <span class="muted">{{ review.reason || 'Revisão concluída' }}</span>
                <small class="muted">{{ review.createdAt | date: 'dd MMM yyyy, HH:mm' }}</small>
              </div>
              <button
                mat-button
                type="button"
                *ngIf="payment.proofOriginalName"
                (click)="downloadPaymentProof(payment)"
              >Baixar meu comprovante</button>
            </div>
            <p class="empty-copy" *ngIf="registration.payments.length === 0">
              Nenhum comprovante enviado.
            </p>
          </mat-card>
          <mat-card appearance="outlined" class="empty-state" *ngIf="paymentRegistrations.length === 0">
            <h2>Nenhum pagamento pendente</h2>
            <p>Suas inscrições e pagamentos aparecerão aqui.</p>
          </mat-card>
        </div>
      </ng-container>

      <ng-container *ngIf="view === 'decks'">
        <div class="stack-list">
          <mat-card appearance="outlined" class="content-card" *ngFor="let registration of deckRegistrations">
            <div class="section-heading compact-heading">
              <div>
                <p class="eyebrow">{{ registration.tournament.store.name }}</p>
                <h2>{{ registration.tournament.name }}</h2>
              </div>
              <mat-chip-set aria-label="Status da deck list">
                <mat-chip [ngClass]="registration.deckList ? 'success' : 'warning'">
                  {{ registration.deckList ? 'Enviada' : 'Pendente' }}
                </mat-chip>
              </mat-chip-set>
            </div>
            <p class="muted small" *ngIf="registration.tournament.deckListDeadline">
              Prazo: {{ registration.tournament.deckListDeadline | date: 'dd MMM yyyy, HH:mm' }}
            </p>
            <label class="form-field upload-field">
              Enviar ou substituir deck list (.txt; até 15 MB)
              <input type="file" accept=".txt,text/plain"
                (change)="selectDeckFile(registration.id, $event)">
            </label>
            <button
              mat-flat-button
              class="button button-primary button-small"
              type="button"
              [disabled]="busy || !deckFiles[registration.id]"
              (click)="uploadDeckList(registration)"
            >{{ uploadingDeckId === registration.id ? 'Enviando deck list...' : (registration.deckList ? 'Enviar nova versão' : 'Enviar deck list') }}</button>
            <div class="version-list" *ngIf="deckLists[registration.id] as deckList">
              <div class="version-row" *ngFor="let version of deckList.versions">
                <span><strong>Versão {{ version.version }}</strong> · {{ version.originalName }}</span>
                <small class="muted">{{ version.createdAt | date: 'dd MMM yyyy, HH:mm' }} · {{ version.uploadedBy?.name || 'Autor não informado' }}</small>
                <button mat-button type="button"
                  (click)="downloadDeckVersion(registration.id, version.version, version.originalName)">
                  Baixar versão
                </button>
              </div>
              <p class="empty-copy" *ngIf="deckList.versions.length === 0">Nenhuma versão foi enviada.</p>
            </div>
            <button
              mat-stroked-button
              type="button"
              *ngIf="registration.deckList && !deckLists[registration.id]"
              (click)="loadDeckList(registration)"
            >Carregar histórico de versões</button>
          </mat-card>
          <mat-card appearance="outlined" class="empty-state" *ngIf="deckRegistrations.length === 0">
            <h2>Nenhuma deck list exigida</h2>
            <p>Inscreva-se em um torneio que solicite deck list para gerenciar seus arquivos aqui.</p>
          </mat-card>
        </div>
      </ng-container>

      <ng-container *ngIf="view === 'profile'">
        <mat-card appearance="outlined" class="content-card profile-card" *ngIf="profile">
          <div class="profile-heading">
            <span class="profile-avatar">{{ initials(profile.firstName + ' ' + profile.lastName) }}</span>
            <div>
              <p class="eyebrow">PERFIL DO JOGADOR</p>
              <h2>{{ profile.firstName }} {{ profile.lastName }}</h2>
              <span class="muted">{{ profile.user.email }}</span>
            </div>
          </div>
          <form [formGroup]="profileForm" (ngSubmit)="saveProfile()">
            <div class="profile-fields">
              <mat-form-field appearance="outline">
                <mat-label>Nome</mat-label>
                <input matInput formControlName="firstName" required>
                <mat-error *ngIf="profileForm.controls.firstName.hasError('required')">Informe o nome.</mat-error>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Sobrenome</mat-label>
                <input matInput formControlName="lastName" required>
                <mat-error *ngIf="profileForm.controls.lastName.hasError('required')">Informe o sobrenome.</mat-error>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Ano de nascimento</mat-label>
                <input matInput type="number" formControlName="birthYear" min="1900" max="2100" required>
                <mat-error>Informe um ano entre 1900 e 2100.</mat-error>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Pokémon Player ID</mat-label>
                <input matInput formControlName="playId">
              </mat-form-field>
            </div>
            <p class="muted small">O e-mail da conta não pode ser alterado por este endpoint.</p>
            <button mat-flat-button class="button button-primary" type="submit" [disabled]="profileForm.invalid || busy">
              Salvar perfil
            </button>
          </form>
        </mat-card>
        <mat-card appearance="outlined" class="content-card" *ngIf="!profile">
          <p>Não foi possível carregar o perfil do jogador.</p>
          <button mat-stroked-button type="button" (click)="loadProfile()">Tentar novamente</button>
        </mat-card>
      </ng-container>
    </ng-container>

    <ng-template #tournamentDialog let-tournament>
      <div class="dialog-heading player-dialog-heading">
        <div><p class="eyebrow">DETALHES DO EVENTO</p><h2 mat-dialog-title>{{ tournament.name }}</h2></div>
        <button mat-icon-button type="button" aria-label="Fechar" (click)="closeDetails()"><span aria-hidden="true">×</span></button>
      </div>
      <mat-dialog-content>
        <p class="notice error-notice" *ngIf="error" role="alert">{{ error }}</p>
        <p class="muted">{{ tournament.store.name }} · {{ tournament.startsAt | date: 'dd MMM yyyy, HH:mm' }}</p>
        <p>{{ tournament.description || 'Sem descrição informada.' }}</p>
        <dl class="detail-list">
          <div><dt>Formato</dt><dd>{{ tournament.format }}</dd></div>
          <div><dt>Inscrição</dt><dd>{{ tournament.entryFeeCents / 100 | currency: 'BRL' }}</dd></div>
          <div><dt>Vagas ocupadas</dt><dd>{{ tournament.occupiedParticipants }}/{{ tournament.maxParticipants }}</dd></div>
          <div><dt>Vagas restantes</dt><dd>{{ remainingSeats(tournament) }}</dd></div>
          <div><dt>Status</dt><dd>{{ tournamentStatusLabel(tournament) }}</dd></div>
        </dl>
      </mat-dialog-content>
      <mat-dialog-actions>
        <button mat-flat-button
          class="button button-primary full-button"
          type="button"
          [disabled]="busy || !isRegistrationOpen(tournament) || isRegistered(tournament)"
          (click)="register(tournament)"
        >{{ isRegistered(tournament) ? 'Você já está inscrito' : (isRegistrationOpen(tournament) ? 'Confirmar inscrição' : 'Inscrições indisponíveis') }}</button>
      </mat-dialog-actions>
    </ng-template>
  `,
})
export class PlayerPage {
  private readonly route = inject(ActivatedRoute);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly formBuilder = inject(FormBuilder);
  private readonly playersApi = inject(PlayersApiService);
  private readonly tournamentsApi = inject(TournamentsApiService);
  private readonly registrationsApi = inject(RegistrationsApiService);
  private readonly paymentsApi = inject(PaymentsApiService);
  private readonly deckListsApi = inject(DeckListsApiService);
  private readonly dialog = inject(MatDialog);
  private dialogRef: MatDialogRef<unknown> | null = null;
  @ViewChild('tournamentDialog', { static: true })
  private tournamentDialog!: TemplateRef<{ $implicit: Tournament }>;
  readonly session = inject(SessionService);

  readonly filters: TournamentFilter[] = ['Todos', 'Inscrições abertas', 'Poucas vagas'];
  readonly registrationColumns = ['event', 'status', 'actions'];
  readonly profileForm = this.formBuilder.nonNullable.group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    birthYear: [2000, [Validators.required, Validators.min(1900), Validators.max(2100)]],
    playId: [''],
  });
  tournaments: Tournament[] = [];
  registrations: TournamentRegistration[] = [];
  profile: PlayerAccount | null = null;
  view = 'overview';
  title = 'Visão geral';
  query = '';
  statusFilter: TournamentFilter = 'Todos';
  loading = false;
  busy = false;
  uploadingProofId: string | null = null;
  uploadingDeckId: string | null = null;
  error = '';
  notice = '';
  selectedTournament: Tournament | null = null;
  proofFiles: Record<string, File | undefined> = {};
  deckFiles: Record<string, File | undefined> = {};
  paymentInstructions: Record<string, PaymentInstructions | undefined> = {};
  deckLists: Record<string, DeckList | undefined> = {};

  constructor() {
    this.destroyRef.onDestroy(() => this.dialogRef?.close());
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data) => {
        this.view = String(data['view'] ?? 'overview');
        this.title = String(data['title'] ?? 'PokéLeague');
        this.error = '';
        this.notice = '';
        if (isPlatformBrowser(this.platformId)) void this.loadView();
      });
  }

  get filteredTournaments(): Tournament[] {
    const term = this.query.trim().toLocaleLowerCase();
    return this.tournaments.filter((tournament) => {
      const matchesSearch =
        `${tournament.name} ${tournament.store.name}`
          .toLocaleLowerCase()
          .includes(term);
      const matchesFilter =
        this.statusFilter === 'Todos' ||
        (this.statusFilter === 'Inscrições abertas' &&
          this.isRegistrationOpen(tournament)) ||
        (this.statusFilter === 'Poucas vagas' &&
          this.remainingSeats(tournament) > 0 &&
          this.remainingSeats(tournament) <= 5);
      return matchesSearch && matchesFilter;
    });
  }

  get upcomingTournaments(): Tournament[] {
    const now = Date.now();
    return this.tournaments
      .filter(
        (tournament) =>
          new Date(tournament.startsAt).getTime() >= now &&
          tournament.status === 'PUBLISHED',
      )
      .slice(0, 2);
  }

  get activeRegistrationCount(): number {
    return this.registrations.filter((registration) =>
      ['PENDING_PAYMENT', 'CONFIRMED', 'WAITLIST'].includes(registration.status),
    ).length;
  }

  get completedTournamentCount(): number {
    return this.registrations.filter(
      (registration) => registration.tournament.status === 'COMPLETED',
    ).length;
  }

  get pendingPaymentCount(): number {
    return this.registrations.filter(
      (registration) =>
        registration.status === 'PENDING_PAYMENT' &&
        registration.payments.every(
          (payment) => payment.status !== 'APPROVED',
        ),
    ).length;
  }

  get paymentRegistrations(): TournamentRegistration[] {
    return this.registrations.filter(
      (registration) =>
        registration.payments.length > 0 ||
        registration.status === 'PENDING_PAYMENT',
    );
  }

  get deckRegistrations(): TournamentRegistration[] {
    return this.registrations.filter(
      (registration) => registration.tournament.requiresDeckList,
    );
  }

  openDetails(tournament: Tournament): void {
    if (this.dialogRef) return;
    this.selectedTournament = tournament;
    const dialogRef = this.dialog.open(this.tournamentDialog, {
      data: tournament,
      ariaLabel: `Detalhes: ${tournament.name}`,
      ariaModal: true,
      maxWidth: 'min(490px, calc(100vw - 32px))',
    });
    this.dialogRef = dialogRef;
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.dialogRef === dialogRef) {
        this.dialogRef = null;
        this.selectedTournament = null;
        this.changeDetector.markForCheck();
      }
    });
  }

  closeDetails(): void {
    this.selectedTournament = null;
    this.dialogRef?.close();
  }

  isRegistered(tournament: Tournament): boolean {
    return this.registrations.some(
      (registration) =>
        registration.tournamentId === tournament.id &&
        registration.status !== 'CANCELLED' &&
        registration.status !== 'EXPIRED',
    );
  }

  async register(tournament: Tournament): Promise<void> {
    if (this.isRegistered(tournament) || !this.isRegistrationOpen(tournament)) {
      return;
    }
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(this.registrationsApi.create(tournament.id));
      this.closeDetails();
      this.notice = 'Inscrição criada. Confira o prazo e as instruções de pagamento.';
      await this.loadRegistrations();
      await this.loadTournaments();
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  canCancel(registration: TournamentRegistration): boolean {
    return ['PENDING_PAYMENT', 'WAITLIST'].includes(registration.status);
  }

  canUploadProof(
    registration: Pick<TournamentRegistration, 'status'> & {
      payments: Array<Pick<PaymentRecord, 'status'>>;
    },
  ): boolean {
    return (
      registration.status === 'PENDING_PAYMENT' &&
      !registration.payments.some(
        (payment) =>
          payment.status === 'UNDER_REVIEW' || payment.status === 'APPROVED',
      )
    );
  }

  async cancelRegistration(registration: TournamentRegistration): Promise<void> {
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(this.registrationsApi.cancel(registration.id));
      await this.loadRegistrations();
      this.notice = 'Inscrição cancelada.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  registrationStatusLabel(status: RegistrationStatus): string {
    const labels: Record<RegistrationStatus, string> = {
      PENDING_PAYMENT: 'Aguardando pagamento',
      CONFIRMED: 'Confirmada',
      WAITLIST: 'Lista de espera',
      CANCELLED: 'Cancelada',
      EXPIRED: 'Expirada',
    };
    return labels[status];
  }

  registrationStatusClass(status: RegistrationStatus): string {
    if (status === 'CONFIRMED') return 'success';
    if (status === 'CANCELLED' || status === 'EXPIRED') return '';
    return 'warning';
  }

  paymentStatusLabel(status: PaymentStatus): string {
    const labels: Record<PaymentStatus, string> = {
      PENDING: 'Pendente',
      UNDER_REVIEW: 'Em análise',
      APPROVED: 'Aprovado',
      REJECTED: 'Rejeitado',
      EXPIRED: 'Expirado',
    };
    return labels[status];
  }

  paymentStatusClass(status: PaymentStatus): string {
    if (status === 'APPROVED') return 'success';
    if (status === 'REJECTED' || status === 'EXPIRED') return '';
    return 'warning';
  }

  tournamentStatusLabel(tournament: Tournament): string {
    if (this.isRegistrationOpen(tournament)) return 'Inscrições abertas';
    if (tournament.status === 'IN_PROGRESS') return 'Em andamento';
    if (tournament.status === 'COMPLETED') return 'Concluído';
    if (tournament.status === 'CANCELLED') return 'Cancelado';
    return 'Inscrições encerradas';
  }

  remainingSeats(tournament: Tournament): number {
    return Math.max(
      0,
      tournament.maxParticipants - (tournament.occupiedParticipants ?? 0),
    );
  }

  isRegistrationOpen(tournament: Tournament): boolean {
    const now = Date.now();
    return (
      tournament.status === 'PUBLISHED' &&
      this.remainingSeats(tournament) > 0 &&
      (!tournament.registrationStartsAt ||
        new Date(tournament.registrationStartsAt).getTime() <= now) &&
      (!tournament.registrationEndsAt ||
        new Date(tournament.registrationEndsAt).getTime() > now)
    );
  }

  selectProofFile(registrationId: string, event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    const extensionAllowed = /\.(pdf|jpe?g|png)$/i.test(file.name);
    if (!allowed.includes(file.type) || !extensionAllowed || file.size > 10 * 1024 * 1024) {
      this.error = 'Comprovante inválido: use PDF, JPG ou PNG de até 10 MB.';
      this.proofFiles = { ...this.proofFiles, [registrationId]: undefined };
      return;
    }
    this.error = '';
    this.proofFiles = { ...this.proofFiles, [registrationId]: file };
  }

  async uploadProof(registration: TournamentRegistration): Promise<void> {
    const file = this.proofFiles[registration.id];
    if (!file || this.busy) return;
    this.busy = true;
    this.uploadingProofId = registration.id;
    this.error = '';
    try {
      await firstValueFrom(this.paymentsApi.uploadProof(registration.id, file));
      this.proofFiles = { ...this.proofFiles, [registration.id]: undefined };
      await this.loadRegistrations();
      this.notice = 'Comprovante enviado para análise.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.uploadingProofId = null;
      this.changeDetector.markForCheck();
    }
  }

  async loadPaymentInstructions(registration: TournamentRegistration): Promise<void> {
    this.error = '';
    try {
      const instructions = await firstValueFrom(
        this.paymentsApi.instructions(registration.id),
      );
      this.paymentInstructions = {
        ...this.paymentInstructions,
        [registration.id]: instructions,
      };
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  selectDeckFile(registrationId: string, event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (
      !file.name.toLowerCase().endsWith('.txt') ||
      file.type !== 'text/plain' ||
      file.size > 15 * 1024 * 1024
    ) {
      this.error = 'A deck list deve ser um arquivo TXT de até 15 MB.';
      this.deckFiles = { ...this.deckFiles, [registrationId]: undefined };
      return;
    }
    this.error = '';
    this.deckFiles = { ...this.deckFiles, [registrationId]: file };
  }

  async uploadDeckList(registration: TournamentRegistration): Promise<void> {
    const file = this.deckFiles[registration.id];
    if (!file || this.busy) return;
    this.busy = true;
    this.uploadingDeckId = registration.id;
    this.error = '';
    try {
      await firstValueFrom(this.deckListsApi.upload(registration.id, file));
      this.deckFiles = { ...this.deckFiles, [registration.id]: undefined };
      await this.loadRegistrations();
      await this.loadDeckList(registration);
      this.notice = 'Deck list enviada como uma nova versão.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.uploadingDeckId = null;
      this.changeDetector.markForCheck();
    }
  }

  async loadDeckList(registration: TournamentRegistration): Promise<void> {
    this.error = '';
    try {
      const deckList = await firstValueFrom(
        this.deckListsApi.get(registration.id),
      );
      this.deckLists = { ...this.deckLists, [registration.id]: deckList };
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  async downloadDeckVersion(
    registrationId: string,
    version: number,
    filename: string,
  ): Promise<void> {
    try {
      const blob = await firstValueFrom(
        this.deckListsApi.downloadVersion(registrationId, version),
      );
      this.downloadBlob(blob, filename);
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  async downloadPaymentProof(payment: PaymentRecord): Promise<void> {
    try {
      const blob = await firstValueFrom(this.paymentsApi.proof(payment.id));
      this.downloadBlob(blob, payment.proofOriginalName || 'comprovante');
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  async saveProfile(): Promise<void> {
    if (this.profileForm.invalid || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const value = this.profileForm.getRawValue();
      await firstValueFrom(
        this.playersApi.update({
          firstName: value.firstName,
          lastName: value.lastName,
          birthYear: Number(value.birthYear),
          playId: value.playId,
        }),
      );
      await this.loadProfile();
      this.notice = 'Perfil atualizado.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  initials(name: string): string {
    return name
      .split(' ')
      .map((part) => part[0] ?? '')
      .slice(0, 2)
      .join('')
      .toLocaleUpperCase();
  }

  private async loadView(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      if (this.view === 'overview' || this.view === 'events') {
        await this.loadTournaments();
      }
      if (
        ['overview', 'events', 'registrations', 'payments', 'decks'].includes(
          this.view,
        )
      ) {
        await this.loadRegistrations();
      }
      if (this.view === 'profile') await this.loadProfile();
      if (this.view === 'decks') {
        const registrations = this.deckRegistrations.filter(
          (registration) => registration.deckList,
        );
        await Promise.all(
          registrations.map(async (registration) => {
            const deckList = await firstValueFrom(
              this.deckListsApi.get(registration.id),
            );
            this.deckLists[registration.id] = deckList;
          }),
        );
      }
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
  }

  private async loadTournaments(): Promise<void> {
    this.tournaments = await firstValueFrom(this.tournamentsApi.publicList());
  }

  private async loadRegistrations(): Promise<void> {
    this.registrations = await firstValueFrom(this.playersApi.registrations());
  }

  async loadProfile(): Promise<void> {
    try {
      this.profile = await firstValueFrom(this.playersApi.me());
      this.profileForm.setValue({
        firstName: this.profile.firstName,
        lastName: this.profile.lastName,
        birthYear: this.profile.birthYear,
        playId: this.profile.playId ?? '',
      });
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        this.profile = null;
        return;
      }
      this.error = getApiErrorMessage(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  private downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }
}
