import { PLATFORM_ID } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, Subject } from 'rxjs';
import { DeckList, PaymentRecord, Tournament, TournamentRegistration } from '../../core/api/api.models';
import { DeckListsApiService } from '../../core/api/deck-lists-api.service';
import { PaymentsApiService } from '../../core/api/payments-api.service';
import { PlayersApiService } from '../../core/api/players-api.service';
import { RegistrationsApiService } from '../../core/api/registrations-api.service';
import { TournamentsApiService } from '../../core/api/tournaments-api.service';
import { SessionService } from '../../core/auth/session.service';
import { TournamentCardComponent } from '../../shared/tournament-card.component';
import { PlayerPage } from './player.page';

describe('PlayerPage', () => {
  let page: PlayerPage;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PlayerPage],
      providers: [
        { provide: PLATFORM_ID, useValue: 'server' },
        { provide: ActivatedRoute, useValue: { data: of({ view: 'payments' }) } },
        { provide: DeckListsApiService, useValue: { upload: jest.fn(), get: jest.fn() } },
        { provide: PaymentsApiService, useValue: { uploadProof: jest.fn() } },
        { provide: PlayersApiService, useValue: { registrations: jest.fn() } },
        { provide: RegistrationsApiService, useValue: {} },
        { provide: TournamentsApiService, useValue: {} },
        { provide: SessionService, useValue: {} },
      ],
    });
    page = TestBed.createComponent(PlayerPage).componentInstance;
  });

  it('allows a new proof or a resubmission after rejection', () => {
    expect(
      page.canUploadProof({ status: 'PENDING_PAYMENT', payments: [] }),
    ).toBe(true);
    expect(
      page.canUploadProof({
        status: 'PENDING_PAYMENT',
        payments: [{ status: 'REJECTED' }],
      }),
    ).toBe(true);
  });

  it('blocks proof uploads while a payment is in review or already approved', () => {
    expect(
      page.canUploadProof({
        status: 'PENDING_PAYMENT',
        payments: [{ status: 'UNDER_REVIEW' }],
      }),
    ).toBe(false);
    expect(
      page.canUploadProof({
        status: 'PENDING_PAYMENT',
        payments: [{ status: 'APPROVED' }],
      }),
    ).toBe(false);
    expect(
      page.canUploadProof({ status: 'CONFIRMED', payments: [] }),
    ).toBe(false);
  });

  it('reloads the complete deck history after replacing a version', async () => {
    const registration = { id: 'registration' } as TournamentRegistration;
    const version = {
      id: 'v1', version: 1, originalName: 'one.txt', mimeType: 'text/plain',
      fileSize: 1, sha256: null, uploadedById: null, createdAt: '2029-01-01',
    };
    const history: DeckList = {
      id: 'deck', registrationId: registration.id, originalName: 'two.txt',
      mimeType: 'text/plain', fileSize: 1, status: 'REPLACED',
      submittedAt: '2029-01-01', updatedAt: '2029-01-02',
      versions: [version, { ...version, id: 'v2', version: 2, originalName: 'two.txt' }],
    };
    const decks = TestBed.inject(DeckListsApiService);
    jest.mocked(decks.upload).mockReturnValue(of({ ...history, versions: [history.versions[1]] }));
    jest.mocked(decks.get).mockReturnValue(of(history));
    jest.mocked(TestBed.inject(PlayersApiService).registrations).mockReturnValue(of([]));
    page.deckFiles[registration.id] = new File(['deck'], 'two.txt', { type: 'text/plain' });

    await page.uploadDeckList(registration);

    expect(decks.get).toHaveBeenCalledWith(registration.id);
    expect(page.deckLists[registration.id].versions).toHaveLength(2);
  });

  it('shows upload progress and success and prevents duplicate proof submissions', async () => {
    const fixture = TestBed.createComponent(PlayerPage);
    const component = fixture.componentInstance;
    const registration = {
      id: 'registration', status: 'PENDING_PAYMENT', entryFeeCents: 1500,
      payments: [], paymentDeadline: null,
      tournament: { name: 'Evento', store: { name: 'Loja' } },
    } as TournamentRegistration;
    component.registrations = [registration];
    component.proofFiles[registration.id] = new File(['%PDF-1.7'], 'proof.pdf', { type: 'application/pdf' });
    const upload = new Subject<PaymentRecord>();
    const payments = TestBed.inject(PaymentsApiService);
    jest.mocked(payments.uploadProof).mockReturnValue(upload);
    jest.mocked(TestBed.inject(PlayersApiService).registrations).mockReturnValue(of([]));
    const first = component.uploadProof(registration);
    await component.uploadProof(registration);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Enviando comprovante...');
    expect(jest.mocked(payments.uploadProof)).toHaveBeenCalledTimes(1);
    upload.next({} as PaymentRecord);
    await first;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Comprovante enviado para análise.');
    expect(component.busy).toBe(false);
  });

  it('shows a deck upload error and prevents duplicate submissions while loading', async () => {
    const fixture = TestBed.createComponent(PlayerPage);
    const component = fixture.componentInstance;
    component.view = 'decks';
    const registration = {
      id: 'registration', deckList: null, payments: [],
      tournament: { name: 'Evento', store: { name: 'Loja' }, requiresDeckList: true },
    } as TournamentRegistration;
    component.registrations = [registration];
    component.deckFiles[registration.id] = new File(['deck'], 'deck.txt', { type: 'text/plain' });
    const upload = new Subject<DeckList>();
    const decks = TestBed.inject(DeckListsApiService);
    jest.mocked(decks.upload).mockReturnValue(upload);
    const first = component.uploadDeckList(registration);
    await component.uploadDeckList(registration);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Enviando deck list...');
    expect(jest.mocked(decks.upload)).toHaveBeenCalledTimes(1);
    upload.error(new HttpErrorResponse({ status: 400, error: { message: 'Arquivo inválido.' } }));
    await first;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Arquivo inválido.');
    expect(component.busy).toBe(false);
  });

  it('displays prices in reais rather than cents on payment and tournament views', () => {
    const tournament: Tournament = {
      id: 'tournament', storeId: 'store', name: 'Evento', slug: null,
      description: null, eventType: 'CUSTOM', startsAt: '2030-01-01T12:00:00Z',
      registrationStartsAt: null, registrationEndsAt: null, maxParticipants: 32,
      entryFeeCents: 1500, format: 'Standard', requiresDeckList: false,
      deckListDeadline: null, paymentDeadlineHours: 24, status: 'PUBLISHED',
      createdAt: '2029-01-01T00:00:00Z', updatedAt: '2029-01-01T00:00:00Z',
      store: { id: 'store', name: 'Loja', slug: 'loja' },
    };
    const registration: TournamentRegistration = {
      id: 'registration', tournamentId: tournament.id, playerId: 'player',
      status: 'PENDING_PAYMENT', entryFeeCents: 1500, paymentDeadline: null,
      reservationExpiresAt: null, createdAt: tournament.createdAt,
      tournament, payments: [], deckList: null,
    };
    const fixture = TestBed.createComponent(PlayerPage);
    fixture.componentInstance.registrations = [registration];
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.payment-player-card').textContent).toContain('15.00');
    fixture.componentInstance.openDetails(tournament);
    fixture.detectChanges();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('15.00');

    const card = TestBed.createComponent(TournamentCardComponent);
    card.componentInstance.tournament = tournament;
    card.detectChanges();
    expect(card.nativeElement.querySelector('.card-meta strong').textContent).toContain('15.00');
  });
});
