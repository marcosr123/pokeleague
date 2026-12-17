import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ParticipantRegistration,
  RegistrationStatus,
  Tournament,
  TournamentCreateInput,
  TournamentStatus,
  TournamentUpdateInput,
} from './api.models';

@Injectable({ providedIn: 'root' })
export class TournamentsApiService {
  private readonly http = inject(HttpClient);
  private readonly api = '/api';

  publicList(page = 1, pageSize = 100): Observable<Tournament[]> {
    const params = new HttpParams()
      .set('page', page)
      .set('pageSize', pageSize);
    return this.http.get<Tournament[]>(`${this.api}/public/tournaments`, {
      params,
    });
  }

  publicDetails(tournamentId: string): Observable<Tournament> {
    return this.http.get<Tournament>(
      `${this.api}/public/tournaments/${tournamentId}`,
    );
  }

  forStore(storeId: string): Observable<Tournament[]> {
    return this.http.get<Tournament[]>(
      `${this.api}/tournaments/store/${storeId}`,
    );
  }

  create(input: TournamentCreateInput): Observable<Tournament> {
    return this.http.post<Tournament>(`${this.api}/tournaments`, input);
  }

  update(
    tournamentId: string,
    input: TournamentUpdateInput,
  ): Observable<Tournament> {
    return this.http.patch<Tournament>(
      `${this.api}/tournaments/${tournamentId}`,
      input,
    );
  }

  updateStatus(
    tournamentId: string,
    status: TournamentStatus,
  ): Observable<Tournament> {
    return this.http.patch<Tournament>(
      `${this.api}/tournaments/${tournamentId}/status`,
      { status },
    );
  }

  participants(
    tournamentId: string,
    status?: RegistrationStatus,
  ): Observable<ParticipantRegistration[]> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<ParticipantRegistration[]>(
      `${this.api}/tournaments/${tournamentId}/participants`,
      { params },
    );
  }
}
