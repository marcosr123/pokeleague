import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiUser, UserCreateInput } from './api.models';

@Injectable({ providedIn: 'root' })
export class UsersApiService {
  private readonly http = inject(HttpClient);

  create(input: UserCreateInput): Observable<ApiUser> {
    return this.http.post<ApiUser>('/api/users', input, {
      withCredentials: true,
    });
  }
}
