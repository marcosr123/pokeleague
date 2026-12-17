import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  PaymentInstructions,
  PaymentRecord,
  PaymentReview,
  StorePaymentQueueItem,
} from './api.models';

@Injectable({ providedIn: 'root' })
export class PaymentsApiService {
  private readonly http = inject(HttpClient);
  private readonly api = '/api';

  storeQueue(storeId: string): Observable<StorePaymentQueueItem[]> {
    return this.http.get<StorePaymentQueueItem[]>(`${this.api}/stores/${storeId}/payments`);
  }

  instructions(registrationId: string): Observable<PaymentInstructions> {
    return this.http.get<PaymentInstructions>(
      `${this.api}/registrations/${registrationId}/payment`,
    );
  }

  uploadProof(registrationId: string, file: File): Observable<PaymentRecord> {
    const data = new FormData();
    data.append('file', file, file.name);
    return this.http.post<PaymentRecord>(
      `${this.api}/registrations/${registrationId}/payment-proof`,
      data,
    );
  }

  approve(paymentId: string): Observable<PaymentRecord> {
    return this.http.post<PaymentRecord>(
      `${this.api}/payments/${paymentId}/approve`,
      {},
    );
  }

  reject(paymentId: string, reason: string): Observable<PaymentRecord> {
    return this.http.post<PaymentRecord>(
      `${this.api}/payments/${paymentId}/reject`,
      { reason },
    );
  }

  history(registrationId: string): Observable<PaymentRecord[]> {
    return this.http.get<PaymentRecord[]>(
      `${this.api}/registrations/${registrationId}/payments`,
    );
  }

  reviews(paymentId: string): Observable<PaymentReview[]> {
    return this.http.get<PaymentReview[]>(
      `${this.api}/payments/${paymentId}/reviews`,
    );
  }

  proof(paymentId: string): Observable<Blob> {
    return this.http.get(`${this.api}/payments/${paymentId}/proof`, {
      responseType: 'blob',
    });
  }
}
