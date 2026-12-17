import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth.interceptor';
import { SessionService } from './session.service';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  const session = {
    accessToken: signal<string | null>('access-token'),
    refreshAccessToken: jest.fn<Promise<boolean>, []>(),
  };

  beforeEach(() => {
    session.accessToken.set('access-token');
    session.refreshAccessToken.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SessionService, useValue: session },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('sends the in-memory bearer token and includes cookies', async () => {
    const response = firstValueFrom(http.get('/api/public/tournaments'));
    const request = httpTesting.expectOne('/api/public/tournaments');

    expect(request.request.headers.get('Authorization')).toBe(
      'Bearer access-token',
    );
    expect(request.request.withCredentials).toBe(true);

    request.flush([]);
    await expect(response).resolves.toEqual([]);
  });
});
