import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { AuthTokenResponse } from '../../features/auth/models/auth.models';
import { provideAppConfig } from '../config/app-config';
import { apiErrorInterceptor } from '../http/api-error.interceptor';
import { AccessTokenStore } from './access-token.store';
import { authRefreshInterceptor } from './auth-refresh.interceptor';
import {
  AUTH_MANAGED_REQUEST,
  AUTH_RETRY_ATTEMPTED,
  SKIP_ACCESS_TOKEN,
  SKIP_AUTH_REFRESH,
} from './auth-http-context';
import { authTokenInterceptor } from './auth-token.interceptor';
import { RefreshSessionRecord, RefreshTokenStore } from './refresh-token.store';

const response: AuthTokenResponse = {
  user: {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'user@example.test',
    username: 'user',
    status: 'Active',
    createdAt: '2026-07-17T00:00:00Z',
  },
  accessToken: 'new-access-fixture',
  accessTokenExpiresAt: '2026-07-17T00:15:00Z',
  refreshToken: 'new-refresh-fixture',
  refreshTokenExpiresAt: '2099-01-01T00:00:00Z',
};

class InterceptorRefreshStore extends RefreshTokenStore {
  record: RefreshSessionRecord | null = {
    refreshToken: 'old-refresh-fixture',
    refreshTokenExpiresAt: '2099-01-01T00:00:00Z',
  };
  override read(): RefreshSessionRecord | null { return this.record; }
  override save(record: RefreshSessionRecord): boolean { this.record = record; return true; }
  override clear(): void { this.record = null; }
}

describe('authRefreshInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let accessTokens: AccessTokenStore;
  let refreshStore: InterceptorRefreshStore;
  const apiUrl = 'http://localhost:5157/api/users/search';

  beforeEach(() => {
    refreshStore = new InterceptorRefreshStore();
    TestBed.configureTestingModule({
      providers: [
        provideAppConfig({
          production: false,
          apiBaseUrl: 'http://localhost:5157/api',
          signalRHubUrl: 'http://localhost:5157/hubs/chat',
        }),
        { provide: RefreshTokenStore, useValue: refreshStore },
        provideHttpClient(
          withInterceptors([authTokenInterceptor, apiErrorInterceptor, authRefreshInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    accessTokens = TestBed.inject(AccessTokenStore);
    accessTokens.setAccessToken('old-access-fixture');
  });

  afterEach(() => httpTesting.verify());

  it('refreshes a managed 401 and retries once with the rotated access token', () => {
    const next = vi.fn();
    http.get(apiUrl).subscribe({ next });

    const initial = httpTesting.expectOne(apiUrl);
    expect(initial.request.headers.get('Authorization')).toBe('Bearer old-access-fixture');
    initial.flush({}, { status: 401, statusText: 'Unauthorized' });

    const refresh = httpTesting.expectOne('http://localhost:5157/api/auth/refresh');
    expect(refresh.request.body).toEqual({ refreshToken: 'old-refresh-fixture' });
    refresh.flush(response);

    const retry = httpTesting.expectOne(apiUrl);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new-access-fixture');
    expect(retry.request.context.get(AUTH_RETRY_ATTEMPTED)).toBe(true);
    retry.flush({ items: [] });

    expect(next).toHaveBeenCalledWith({ items: [] });
    expect(refreshStore.record?.refreshToken).toBe('new-refresh-fixture');
  });

  it('uses one refresh request for simultaneous managed 401 responses', () => {
    http.get(apiUrl).subscribe();
    http.get(apiUrl).subscribe();
    const initial = httpTesting.match(apiUrl);
    expect(initial).toHaveLength(2);
    initial.forEach((request) => request.flush({}, { status: 401, statusText: 'Unauthorized' }));

    const refresh = httpTesting.expectOne('http://localhost:5157/api/auth/refresh');
    refresh.flush(response);
    const retries = httpTesting.match(apiUrl);
    expect(retries).toHaveLength(2);
    retries.forEach((request) => request.flush({ ok: true }));
  });

  it('clears local session when refresh fails without looping', () => {
    const error = vi.fn();
    http.get(apiUrl).subscribe({ error });
    httpTesting.expectOne(apiUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
    httpTesting
      .expectOne('http://localhost:5157/api/auth/refresh')
      .flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(error).toHaveBeenCalledOnce();
    expect(accessTokens.readAccessToken()).toBeNull();
    expect(refreshStore.record).toBeNull();
    httpTesting.expectNone('http://localhost:5157/api/auth/refresh');
  });

  it('does not refresh caller-provided Authorization', () => {
    const error = vi.fn();
    http.get(apiUrl, { headers: { Authorization: 'Basic caller-value' } }).subscribe({ error });
    httpTesting.expectOne(apiUrl).flush({}, { status: 401, statusText: 'Unauthorized' });

    httpTesting.expectNone('http://localhost:5157/api/auth/refresh');
    expect(error).toHaveBeenCalledOnce();
  });

  it('does not refresh a foreign-origin request', () => {
    const foreignUrl = 'https://example.test/api/users';
    http.get(foreignUrl).subscribe({ error: vi.fn() });
    httpTesting.expectOne(foreignUrl).flush({}, { status: 401, statusText: 'Unauthorized' });

    httpTesting.expectNone('http://localhost:5157/api/auth/refresh');
  });

  it.each([
    'http://localhost:5157/api/integration',
    'http://localhost:5157/api/integration/conversations',
  ])('does not manage or refresh an absolute Integration API request %s', (url) => {
    http.get(url).subscribe({ error: vi.fn() });
    const request = httpTesting.expectOne(url);
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.context.get(AUTH_MANAGED_REQUEST)).toBe(false);
    request.flush({}, { status: 401, statusText: 'Unauthorized' });

    httpTesting.expectNone('http://localhost:5157/api/auth/refresh');
  });

  it('does not refresh a non-401 response', () => {
    http.get(apiUrl).subscribe({ error: vi.fn() });
    httpTesting.expectOne(apiUrl).flush({}, { status: 403, statusText: 'Forbidden' });

    httpTesting.expectNone('http://localhost:5157/api/auth/refresh');
  });

  it('does not refresh a request already marked as retried', () => {
    const context = new HttpContext()
      .set(AUTH_MANAGED_REQUEST, true)
      .set(AUTH_RETRY_ATTEMPTED, true);
    http.get(apiUrl, { context }).subscribe({ error: vi.fn() });
    httpTesting.expectOne(apiUrl).flush({}, { status: 401, statusText: 'Unauthorized' });

    httpTesting.expectNone('http://localhost:5157/api/auth/refresh');
  });

  it.each(['login', 'register', 'refresh', 'logout'])(
    'does not refresh the anonymous %s endpoint',
    (endpoint) => {
      const url = `http://localhost:5157/api/auth/${endpoint}`;
      const context = new HttpContext()
        .set(SKIP_ACCESS_TOKEN, true)
        .set(SKIP_AUTH_REFRESH, true);

      http.post(url, {}, { context }).subscribe({ error: vi.fn() });
      httpTesting.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });

      httpTesting.expectNone('http://localhost:5157/api/auth/refresh');
    },
  );

  it('does not loop when the one permitted retry also returns 401', () => {
    const error = vi.fn();
    http.get(apiUrl).subscribe({ error });
    httpTesting.expectOne(apiUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
    httpTesting.expectOne('http://localhost:5157/api/auth/refresh').flush(response);
    httpTesting.expectOne(apiUrl).flush({}, { status: 401, statusText: 'Unauthorized' });

    httpTesting.expectNone('http://localhost:5157/api/auth/refresh');
    expect(error).toHaveBeenCalledOnce();
  });
});

describe('authRefreshInterceptor with a production-relative API base', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideAppConfig({
          production: true,
          apiBaseUrl: '/api',
          signalRHubUrl: '/hubs/chat',
        }),
        { provide: RefreshTokenStore, useValue: new InterceptorRefreshStore() },
        provideHttpClient(
          withInterceptors([authTokenInterceptor, apiErrorInterceptor, authRefreshInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    TestBed.inject(AccessTokenStore).setAccessToken('old-access-fixture');
  });

  afterEach(() => httpTesting.verify());

  it.each(['/api/integration', '/api/integration/conversations'])(
    'does not manage or refresh a relative Integration API request %s',
    (url) => {
      http.get(url).subscribe({ error: vi.fn() });
      const request = httpTesting.expectOne(url);
      expect(request.request.headers.has('Authorization')).toBe(false);
      expect(request.request.context.get(AUTH_MANAGED_REQUEST)).toBe(false);
      request.flush({}, { status: 401, statusText: 'Unauthorized' });

      httpTesting.expectNone('/api/auth/refresh');
    },
  );

  it('still refreshes and retries a normal relative API request', () => {
    http.get('/api/auth/me').subscribe();
    const initial = httpTesting.expectOne('/api/auth/me');
    expect(initial.request.headers.get('Authorization')).toBe('Bearer old-access-fixture');
    initial.flush({}, { status: 401, statusText: 'Unauthorized' });

    httpTesting.expectOne('/api/auth/refresh').flush(response);
    const retry = httpTesting.expectOne('/api/auth/me');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new-access-fixture');
    retry.flush(response.user);
  });
});
