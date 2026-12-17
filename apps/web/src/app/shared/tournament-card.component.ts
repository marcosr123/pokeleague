import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Tournament } from '../core/api/api.models';

@Component({
  selector: 'app-tournament-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <article class="card tournament-card">
      <div class="card-topline">
        <span class="pill" [class.warning]="isFewSeats" [class.success]="!isFewSeats">
          {{ isFewSeats ? 'Poucas vagas' : (isOpen ? 'Inscrições abertas' : statusLabel) }}
        </span>
        <span class="muted small">{{ tournament.startsAt | date: 'dd MMM, yyyy' }}</span>
      </div>
      <h3>{{ tournament.name }}</h3>
      <p class="muted small">
        {{ tournament.store.name }} · {{ tournament.format }}
      </p>
      <div class="card-meta">
        <span class="muted small">
          {{ occupied }}/{{ tournament.maxParticipants }} participantes
        </span>
        <strong>{{ tournament.entryFeeCents / 100 | currency: 'BRL' }}</strong>
      </div>
      <div
        class="progress"
        role="progressbar"
        [attr.aria-valuenow]="occupancy"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <span [style.width.%]="occupancy"></span>
      </div>
      <div class="card-meta">
        <span class="muted small">{{ remaining }} vagas restantes</span>
        <button class="button button-small" type="button" (click)="details.emit(tournament)">
          Detalhes
        </button>
      </div>
    </article>
  `,
})
export class TournamentCardComponent {
  @Input({ required: true }) tournament!: Tournament;
  @Output() details = new EventEmitter<Tournament>();

  get occupied(): number {
    return this.tournament.occupiedParticipants ?? 0;
  }

  get remaining(): number {
    return Math.max(0, this.tournament.maxParticipants - this.occupied);
  }

  get occupancy(): number {
    return this.tournament.maxParticipants > 0
      ? Math.min(
          100,
          Math.round((this.occupied / this.tournament.maxParticipants) * 100),
        )
      : 0;
  }

  get isFewSeats(): boolean {
    return this.remaining > 0 && this.remaining <= 5;
  }

  get isOpen(): boolean {
    const now = Date.now();
    return (
      this.tournament.status === 'PUBLISHED' &&
      this.remaining > 0 &&
      (!this.tournament.registrationStartsAt ||
        new Date(this.tournament.registrationStartsAt).getTime() <= now) &&
      (!this.tournament.registrationEndsAt ||
        new Date(this.tournament.registrationEndsAt).getTime() > now)
    );
  }

  get statusLabel(): string {
    return this.tournament.status === 'IN_PROGRESS'
      ? 'Em andamento'
      : this.tournament.status === 'COMPLETED'
        ? 'Concluído'
        : this.tournament.status === 'CANCELLED'
          ? 'Cancelado'
          : 'Inscrições encerradas';
  }
}
