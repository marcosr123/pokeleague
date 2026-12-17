import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { DeckList } from './api.models';

@Injectable({ providedIn: 'root' })
export class DeckListsApiService {
  private readonly http = inject(HttpClient);
  private readonly api = '/api';

  upload(registrationId: string, file: File): Observable<DeckList> {
    const data = new FormData();
    data.append('file', file, file.name);
    return this.http.post<DeckList>(
      `${this.api}/registrations/${registrationId}/deck-list`,
      data,
    );
  }

  get(registrationId: string): Observable<DeckList> {
    return this.http.get<DeckList>(
      `${this.api}/registrations/${registrationId}/deck-list`,
    );
  }

  forTournament(tournamentId: string): Observable<DeckList[]> {
    return this.http.get<DeckList[]>(
      `${this.api}/tournaments/${tournamentId}/deck-lists`,
    );
  }

  downloadCurrent(registrationId: string): Observable<Blob> {
    return this.http.get(
      `${this.api}/registrations/${registrationId}/deck-list/file`,
      { responseType: 'blob' },
    );
  }

  downloadVersion(registrationId: string, version: number): Observable<Blob> {
    return this.http.get(
      `${this.api}/registrations/${registrationId}/deck-list/versions/${version}/file`,
      { responseType: 'blob' },
    );
  }
}
