import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { TournamentRegistration } from './api.models';

@Injectable({ providedIn: 'root' })
export class RegistrationsApiService {
  private readonly http = inject(HttpClient);
  private readonly api = '/api';

  create(tournamentId: string): Observable<TournamentRegistration> {
    return this.http.post<TournamentRegistration>(
      `${this.api}/tournaments/${tournamentId}/registrations`,
      {},
    );
  }

  get(registrationId: string): Observable<TournamentRegistration> {
    return this.http.get<TournamentRegistration>(
      `${this.api}/tournaments/registrations/${registrationId}`,
    );
  }

  cancel(registrationId: string): Observable<TournamentRegistration> {
    return this.http.post<TournamentRegistration>(
      `${this.api}/tournaments/registrations/${registrationId}/cancel`,
      {},
    );
  }
}
