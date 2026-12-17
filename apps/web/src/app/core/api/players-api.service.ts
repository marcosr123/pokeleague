import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { PlayerProfile, TournamentRegistration } from './api.models';

export interface PlayerAccount extends PlayerProfile {
  user: { id: string; name: string; email: string };
}

@Injectable({ providedIn: 'root' })
export class PlayersApiService {
  private readonly http = inject(HttpClient);

  me(): Observable<PlayerAccount> {
    return this.http.get<PlayerAccount>('/api/players/me');
  }

  update(input: Partial<Pick<PlayerProfile, 'firstName' | 'lastName' | 'birthYear' | 'playId'>>): Observable<PlayerProfile> {
    return this.http.patch<PlayerProfile>('/api/players/me', input);
  }

  registrations(): Observable<TournamentRegistration[]> {
    return this.http.get<TournamentRegistration[]>('/api/players/me/registrations');
  }

  exportData(): Observable<Blob> {
    return this.http.get('/api/players/me/export', { responseType: 'blob' });
  }

  deleteAccount(): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>('/api/players/me');
  }
}
