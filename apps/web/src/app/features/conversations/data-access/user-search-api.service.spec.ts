import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { provideAppConfig } from '../../../core/config/app-config';
import { ApiError } from '../../../core/http/api-error';
import { apiErrorInterceptor } from '../../../core/http/api-error.interceptor';
import { UserSearchResult } from '../models/user-search.models';
import { UserSearchApi } from './user-search-api.service';

const searchResultFixture: UserSearchResult = {
  id: '00000000-0000-0000-0000-000000000201',
  username: 'nguyen-plus',
  email: 'nguyen@example.test',
};

describe('UserSearchApi', () => {
  let service: UserSearchApi;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideAppConfig({
          production: false,
          apiBaseUrl: 'http://localhost:5157/api',
          signalRHubUrl: 'http://localhost:5157/hubs/chat',
        }),
        provideHttpClient(withInterceptors([apiErrorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(UserSearchApi);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('trims the query and sends the exact GET parameters with a caller limit', () => {
    let response: readonly UserSearchResult[] | undefined;
    service.searchUsers('  nguyen  ', 12).subscribe((value) => (response = value));

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === 'http://localhost:5157/api/users/search',
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('query')).toBe('nguyen');
    expect(request.request.params.get('limit')).toBe('12');
    expect(request.request.params.keys().sort()).toEqual(['limit', 'query']);
    request.flush([searchResultFixture]);

    expect(response).toEqual([searchResultFixture]);
  });

  it('uses the backend default limit explicitly when the caller omits it', () => {
    service.searchUsers('valid query').subscribe();

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === 'http://localhost:5157/api/users/search',
    );
    expect(request.request.params.get('limit')).toBe('20');
    request.flush([]);
  });

  it('safely encodes spaces, plus signs, and Unicode query characters', () => {
    service.searchUsers('  C++ Nguyễn  ', 5).subscribe();

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === 'http://localhost:5157/api/users/search',
    );
    expect(request.request.params.get('query')).toBe('C++ Nguyễn');
    expect(request.request.urlWithParams).toContain('query=C%2B%2B%20Nguy%E1%BB%85n');
    expect(request.request.urlWithParams).toContain('limit=5');
    request.flush([]);
  });

  it.each(['', '   ', ' x ', 'x'.repeat(101)])(
    'rejects invalid query %j locally without creating an HTTP request',
    (query) => {
      let receivedError: unknown;
      service.searchUsers(query).subscribe({ error: (error) => (receivedError = error) });

      expect(receivedError).toBeInstanceOf(RangeError);
      httpTesting.expectNone((request) => request.url.includes('/users/search'));
    },
  );

  it.each([0, 51, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects invalid limit %s locally without creating an HTTP request',
    (limit) => {
      let receivedError: unknown;
      service.searchUsers('valid', limit).subscribe({
        error: (error) => (receivedError = error),
      });

      expect(receivedError).toBeInstanceOf(RangeError);
      httpTesting.expectNone((request) => request.url.includes('/users/search'));
    },
  );

  it('propagates API errors through the shared error infrastructure', () => {
    let receivedError: unknown;
    service.searchUsers('valid').subscribe({ error: (error) => (receivedError = error) });

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === 'http://localhost:5157/api/users/search',
    );
    request.flush(
      { title: 'Bad Request', status: 400, detail: 'Search input is invalid.' },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(receivedError).toBeInstanceOf(ApiError);
    expect(receivedError).toMatchObject({
      status: 400,
      category: 'validation',
      message: 'Search input is invalid.',
    });
  });

  it('uses only the configured normal user-search API boundary', () => {
    service.searchUsers('normal search').subscribe();

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === 'http://localhost:5157/api/users/search',
    );
    expect(request.request.url).not.toContain('/api/integration');
    expect(request.request.url).not.toContain('minio');
    request.flush([]);
  });
});
