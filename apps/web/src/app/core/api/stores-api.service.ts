import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AuditEntry,
  MemberCandidate,
  StoreCreateInput,
  StoreDashboard,
  StoreMember,
  StoreSummary,
  StoreUpdateInput,
} from './api.models';

@Injectable({ providedIn: 'root' })
export class StoresApiService {
  private readonly http = inject(HttpClient);
  private readonly api = '/api/stores';

  list(): Observable<StoreSummary[]> {
    return this.http.get<StoreSummary[]>(this.api);
  }

  get(storeId: string): Observable<StoreSummary> {
    return this.http.get<StoreSummary>(`${this.api}/${storeId}`);
  }

  dashboard(storeId: string): Observable<StoreDashboard> {
    return this.http.get<StoreDashboard>(`${this.api}/${storeId}/dashboard`);
  }

  create(input: StoreCreateInput): Observable<StoreSummary> {
    return this.http.post<StoreSummary>(this.api, input);
  }

  update(storeId: string, input: StoreUpdateInput): Observable<StoreSummary> {
    return this.http.patch<StoreSummary>(`${this.api}/${storeId}`, input);
  }

  members(storeId: string): Observable<StoreMember[]> {
    return this.http.get<StoreMember[]>(`${this.api}/${storeId}/members`);
  }

  findMemberCandidate(storeId: string, email: string): Observable<MemberCandidate> {
    const params = new HttpParams().set('email', email);
    return this.http.get<MemberCandidate>(
      `${this.api}/${storeId}/members/candidate`,
      { params },
    );
  }

  addMember(
    storeId: string,
    userId: string,
    role: StoreMember['role'],
  ): Observable<StoreMember> {
    return this.http.post<StoreMember>(`${this.api}/${storeId}/members`, {
      userId,
      role,
    });
  }

  updateMember(
    storeId: string,
    memberId: string,
    role: StoreMember['role'],
  ): Observable<StoreMember> {
    return this.http.patch<StoreMember>(
      `${this.api}/${storeId}/members/${memberId}`,
      { role },
    );
  }

  removeMember(storeId: string, memberId: string): Observable<StoreMember> {
    return this.http.delete<StoreMember>(
      `${this.api}/${storeId}/members/${memberId}`,
    );
  }

  audit(storeId: string): Observable<AuditEntry[]> {
    return this.http.get<AuditEntry[]>(`${this.api}/${storeId}/audit`);
  }
}
