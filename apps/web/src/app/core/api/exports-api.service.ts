import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { PaymentStatus, RegistrationStatus } from './api.models';

export type ParticipantExportFormat = 'csv' | 'xlsx' | 'tom';

@Injectable({ providedIn: 'root' })
export class ExportsApiService {
  private readonly http = inject(HttpClient);

  participants(
    tournamentId: string,
    format: ParticipantExportFormat,
    filters: {
      status?: RegistrationStatus;
      paymentStatus?: PaymentStatus;
    } = {},
  ): Observable<Blob> {
    let params = new HttpParams().set('format', format);
    if (filters.status) params = params.set('status', filters.status);
    if (filters.paymentStatus) {
      params = params.set('paymentStatus', filters.paymentStatus);
    }
    return this.http.get(
      `/api/tournaments/${tournamentId}/participants/export`,
      { params, responseType: 'blob' },
    );
  }

  deckLists(tournamentId: string): Observable<Blob> {
    return this.http.get(
      `/api/tournaments/${tournamentId}/deck-lists/export`,
      { responseType: 'blob' },
    );
  }
}
