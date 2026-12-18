import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  PLATFORM_ID,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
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
  AuditEntry,
  DeckList,
  DeckListVersion,
  EventType,
  MemberCandidate,
  ParticipantRegistration,
  PaymentReview,
  PaymentStatus,
  RegistrationStatus,
  StoreCreateInput,
  StoreDashboard,
  StoreMember,
  StorePaymentQueueItem,
  StoreRole,
  StoreSummary,
  StoreUpdateInput,
  Tournament,
  TournamentCreateInput,
  TournamentStatus,
  TournamentUpdateInput,
} from '../../core/api/api.models';
import { getApiErrorMessage } from '../../core/api/api-error';
import { DeckListsApiService } from '../../core/api/deck-lists-api.service';
import { ExportsApiService, ParticipantExportFormat } from '../../core/api/exports-api.service';
import { PaymentsApiService } from '../../core/api/payments-api.service';
import { StoresApiService } from '../../core/api/stores-api.service';
import { TournamentsApiService } from '../../core/api/tournaments-api.service';
import { SessionService } from '../../core/auth/session.service';

type PaymentQueueItem = StorePaymentQueueItem;

const memberRoles: StoreRole[] = [
  'STORE_OWNER',
  'STORE_ORGANIZER',
  'STORE_FINANCE',
  'STORE_JUDGE',
];

const eventTypes: EventType[] = [
  'LEAGUE_CHALLENGE',
  'LEAGUE_CUP',
  'WEEKLY_LEAGUE',
  'CASUAL',
  'CUSTOM',
];

@Component({
  standalone: true,
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule, RouterLink,
    MatButtonModule, MatCardModule, MatChipsModule, MatFormFieldModule,
    MatInputModule, MatSelectModule, MatSlideToggleModule, MatTableModule,
  ],
  styleUrl: './admin.page.scss',
  template: `
    <div class="page-heading">
      <div>
        <p class="eyebrow">PAINEL DA LOJA</p>
        <h1>{{ title }}</h1>
      </div>
      <span class="role-pill">{{ activeRoleLabel }}</span>
    </div>

    <div class="notice error-notice" *ngIf="error" role="alert">{{ error }}</div>
    <div class="notice" *ngIf="notice" role="status" aria-live="polite">{{ notice }}</div>
    <mat-card appearance="outlined" class="content-card" *ngIf="loading" role="status">Carregando dados da API...</mat-card>

    <ng-container *ngIf="!loading && !error && !store && view === 'overview'">
      <mat-card appearance="outlined" class="content-card settings-card">
      <form [formGroup]="storeCreateForm" (ngSubmit)="createStore()">
        <p class="eyebrow">COMECE POR AQUI</p>
        <h2>Cadastre sua loja</h2>
        <p class="muted">A loja será vinculada à sua conta como proprietária.</p>
        <mat-form-field appearance="outline"><mat-label>Nome da loja</mat-label>
          <input matInput formControlName="name" required>
          <mat-error *ngIf="storeCreateForm.controls.name.hasError('required')">Informe o nome da loja.</mat-error>
          <mat-error *ngIf="storeCreateForm.controls.name.hasError('maxlength')">Use até 120 caracteres.</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline"><mat-label>Identificador público (slug)</mat-label>
          <input matInput formControlName="slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*">
          <mat-error>Informe um identificador válido.</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline"><mat-label>Descrição</mat-label>
          <textarea matInput formControlName="description" rows="3"></textarea>
        </mat-form-field>
        <button mat-flat-button class="button button-primary" type="submit" [disabled]="storeCreateForm.invalid || busy">
          Criar loja
        </button>
      </form>
      </mat-card>
    </ng-container>

    <ng-container *ngIf="!loading && store">
      <ng-container *ngIf="view === 'overview'">
        <mat-card appearance="outlined" class="hero-panel store-hero">
          <div>
            <p class="eyebrow">{{ store.name }}</p>
            <h2>Visão geral da loja</h2>
            <p>Acompanhe eventos e participantes com dados atualizados da plataforma.</p>
          </div>
          <a mat-flat-button class="button button-primary" routerLink="/loja/torneios">Gerenciar torneios <span aria-hidden="true">→</span></a>
        </mat-card>
        <section class="stats-grid store-stats" *ngIf="dashboard" aria-label="Indicadores da loja">
          <mat-card appearance="outlined" class="stat-card"><span>Participantes inscritos</span><strong>{{ participantCount }}</strong><small>Em torneios desta loja</small></mat-card>
          <mat-card appearance="outlined" class="stat-card" *ngIf="canViewFinances"><span>Pagamentos aguardando análise</span><strong>{{ pendingPayments }}</strong><small>Comprovantes enviados</small></mat-card>
          <mat-card appearance="outlined" class="stat-card"><span>Torneios ativos</span><strong>{{ activeTournamentCount }}</strong><small>Publicados ou em andamento</small></mat-card>
          <mat-card appearance="outlined" class="stat-card" *ngIf="canViewDeckLists"><span>Deck lists recebidas</span><strong>{{ deckListCount }}</strong><small>Arquivos dos participantes</small></mat-card>
        </section>
        <div class="section-heading">
          <div><p class="eyebrow">AGENDA</p><h2>Próximos torneios</h2></div>
          <a class="text-link" routerLink="/loja/torneios">Ver todos <span aria-hidden="true">→</span></a>
        </div>
        <div class="card-grid">
          <mat-card appearance="outlined" class="card tournament-card" *ngFor="let tournament of upcomingTournaments">
            <div class="card-topline"><mat-chip-set aria-label="Status do torneio"><mat-chip class="success">{{ tournamentStatusLabel(tournament.status) }}</mat-chip></mat-chip-set><span class="muted small">{{ tournament.startsAt | date: 'dd MMM yyyy' }}</span></div>
            <h3>{{ tournament.name }}</h3>
            <p class="muted small">{{ tournament.format }} · {{ tournament.maxParticipants }} vagas</p>
          </mat-card>
          <mat-card appearance="outlined" class="empty-state" *ngIf="upcomingTournaments.length === 0">
            <h2>Nenhum torneio próximo</h2><p>Crie um torneio ou confira os eventos concluídos.</p>
          </mat-card>
        </div>
      </ng-container>

      <ng-container *ngIf="view === 'events'">
        <div class="section-heading">
          <div><p class="eyebrow">AGENDA DA COMUNIDADE</p><h2>Torneios da loja</h2></div>
          <button mat-flat-button class="button button-primary" type="button" *ngIf="canManageTournaments" (click)="startCreateTournament()">＋ Criar torneio</button>
        </div>
        <mat-card appearance="outlined" class="content-card settings-card tournament-form" *ngIf="showTournamentForm">
        <form [formGroup]="tournamentForm" (ngSubmit)="saveTournament()">
          <div class="section-heading compact-heading"><div><p class="eyebrow">{{ editingTournamentId ? 'ATUALIZAÇÃO' : 'NOVO EVENTO' }}</p><h2>{{ editingTournamentId ? 'Editar torneio' : 'Criar torneio' }}</h2></div></div>
          <div class="form-grid">
            <mat-form-field appearance="outline"><mat-label>Nome</mat-label><input matInput formControlName="name" required maxlength="120"><mat-error>Informe um nome válido de até 120 caracteres.</mat-error></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Formato</mat-label><input matInput formControlName="format" required maxlength="80"><mat-error>Informe um formato válido de até 80 caracteres.</mat-error></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Tipo</mat-label>
              <mat-select formControlName="eventType">
                <mat-option *ngFor="let eventType of eventTypes" [value]="eventType">{{ eventTypeLabel(eventType) }}</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Início do torneio</mat-label><input matInput type="datetime-local" formControlName="startsAt" required><mat-error>Informe o início do torneio.</mat-error></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Capacidade</mat-label><input matInput type="number" formControlName="maxParticipants" min="1" required><mat-error>Informe uma capacidade de pelo menos 1.</mat-error></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Inscrição (centavos)</mat-label><input matInput type="number" formControlName="entryFeeCents" min="0" required><mat-error>Informe um valor igual ou maior que zero.</mat-error></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Início das inscrições</mat-label><input matInput type="datetime-local" formControlName="registrationStartsAt"></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Fim das inscrições</mat-label><input matInput type="datetime-local" formControlName="registrationEndsAt"></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Prazo para pagamento (horas)</mat-label><input matInput type="number" formControlName="paymentDeadlineHours" min="1" max="720"><mat-error>Informe um prazo entre 1 e 720 horas.</mat-error></mat-form-field>
            <mat-slide-toggle formControlName="requiresDeckList">Exigir deck list</mat-slide-toggle>
            <mat-form-field appearance="outline"><mat-label>Prazo da deck list</mat-label><input matInput type="datetime-local" formControlName="deckListDeadline"></mat-form-field>
          </div>
          <mat-form-field appearance="outline"><mat-label>Descrição</mat-label><textarea matInput formControlName="description" rows="3"></textarea></mat-form-field>
          <div class="action-buttons">
            <button mat-flat-button class="button button-primary" type="submit" [disabled]="tournamentForm.invalid || busy">Salvar torneio</button>
            <button mat-stroked-button type="button" (click)="cancelTournamentForm()">Cancelar</button>
          </div>
        </form>
        </mat-card>
        <mat-card appearance="outlined" class="content-card table-card">
          <div class="table-scroll" tabindex="0" role="region" aria-label="Tabela de torneios com rolagem horizontal">
          <table mat-table [dataSource]="tournaments" aria-label="Torneios da loja">
            <ng-container matColumnDef="name"><th mat-header-cell *matHeaderCellDef>Torneio</th>
              <td mat-cell *matCellDef="let tournament"><div class="table-identity"><strong>{{ tournament.name }}</strong><small class="muted">{{ eventTypeLabel(tournament.eventType) }} · {{ tournament.format }}</small></div></td></ng-container>
            <ng-container matColumnDef="date"><th mat-header-cell *matHeaderCellDef>Data</th>
              <td mat-cell *matCellDef="let tournament">{{ tournament.startsAt | date: 'dd MMM yyyy, HH:mm' }}</td></ng-container>
            <ng-container matColumnDef="capacity"><th mat-header-cell *matHeaderCellDef>Capacidade</th>
              <td mat-cell *matCellDef="let tournament">{{ tournament.maxParticipants }}</td></ng-container>
            <ng-container matColumnDef="status"><th mat-header-cell *matHeaderCellDef>Status</th>
              <td mat-cell *matCellDef="let tournament"><mat-chip-set aria-label="Status do torneio"><mat-chip [ngClass]="tournamentStatusClass(tournament.status)">{{ tournamentStatusLabel(tournament.status) }}</mat-chip></mat-chip-set></td></ng-container>
            <ng-container matColumnDef="actions"><th mat-header-cell *matHeaderCellDef>Ações</th>
              <td mat-cell *matCellDef="let tournament"><div class="action-buttons">
                <button mat-stroked-button type="button" *ngIf="canManageTournaments && tournament.status === 'DRAFT'" (click)="editTournament(tournament)">Editar</button>
                <button mat-stroked-button type="button" *ngFor="let nextStatus of statusTransitions(tournament.status)" [disabled]="busy" (click)="changeTournamentStatus(tournament, nextStatus)">{{ tournamentStatusActionLabel(nextStatus) }}</button>
              </div></td></ng-container>
            <tr mat-header-row *matHeaderRowDef="tournamentColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: tournamentColumns"></tr>
          </table></div>
          <p class="empty-copy" *ngIf="tournaments.length === 0">Nenhum torneio encontrado para esta loja.</p>
        </mat-card>
      </ng-container>

      <ng-container *ngIf="view === 'participants'">
        <mat-card appearance="outlined" class="toolbar-card">
          <div><p class="eyebrow">INSCRIÇÕES</p><h2>Participantes</h2></div>
          <mat-form-field appearance="outline" class="compact-field"><mat-label>Torneio</mat-label>
            <mat-select [value]="selectedTournamentId" (selectionChange)="selectTournament($event.value)">
              <mat-option *ngFor="let tournament of tournaments" [value]="tournament.id">{{ tournament.name }}</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" class="participant-search"><mat-label>Buscar participante</mat-label>
            <input matInput [(ngModel)]="participantQuery" type="search">
          </mat-form-field>
        </mat-card>
        <mat-card appearance="outlined" class="content-card table-card">
          <div class="table-scroll" tabindex="0" role="region" aria-label="Tabela de participantes com rolagem horizontal">
          <table mat-table [dataSource]="filteredParticipants" aria-label="Participantes do torneio">
            <ng-container matColumnDef="player"><th mat-header-cell *matHeaderCellDef>Jogador</th>
              <td mat-cell *matCellDef="let participant"><div class="table-identity"><strong>{{ participant.firstNameSnapshot || participant.player.firstName }} {{ participant.lastNameSnapshot || participant.player.lastName }}</strong><small class="muted">{{ participant.player.user.email }}</small></div></td></ng-container>
            <ng-container matColumnDef="playId"><th mat-header-cell *matHeaderCellDef>Player ID</th>
              <td mat-cell *matCellDef="let participant" class="muted">{{ participant.playIdSnapshot || participant.player.playId || '—' }}</td></ng-container>
            <ng-container matColumnDef="registration"><th mat-header-cell *matHeaderCellDef>Inscrição</th>
              <td mat-cell *matCellDef="let participant"><mat-chip-set aria-label="Status da inscrição"><mat-chip [ngClass]="registrationStatusClass(participant.status)">{{ registrationStatusLabel(participant.status) }}</mat-chip></mat-chip-set></td></ng-container>
            <ng-container matColumnDef="payment" *ngIf="canViewFinances"><th mat-header-cell *matHeaderCellDef>Pagamento</th>
              <td mat-cell *matCellDef="let participant"><mat-chip-set *ngIf="participant.payments?.[0] as payment" aria-label="Status do pagamento"><mat-chip [ngClass]="paymentStatusClass(payment.status)">{{ paymentStatusLabel(payment.status) }}</mat-chip></mat-chip-set><span *ngIf="!participant.payments?.length" class="muted">—</span></td></ng-container>
            <ng-container matColumnDef="date"><th mat-header-cell *matHeaderCellDef>Data</th>
              <td mat-cell *matCellDef="let participant">{{ participant.createdAt | date: 'dd MMM yyyy' }}</td></ng-container>
            <tr mat-header-row *matHeaderRowDef="participantColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: participantColumns"></tr>
          </table></div>
          <p class="empty-copy" *ngIf="filteredParticipants.length === 0">Nenhum participante corresponde à busca ou ao torneio.</p>
        </mat-card>
      </ng-container>

      <ng-container *ngIf="view === 'payments'">
        <div class="section-heading">
          <div><p class="eyebrow">REVISÃO FINANCEIRA</p><h2>Fila de pagamentos</h2></div>
          <mat-chip-set aria-label="Pagamentos aguardando análise"><mat-chip class="warning">{{ pendingPayments }} aguardando análise</mat-chip></mat-chip-set>
        </div>
        <div class="stack-list">
          <mat-card appearance="outlined" class="content-card payment-row admin-payment-row" *ngFor="let item of paymentQueue; trackBy: paymentQueueId">
            <div class="player-cell"><span class="table-avatar">{{ initials(item.participant.player.firstName + ' ' + item.participant.player.lastName) }}</span>
              <div><strong>{{ item.participant.firstNameSnapshot || item.participant.player.firstName }} {{ item.participant.lastNameSnapshot || item.participant.player.lastName }}</strong><span>{{ item.tournament.name }}</span></div>
            </div>
            <div><span class="muted small">VALOR</span><strong>{{ item.participant.entryFeeCents / 100 | currency: 'BRL' }}</strong></div>
            <mat-chip-set aria-label="Status do pagamento"><mat-chip [ngClass]="paymentStatusClass(item.payment.status)">{{ paymentStatusLabel(item.payment.status) }}</mat-chip></mat-chip-set>
            <div class="action-buttons">
              <button mat-stroked-button type="button" (click)="downloadProof(item.payment)">Comprovante</button>
              <button mat-stroked-button type="button" (click)="loadReviews(item.payment.id)">Histórico</button>
              <button mat-flat-button class="button button-primary" type="button" *ngIf="item.payment.status === 'UNDER_REVIEW'" [disabled]="busy" (click)="approvePayment(item)">Aprovar</button>
              <button mat-stroked-button type="button" *ngIf="item.payment.status === 'UNDER_REVIEW'" (click)="openReject(item)">Rejeitar</button>
            </div>
            <form class="reject-form" *ngIf="rejectingPaymentId === item.payment.id" (ngSubmit)="rejectPayment(item)">
              <mat-form-field appearance="outline"><mat-label>Motivo obrigatório</mat-label><textarea matInput [(ngModel)]="rejectionReason" name="rejectionReason" required minlength="1"></textarea><mat-error>Informe o motivo da rejeição.</mat-error></mat-form-field>
              <div class="action-buttons"><button mat-flat-button class="button button-primary" type="submit" [disabled]="busy || !rejectionReason.trim()">Confirmar rejeição</button><button mat-stroked-button type="button" (click)="closeReject()">Cancelar</button></div>
            </form>
            <div class="review-history" *ngIf="reviewsByPayment[item.payment.id] as reviews">
              <p class="eyebrow">HISTÓRICO DE REVISÕES</p>
              <p *ngFor="let review of reviews">{{ paymentStatusLabel(review.status) }} · {{ review.reason || 'Aprovado' }} · {{ review.createdAt | date: 'dd MMM yyyy, HH:mm' }}</p>
            </div>
          </mat-card>
          <mat-card appearance="outlined" class="empty-state" *ngIf="paymentQueue.length === 0 && !error">
            <h2>Nenhum pagamento encontrado</h2><p>Comprovantes enviados aparecerão nesta fila.</p>
          </mat-card>
        </div>
      </ng-container>

      <ng-container *ngIf="view === 'decks'">
        <mat-card appearance="outlined" class="toolbar-card">
          <div><p class="eyebrow">ARQUIVOS DOS JOGADORES</p><h2>Deck lists recebidas</h2></div>
          <mat-form-field appearance="outline" class="compact-field"><mat-label>Torneio</mat-label>
            <mat-select [value]="selectedTournamentId" (selectionChange)="selectTournament($event.value)">
              <mat-option *ngFor="let tournament of tournaments" [value]="tournament.id">{{ tournament.name }}</mat-option>
            </mat-select>
          </mat-form-field>
        </mat-card>
        <div class="stack-list">
          <mat-card appearance="outlined" class="content-card deck-row" *ngFor="let deck of deckLists">
            <span class="file-icon">TXT</span>
            <div class="deck-info">
              <strong>{{ deck.registration?.player?.firstName }} {{ deck.registration?.player?.lastName }}</strong>
              <span>{{ deck.originalName }} · {{ deck.versions.length }} versão(ões)</span>
              <small class="muted">Player ID: {{ deck.registration?.player?.playId || '—' }}</small>
            </div>
            <div class="version-list">
              <div class="version-row" *ngFor="let version of deck.versions">
                <span>v{{ version.version }} · {{ version.createdAt | date: 'dd MMM yyyy, HH:mm' }} · {{ version.uploadedBy?.name || 'Autor não informado' }}</span>
                <button mat-button type="button" (click)="downloadDeckVersion(deck.registrationId, version)">Baixar</button>
              </div>
            </div>
          </mat-card>
          <mat-card appearance="outlined" class="empty-state" *ngIf="deckLists.length === 0">
            <h2>Nenhuma deck list encontrada</h2><p>Selecione outro torneio ou aguarde envios dos jogadores.</p>
          </mat-card>
        </div>
      </ng-container>

      <ng-container *ngIf="view === 'exports'">
        <mat-card appearance="outlined" class="toolbar-card">
          <div><p class="eyebrow">EXPORTAÇÕES</p><h2>Escolha um torneio</h2></div>
          <mat-form-field appearance="outline" class="compact-field"><mat-label>Torneio</mat-label>
            <mat-select [value]="selectedTournamentId" (selectionChange)="selectTournament($event.value)">
              <mat-option *ngFor="let tournament of tournaments" [value]="tournament.id">{{ tournament.name }}</mat-option>
            </mat-select>
          </mat-form-field>
        </mat-card>
        <div class="export-grid" *ngIf="activeTournament">
          <mat-card appearance="outlined" class="content-card export-card" *ngIf="canExportParticipants">
            <span class="feature-icon purple-icon">⇩</span>
            <p class="eyebrow">PLAY! POKÉMON TOM</p><h2>Participantes</h2>
            <p class="muted">Gere somente formatos suportados pela API.</p>
            <div class="action-buttons export-actions">
              <button mat-flat-button class="button button-primary" type="button" [disabled]="busy" (click)="exportParticipants('tom')">Baixar TOM CSV</button>
              <button mat-stroked-button type="button" [disabled]="busy" (click)="exportParticipants('csv')">Baixar CSV</button>
              <button mat-stroked-button type="button" [disabled]="busy" (click)="exportParticipants('xlsx')">Baixar XLSX</button>
            </div>
          </mat-card>
          <mat-card appearance="outlined" class="content-card export-card" *ngIf="canExportDeckLists">
            <span class="feature-icon green-icon">▤</span>
            <p class="eyebrow">ARQUIVOS DE EVENTO</p><h2>Deck lists</h2>
            <p class="muted">Baixe o pacote ZIP disponibilizado pelo backend.</p>
            <button mat-stroked-button type="button" [disabled]="busy" (click)="exportDeckLists()">Baixar ZIP de deck lists</button>
          </mat-card>
        </div>
      </ng-container>

      <ng-container *ngIf="view === 'settings'">
        <mat-card appearance="outlined" class="content-card settings-card">
        <form [formGroup]="storeForm" (ngSubmit)="saveStoreSettings()">
          <div class="section-heading compact-heading"><div><p class="eyebrow">IDENTIDADE E PAGAMENTO</p><h2>Configurações da loja</h2></div></div>
          <mat-form-field appearance="outline"><mat-label>Nome da loja</mat-label><input matInput formControlName="name" required><mat-error>Informe o nome da loja.</mat-error></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Identificador público</mat-label><input matInput formControlName="slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*"><mat-error>Informe um identificador válido.</mat-error></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Descrição</mat-label><textarea matInput formControlName="description" rows="3"></textarea></mat-form-field>
          <div class="form-grid">
            <mat-form-field appearance="outline"><mat-label>Endereço</mat-label><input matInput formControlName="address"></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Cidade</mat-label><input matInput formControlName="city"></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Estado (UF)</mat-label><input matInput formControlName="state" maxlength="2"><mat-error>Use até 2 caracteres.</mat-error></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Chave PIX</mat-label><input matInput formControlName="pixKey"></mat-form-field>
          </div>
          <mat-form-field appearance="outline"><mat-label>Instruções de pagamento</mat-label><textarea matInput formControlName="pixInstructions" rows="3"></textarea></mat-form-field>
          <div class="settings-footer">
            <p class="muted small">Dados financeiros são visíveis somente a papéis autorizados.</p>
            <button mat-flat-button class="button button-primary" type="submit" [disabled]="storeForm.invalid || busy">Salvar alterações</button>
          </div>
        </form>
        </mat-card>

        <mat-card appearance="outlined" class="content-card members-card" *ngIf="canManageMembers">
          <div class="section-heading compact-heading"><div><p class="eyebrow">ACESSO À LOJA</p><h2>Funcionários e permissões</h2></div></div>
          <form class="member-search" [formGroup]="memberSearchForm" (ngSubmit)="findMemberCandidate()">
            <mat-form-field appearance="outline"><mat-label>E-mail de uma conta existente</mat-label>
              <input matInput formControlName="email" type="email" required><mat-error>Informe um e-mail válido.</mat-error>
            </mat-form-field>
            <button mat-stroked-button type="submit" [disabled]="memberSearchForm.invalid || busy">Buscar conta</button>
          </form>
          <mat-card appearance="outlined" class="candidate-card" *ngIf="memberCandidate">
            <div><strong>{{ memberCandidate.name }}</strong><span class="muted">{{ memberCandidate.email }}</span></div>
            <mat-form-field appearance="outline"><mat-label>Papel</mat-label>
              <mat-select [(ngModel)]="candidateRole" [ngModelOptions]="{standalone: true}">
                <mat-option *ngFor="let role of memberRoles" [value]="role">{{ roleLabel(role) }}</mat-option>
              </mat-select>
            </mat-form-field>
            <button mat-flat-button class="button button-primary" type="button"
              [disabled]="busy || memberCandidate.alreadyMember" (click)="addMember()">
              {{ memberCandidate.alreadyMember ? 'Já é funcionário' : 'Adicionar funcionário' }}
            </button>
          </mat-card>
          <div class="table-scroll" tabindex="0" role="region" aria-label="Tabela de funcionários com rolagem horizontal">
          <table mat-table [dataSource]="members" aria-label="Funcionários e permissões">
            <ng-container matColumnDef="member"><th mat-header-cell *matHeaderCellDef>Funcionário</th>
              <td mat-cell *matCellDef="let member"><div class="table-identity"><strong>{{ member.user.name }}</strong><small class="muted">{{ member.user.email }}</small></div></td></ng-container>
            <ng-container matColumnDef="role"><th mat-header-cell *matHeaderCellDef>Papel</th>
              <td mat-cell *matCellDef="let member"><mat-form-field appearance="outline" class="member-role">
                <mat-label>Papel</mat-label>
                <mat-select [value]="member.role" [attr.aria-label]="'Papel de ' + member.user.name" (selectionChange)="updateMemberRole(member, $event.value)">
                  <mat-option *ngFor="let role of memberRoles" [value]="role">{{ roleLabel(role) }}</mat-option>
                </mat-select>
              </mat-form-field></td></ng-container>
            <ng-container matColumnDef="actions"><th mat-header-cell *matHeaderCellDef>Ações</th>
              <td mat-cell *matCellDef="let member"><button mat-button type="button" [disabled]="busy || member.role === 'STORE_OWNER' && ownerCount <= 1" (click)="removeMember(member)">Remover</button></td></ng-container>
            <tr mat-header-row *matHeaderRowDef="memberColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: memberColumns"></tr>
          </table></div>
          <p class="empty-copy" *ngIf="members.length === 0">Nenhum funcionário adicional.</p>
        </mat-card>

        <mat-card appearance="outlined" class="content-card audit-card" *ngIf="auditEntries.length">
          <div class="section-heading compact-heading"><div><p class="eyebrow">AUDITORIA</p><h2>Atividade recente</h2></div></div>
          <div class="activity-row" *ngFor="let entry of auditEntries">
            <span class="activity-icon purple-icon">◷</span>
            <p><strong>{{ entry.action }}</strong><span>{{ entry.entityType }} · {{ entry.entityId }}</span></p>
            <small>{{ entry.createdAt | date: 'dd MMM, HH:mm' }}</small>
          </div>
        </mat-card>
      </ng-container>
    </ng-container>
  `,
})
export class AdminPage {
  private readonly route = inject(ActivatedRoute);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly formBuilder = inject(FormBuilder);
  private readonly storesApi = inject(StoresApiService);
  private readonly tournamentsApi = inject(TournamentsApiService);
  private readonly paymentsApi = inject(PaymentsApiService);
  private readonly deckListsApi = inject(DeckListsApiService);
  private readonly exportsApi = inject(ExportsApiService);
  private paymentQueueRequest = 0;
  readonly session = inject(SessionService);

  readonly eventTypes = eventTypes;
  readonly memberRoles = memberRoles;
  readonly tournamentColumns = ['name', 'date', 'capacity', 'status', 'actions'];
  readonly memberColumns = ['member', 'role', 'actions'];
  readonly storeCreateForm = this.formBuilder.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    slug: ['', [Validators.required, Validators.pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)]],
    description: [''],
  });
  readonly tournamentForm = this.formBuilder.nonNullable.group({
    name: ['', Validators.required],
    description: [''],
    startsAt: ['', Validators.required],
    maxParticipants: [32, [Validators.required, Validators.min(1)]],
    entryFeeCents: [0, [Validators.required, Validators.min(0)]],
    format: ['Standard', Validators.required],
    eventType: ['CUSTOM' as EventType, Validators.required],
    registrationStartsAt: [''],
    registrationEndsAt: [''],
    requiresDeckList: [false],
    deckListDeadline: [''],
    paymentDeadlineHours: [120, [Validators.min(1), Validators.max(720)]],
  });
  readonly storeForm = this.formBuilder.nonNullable.group({
    name: ['', Validators.required],
    slug: ['', Validators.required],
    description: [''],
    address: [''],
    city: [''],
    state: [''],
    pixKey: [''],
    pixInstructions: [''],
  });
  readonly memberSearchForm = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  view = 'overview';
  title = 'Dashboard';
  loading = false;
  busy = false;
  error = '';
  notice = '';
  store: StoreSummary | null = null;
  tournaments: Tournament[] = [];
  participants: ParticipantRegistration[] = [];
  storePaymentQueue: PaymentQueueItem[] = [];
  dashboard: StoreDashboard | null = null;
  deckLists: DeckList[] = [];
  members: StoreMember[] = [];
  auditEntries: AuditEntry[] = [];
  reviewsByPayment: Record<string, PaymentReview[] | undefined> = {};
  memberCandidate: MemberCandidate | null = null;
  candidateRole: StoreRole = 'STORE_ORGANIZER';
  selectedTournamentId = '';
  participantQuery = '';
  showTournamentForm = false;
  editingTournamentId: string | null = null;
  rejectingPaymentId: string | null = null;
  rejectionReason = '';
  private overviewRequest = 0;
  private requestedOverviewStoreId: string | null = null;

  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data) => {
        this.view = String(data['view'] ?? 'overview');
        this.title = String(data['title'] ?? 'Dashboard');
        this.error = '';
        this.notice = '';
        if (isPlatformBrowser(this.platformId)) void this.loadView();
      });
    if (isPlatformBrowser(this.platformId)) {
      effect(() => {
        const storeId = this.session.activeStoreId();
        if (this.view === 'overview' && storeId !== this.requestedOverviewStoreId) {
          untracked(() => void this.loadView());
        }
      });
    }
  }

  get canViewFinances(): boolean {
    return this.session.canAccessStore(['STORE_OWNER', 'STORE_FINANCE']);
  }

  get canViewDeckLists(): boolean {
    return this.session.canAccessStore([
      'STORE_OWNER',
      'STORE_ORGANIZER',
      'STORE_JUDGE',
    ]);
  }

  get canManageTournaments(): boolean {
    return this.session.canAccessStore(['STORE_OWNER', 'STORE_ORGANIZER']);
  }

  get canManageMembers(): boolean {
    return this.session.canAccessStore(['STORE_OWNER']);
  }

  get canExportParticipants(): boolean {
    return this.session.canAccessStore(['STORE_OWNER', 'STORE_FINANCE']);
  }

  get canExportDeckLists(): boolean {
    return this.session.canAccessStore([
      'STORE_OWNER',
      'STORE_ORGANIZER',
      'STORE_JUDGE',
    ]);
  }

  get activeRoleLabel(): string {
    return this.session.user()?.platformRole ??
      this.store?.memberRole ??
      'MEMBRO';
  }

  get activeTournament(): Tournament | null {
    return this.tournaments.find(
      (tournament) => tournament.id === this.selectedTournamentId,
    ) ?? null;
  }

  get filteredParticipants(): ParticipantRegistration[] {
    const term = this.participantQuery.trim().toLocaleLowerCase();
    return this.participants.filter((participant) =>
      `${participant.player.firstName} ${participant.player.lastName} ${participant.player.user.email} ${participant.player.playId ?? ''}`
        .toLocaleLowerCase()
        .includes(term),
    );
  }

  get participantColumns(): string[] {
    return this.canViewFinances
      ? ['player', 'playId', 'registration', 'payment', 'date']
      : ['player', 'playId', 'registration', 'date'];
  }

  get paymentQueue(): PaymentQueueItem[] {
    return this.storePaymentQueue;
  }

  paymentQueueId(_index: number, item: PaymentQueueItem): string {
    return item.payment.id;
  }

  get pendingPayments(): number {
    if (this.view === 'overview') return this.dashboard?.pendingPayments ?? 0;
    return this.paymentQueue.filter(
      (item) => item.payment.status === 'UNDER_REVIEW',
    ).length;
  }

  get participantCount(): number {
    return this.dashboard?.participantCount ?? 0;
  }

  get activeTournamentCount(): number {
    return this.tournaments.filter(
      (tournament) =>
        tournament.status === 'PUBLISHED' ||
        tournament.status === 'IN_PROGRESS',
    ).length;
  }

  get deckListCount(): number {
    return this.dashboard?.deckListCount ?? 0;
  }

  get upcomingTournaments(): Tournament[] {
    const now = Date.now();
    return this.tournaments
      .filter(
        (tournament) =>
          tournament.status === 'PUBLISHED' &&
          new Date(tournament.startsAt).getTime() >= now,
      )
      .slice(0, 3);
  }

  get ownerCount(): number {
    return this.members.filter((member) => member.role === 'STORE_OWNER').length;
  }

  async selectTournament(tournamentId: string): Promise<void> {
    this.selectedTournamentId = tournamentId;
    this.participantQuery = '';
    this.error = '';
    try {
      if (this.view === 'participants') await this.loadParticipants();
      if (this.view === 'decks') await this.loadDeckLists();
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  startCreateTournament(): void {
    this.editingTournamentId = null;
    this.tournamentForm.reset({
      name: '',
      description: '',
      startsAt: '',
      maxParticipants: 32,
      entryFeeCents: 0,
      format: 'Standard',
      eventType: 'CUSTOM',
      registrationStartsAt: '',
      registrationEndsAt: '',
      requiresDeckList: false,
      deckListDeadline: '',
      paymentDeadlineHours: 120,
    });
    this.showTournamentForm = true;
  }

  editTournament(tournament: Tournament): void {
    this.editingTournamentId = tournament.id;
    this.tournamentForm.reset({
      name: tournament.name,
      description: tournament.description ?? '',
      startsAt: this.toLocalDateTime(tournament.startsAt),
      maxParticipants: tournament.maxParticipants,
      entryFeeCents: tournament.entryFeeCents,
      format: tournament.format,
      eventType: tournament.eventType,
      registrationStartsAt: this.toLocalDateTime(tournament.registrationStartsAt),
      registrationEndsAt: this.toLocalDateTime(tournament.registrationEndsAt),
      requiresDeckList: tournament.requiresDeckList,
      deckListDeadline: this.toLocalDateTime(tournament.deckListDeadline),
      paymentDeadlineHours: tournament.paymentDeadlineHours,
    });
    this.showTournamentForm = true;
  }

  cancelTournamentForm(): void {
    this.showTournamentForm = false;
    this.editingTournamentId = null;
  }

  async saveTournament(): Promise<void> {
    if (this.tournamentForm.invalid || !this.store || this.busy) return;
    this.busy = true;
    this.error = '';
    const value = this.tournamentForm.getRawValue();
    try {
      if (this.editingTournamentId) {
        const input: TournamentUpdateInput = {
          name: value.name,
          description: value.description || null,
          startsAt: this.toIso(value.startsAt),
          maxParticipants: Number(value.maxParticipants),
          entryFeeCents: Number(value.entryFeeCents),
          format: value.format,
          eventType: value.eventType,
          registrationStartsAt: value.registrationStartsAt
            ? this.toIso(value.registrationStartsAt)
            : null,
          registrationEndsAt: value.registrationEndsAt
            ? this.toIso(value.registrationEndsAt)
            : null,
          requiresDeckList: value.requiresDeckList,
          deckListDeadline: value.deckListDeadline
            ? this.toIso(value.deckListDeadline)
            : null,
          paymentDeadlineHours: Number(value.paymentDeadlineHours),
        };
        await firstValueFrom(
          this.tournamentsApi.update(this.editingTournamentId, input),
        );
        this.notice = 'Torneio atualizado.';
      } else {
        const input: TournamentCreateInput = {
          storeId: this.store.id,
          name: value.name,
          description: value.description || null,
          startsAt: this.toIso(value.startsAt),
          maxParticipants: Number(value.maxParticipants),
          entryFeeCents: Number(value.entryFeeCents),
          format: value.format,
          eventType: value.eventType,
          registrationStartsAt: value.registrationStartsAt
            ? this.toIso(value.registrationStartsAt)
            : undefined,
          registrationEndsAt: value.registrationEndsAt
            ? this.toIso(value.registrationEndsAt)
            : undefined,
          requiresDeckList: value.requiresDeckList,
          deckListDeadline: value.deckListDeadline
            ? this.toIso(value.deckListDeadline)
            : undefined,
          paymentDeadlineHours: Number(value.paymentDeadlineHours),
        };
        await firstValueFrom(this.tournamentsApi.create(input));
        this.notice = 'Torneio criado como rascunho.';
      }
      this.showTournamentForm = false;
      this.editingTournamentId = null;
      await this.loadTournaments();
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  statusTransitions(status: TournamentStatus): TournamentStatus[] {
    const transitions: Record<TournamentStatus, TournamentStatus[]> = {
      DRAFT: ['PUBLISHED', 'CANCELLED'],
      PUBLISHED: ['IN_PROGRESS', 'CANCELLED'],
      IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
      COMPLETED: [],
      CANCELLED: [],
    };
    return transitions[status];
  }

  async changeTournamentStatus(
    tournament: Tournament,
    status: TournamentStatus,
  ): Promise<void> {
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(
        this.tournamentsApi.updateStatus(tournament.id, status),
      );
      await this.loadTournaments();
      this.notice = `Status atualizado para ${this.tournamentStatusLabel(status)}.`;
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  tournamentStatusLabel(status: TournamentStatus): string {
    const labels: Record<TournamentStatus, string> = {
      DRAFT: 'Rascunho',
      PUBLISHED: 'Publicado',
      IN_PROGRESS: 'Em andamento',
      COMPLETED: 'Concluído',
      CANCELLED: 'Cancelado',
    };
    return labels[status];
  }

  tournamentStatusActionLabel(status: TournamentStatus): string {
    return status === 'PUBLISHED'
      ? 'Publicar'
      : status === 'IN_PROGRESS'
        ? 'Iniciar'
        : status === 'COMPLETED'
          ? 'Concluir'
          : 'Cancelar';
  }

  tournamentStatusClass(status: TournamentStatus): string {
    if (status === 'PUBLISHED' || status === 'COMPLETED') return 'success';
    if (status === 'DRAFT' || status === 'IN_PROGRESS') return 'warning';
    return '';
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

  eventTypeLabel(eventType: EventType): string {
    const labels: Record<EventType, string> = {
      LEAGUE_CHALLENGE: 'League Challenge',
      LEAGUE_CUP: 'League Cup',
      WEEKLY_LEAGUE: 'Weekly League',
      CASUAL: 'Casual',
      CUSTOM: 'Personalizado',
    };
    return labels[eventType];
  }

  roleLabel(role: StoreRole): string {
    const labels: Record<StoreRole, string> = {
      STORE_OWNER: 'Proprietário',
      STORE_ORGANIZER: 'Organizador',
      STORE_FINANCE: 'Financeiro',
      STORE_JUDGE: 'Juiz',
    };
    return labels[role];
  }

  initials(name: string): string {
    return name.split(' ').map((part) => part[0] ?? '').slice(0, 2).join('').toLocaleUpperCase();
  }

  openReject(item: PaymentQueueItem): void {
    this.rejectingPaymentId = item.payment.id;
    this.rejectionReason = '';
  }

  closeReject(): void {
    this.rejectingPaymentId = null;
    this.rejectionReason = '';
  }

  async approvePayment(item: PaymentQueueItem): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(this.paymentsApi.approve(item.payment.id));
      await this.loadPaymentQueue();
      this.notice = 'Pagamento aprovado e inscrição atualizada.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async rejectPayment(item: PaymentQueueItem): Promise<void> {
    if (this.busy) return;
    const reason = this.rejectionReason.trim();
    if (!reason) {
      this.error = 'Informe o motivo da rejeição.';
      return;
    }
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(this.paymentsApi.reject(item.payment.id, reason));
      this.closeReject();
      await this.loadPaymentQueue();
      this.notice = 'Pagamento rejeitado e motivo registrado.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async loadReviews(paymentId: string): Promise<void> {
    this.error = '';
    try {
      const reviews = await firstValueFrom(
        this.paymentsApi.reviews(paymentId),
      );
      this.reviewsByPayment = {
        ...this.reviewsByPayment,
        [paymentId]: reviews,
      };
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  async downloadProof(payment: PaymentQueueItem['payment']): Promise<void> {
    if (!payment.id) return;
    try {
      const blob = await firstValueFrom(this.paymentsApi.proof(payment.id));
      this.downloadBlob(blob, payment.proofOriginalName || 'comprovante');
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  async downloadDeckVersion(
    registrationId: string,
    version: DeckListVersion,
  ): Promise<void> {
    try {
      const blob = await firstValueFrom(
        this.deckListsApi.downloadVersion(registrationId, version.version),
      );
      this.downloadBlob(blob, version.originalName);
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  async exportParticipants(format: ParticipantExportFormat): Promise<void> {
    if (!this.selectedTournamentId) return;
    this.busy = true;
    this.error = '';
    try {
      const blob = await firstValueFrom(
        this.exportsApi.participants(this.selectedTournamentId, format),
      );
      const filename =
        format === 'tom'
          ? 'participantes-tom.csv'
          : format === 'csv'
            ? 'participantes.csv'
            : 'participantes.xlsx';
      this.downloadBlob(blob, filename);
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async exportDeckLists(): Promise<void> {
    if (!this.selectedTournamentId) return;
    this.busy = true;
    this.error = '';
    try {
      const blob = await firstValueFrom(
        this.exportsApi.deckLists(this.selectedTournamentId),
      );
      this.downloadBlob(blob, 'deck-lists.zip');
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async saveStoreSettings(): Promise<void> {
    if (!this.store || this.storeForm.invalid || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const input: StoreUpdateInput = this.storeForm.getRawValue();
      this.store = await firstValueFrom(
        this.storesApi.update(this.store.id, input),
      );
      await this.session.loadStores(true);
      this.notice = 'Configurações da loja atualizadas.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async findMemberCandidate(): Promise<void> {
    if (!this.store || this.memberSearchForm.invalid) return;
    this.busy = true;
    this.error = '';
    this.memberCandidate = null;
    try {
      this.memberCandidate = await firstValueFrom(
        this.storesApi.findMemberCandidate(
          this.store.id,
          this.memberSearchForm.getRawValue().email,
        ),
      );
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async addMember(): Promise<void> {
    if (!this.store || !this.memberCandidate || this.memberCandidate.alreadyMember) return;
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(
        this.storesApi.addMember(
          this.store.id,
          this.memberCandidate.id,
          this.candidateRole,
        ),
      );
      this.memberCandidate = null;
      this.memberSearchForm.reset({ email: '' });
      await this.loadMembers();
      this.notice = 'Funcionário adicionado à loja.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async updateMemberRole(member: StoreMember, role: StoreRole): Promise<void> {
    if (!this.store) return;
    if (!memberRoles.includes(role) || role === member.role) return;
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(
        this.storesApi.updateMember(this.store.id, member.id, role),
      );
      await this.loadMembers();
      this.notice = 'Permissão do funcionário atualizada.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
      await this.loadMembers();
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async removeMember(member: StoreMember): Promise<void> {
    if (!this.store) return;
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(this.storesApi.removeMember(this.store.id, member.id));
      await this.loadMembers();
      this.notice = 'Funcionário removido da loja.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async createStore(): Promise<void> {
    if (this.storeCreateForm.invalid || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const input: StoreCreateInput = this.storeCreateForm.getRawValue();
      const created = await firstValueFrom(this.storesApi.create(input));
      await this.session.loadStores(true);
      this.session.selectStore(created.id);
      this.store = created;
      await this.loadView();
      this.notice = 'Loja criada. Você é o proprietário.';
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  private async loadView(): Promise<void> {
    if (this.view === 'overview') {
      await this.loadOverview();
      return;
    }
    this.loading = true;
    this.error = '';
    if (this.view === 'payments') this.storePaymentQueue = [];
    try {
      this.store = this.session.activeStore();
      if (!this.store) {
        this.tournaments = [];
        return;
      }
      this.store = await firstValueFrom(this.storesApi.get(this.store.id));
      if (this.view === 'events' ||
          this.view === 'participants' ||
          this.view === 'decks' || this.view === 'exports') {
        await this.loadTournaments();
      }
      if (this.view === 'participants') await this.loadParticipants();
      if (this.view === 'payments') await this.loadPaymentQueue();
      if (this.view === 'decks') await this.loadDeckLists();
      if (this.view === 'settings' && this.canManageMembers) {
        await Promise.all([this.loadMembers(), this.loadAudit()]);
      }
      if (this.view === 'settings') this.setStoreForm();
    } catch (error: unknown) {
      this.error = getApiErrorMessage(error);
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
  }

  private async loadOverview(): Promise<void> {
    const requestId = ++this.overviewRequest;
    let storeId = this.session.activeStoreId();
    this.requestedOverviewStoreId = storeId;
    this.loading = true;
    this.error = '';
    this.dashboard = null;
    this.store = null;
    const isCurrent = () =>
      requestId === this.overviewRequest && this.session.activeStoreId() === storeId;
    try {
      await this.session.loadStores();
      if (requestId !== this.overviewRequest) return;
      const store = this.session.activeStore();
      storeId = store?.id ?? null;
      this.requestedOverviewStoreId = storeId;
      if (!store) {
        this.store = null;
        this.tournaments = [];
        return;
      }
      const details = await firstValueFrom(this.storesApi.get(store.id));
      if (!isCurrent()) return;
      const tournaments = await firstValueFrom(this.tournamentsApi.forStore(store.id));
      if (!isCurrent()) return;
      const dashboard = await firstValueFrom(this.storesApi.dashboard(store.id));
      if (!isCurrent()) return;
      this.store = details;
      this.tournaments = tournaments;
      if (!tournaments.some((tournament) => tournament.id === this.selectedTournamentId)) {
        this.selectedTournamentId = tournaments[0]?.id ?? '';
      }
      this.dashboard = dashboard;
    } catch (error: unknown) {
      if (isCurrent()) this.error = getApiErrorMessage(error);
    } finally {
      if (isCurrent()) {
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    }
  }

  private async loadTournaments(): Promise<void> {
    if (!this.store) return;
    this.tournaments = await firstValueFrom(
      this.tournamentsApi.forStore(this.store.id),
    );
    if (
      !this.tournaments.some(
        (tournament) => tournament.id === this.selectedTournamentId,
      )
    ) {
      this.selectedTournamentId = this.tournaments[0]?.id ?? '';
    }
  }

  private async loadParticipants(): Promise<void> {
    const tournament = this.selectedTournamentId;
    if (!tournament) {
      this.participants = [];
      return;
    }
    this.participants = await firstValueFrom(
      this.tournamentsApi.participants(tournament),
    );
  }

  private async loadPaymentQueue(): Promise<void> {
    if (!this.store) return;
    const storeId = this.store.id;
    const requestId = ++this.paymentQueueRequest;
    this.storePaymentQueue = [];
    const queue = await firstValueFrom(this.paymentsApi.storeQueue(storeId));
    if (this.store?.id === storeId && this.session.activeStore()?.id === storeId && requestId === this.paymentQueueRequest) {
      this.storePaymentQueue = queue;
    }
  }

  private async loadDeckLists(): Promise<void> {
    if (!this.selectedTournamentId) {
      this.deckLists = [];
      return;
    }
    this.deckLists = await firstValueFrom(
      this.deckListsApi.forTournament(this.selectedTournamentId),
    );
  }

  private async loadMembers(): Promise<void> {
    if (!this.store) return;
    this.members = await firstValueFrom(this.storesApi.members(this.store.id));
  }

  private async loadAudit(): Promise<void> {
    if (!this.store) return;
    this.auditEntries = await firstValueFrom(
      this.storesApi.audit(this.store.id),
    );
  }

  private setStoreForm(): void {
    if (!this.store) return;
    this.storeForm.reset({
      name: this.store.name,
      slug: this.store.slug,
      description: this.store.description ?? '',
      address: this.store.address ?? '',
      city: this.store.city ?? '',
      state: this.store.state ?? '',
      pixKey: this.store.pixKey ?? '',
      pixInstructions: this.store.pixInstructions ?? '',
    });
  }

  private toIso(value: string): string {
    return new Date(value).toISOString();
  }

  private toLocalDateTime(value: string | null): string {
    if (!value) return '';
    const date = new Date(value);
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
    return localDate.toISOString().slice(0, 16);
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
