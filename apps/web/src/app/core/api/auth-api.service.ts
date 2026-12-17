import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiUser, AuthResponse, UserCreateInput } from './api.models';

const api = '/api';

@Injectable({ providedIn: 'root' })
export class AuthApiService {
  private readonly http = inject(HttpClient);

  login(credentials: { email: string; password: string }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${api}/auth/login`, credentials, {
      withCredentials: true,
    });
  }

  register(input: UserCreateInput): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${api}/auth/register`, input, {
      withCredentials: true,
    });
  }

  me(): Observable<ApiUser> {
    return this.http.get<ApiUser>(`${api}/auth/me`, {
      withCredentials: true,
    });
  }

  refresh(): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(
      `${api}/auth/refresh`,
      {},
      { withCredentials: true },
    );
  }

  logout(): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(
      `${api}/auth/logout`,
      {},
      { withCredentials: true },
    );
  }
}
