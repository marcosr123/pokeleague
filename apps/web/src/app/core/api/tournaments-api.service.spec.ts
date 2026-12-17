import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { TournamentsApiService } from './tournaments-api.service';

describe('TournamentsApiService', () => {
  let service: TournamentsApiService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(TournamentsApiService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('requests public tournaments with the configured pagination', () => {
    service.publicList(2, 25).subscribe();

    const request = httpTesting.expectOne(
      (candidate) =>
        candidate.url === '/api/public/tournaments' &&
        candidate.params.get('page') === '2' &&
        candidate.params.get('pageSize') === '25',
    );
    expect(request.request.method).toBe('GET');
    request.flush([]);
  });

  it('uses the store-scoped tournament endpoint for administration', () => {
    service.forStore('store-a').subscribe();

    const request = httpTesting.expectOne('/api/tournaments/store/store-a');
    expect(request.request.method).toBe('GET');
    request.flush([]);
  });
});
