import { PLATFORM_ID } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { StoreSummary } from '../../core/api/api.models';
import { DeckListsApiService } from '../../core/api/deck-lists-api.service';
import { ExportsApiService } from '../../core/api/exports-api.service';
import { PaymentsApiService } from '../../core/api/payments-api.service';
import { StoresApiService } from '../../core/api/stores-api.service';
import { TournamentsApiService } from '../../core/api/tournaments-api.service';
import { SessionService } from '../../core/auth/session.service';
import { AdminPage } from './admin.page';

describe('AdminPage', () => {
  it('loads one store queue per navigation, shows loading and reports errors without stale results', async () => {
    const pending = new Subject<never[]>();
    const queue = jest.fn().mockReturnValueOnce(pending).mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 429 })),
    );
    const participants = jest.fn();
    const loadStores = jest.fn().mockResolvedValue(undefined);
    const store = { id: 'store' } as StoreSummary;
    TestBed.configureTestingModule({
      imports: [AdminPage],
      providers: [
        { provide: PLATFORM_ID, useValue: 'server' },
        { provide: ActivatedRoute, useValue: { data: of({ view: 'payments' }) } },
        { provide: StoresApiService, useValue: { get: jest.fn().mockReturnValue(of(store)) } },
        { provide: TournamentsApiService, useValue: { participants } },
        { provide: PaymentsApiService, useValue: { storeQueue: queue } },
        { provide: DeckListsApiService, useValue: {} },
        { provide: ExportsApiService, useValue: {} },
        { provide: SessionService, useValue: {
          user: () => null, canAccessStore: () => true,
          loadStores, activeStore: () => store,
        } },
      ],
    });
    const fixture = TestBed.createComponent(AdminPage);
    const page = fixture.componentInstance;
    const first = page['loadView']();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Carregando dados da API');
    await Promise.resolve();
    await Promise.resolve();
    pending.next([]);
    await first;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Nenhum pagamento encontrado');
    await page['loadView']();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Muitas solicitações');
    expect(fixture.nativeElement.textContent).not.toContain('Nenhum pagamento encontrado');
    expect(queue).toHaveBeenCalledTimes(2);
    expect(participants).not.toHaveBeenCalled();
    expect(loadStores).not.toHaveBeenCalled();
  });

  it('keeps the rejection form stable while the payment queue is refreshed by change detection', async () => {
    TestBed.configureTestingModule({
      imports: [AdminPage],
      providers: [
        { provide: PLATFORM_ID, useValue: 'server' },
        { provide: ActivatedRoute, useValue: { data: of({ view: 'payments' }) } },
        { provide: StoresApiService, useValue: {} },
        { provide: TournamentsApiService, useValue: {} },
        { provide: PaymentsApiService, useValue: {} },
        { provide: DeckListsApiService, useValue: {} },
        { provide: ExportsApiService, useValue: {} },
        { provide: SessionService, useValue: { user: () => null, canAccessStore: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(AdminPage);
    const page = fixture.componentInstance;
    page.store = { id: 'store' } as StoreSummary;
    page.storePaymentQueue = [{
      tournament: { id: 'tournament', name: 'Evento' },
      participant: {
        id: 'registration', firstNameSnapshot: null, lastNameSnapshot: null,
        entryFeeCents: 1500, player: { firstName: 'Ana', lastName: 'Teste' },
      },
      payment: { id: 'payment', status: 'UNDER_REVIEW', proofOriginalName: null, reviewedAt: null },
    }];
    fixture.detectChanges();
    const reject = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((button) => button.textContent?.trim() === 'Rejeitar');
    expect(reject).toBeDefined();
    reject?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const textarea = fixture.nativeElement.querySelector('textarea[name="rejectionReason"]') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();
    textarea.value = 'Comprovante incompleto';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('textarea[name="rejectionReason"]')).toBe(textarea);
    expect(textarea.value).toBe('Comprovante incompleto');
  });
});
