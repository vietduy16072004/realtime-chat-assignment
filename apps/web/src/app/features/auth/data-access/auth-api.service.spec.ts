import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SKIP_ACCESS_TOKEN, SKIP_AUTH_REFRESH } from '../../../core/auth/auth-http-context';
import { provideAppConfig } from '../../../core/config/app-config';
import { AuthTokenResponse } from '../models/auth.models';
import { AuthApiService } from './auth-api.service';

const authResponse: AuthTokenResponse = {
  user: {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'user@example.test',
    username: 'user',
    status: 'Active',
    createdAt: '2026-07-17T00:00:00Z',
  },
  accessToken: 'access-fixture',
  accessTokenExpiresAt: '2026-07-17T00:15:00Z',
  refreshToken: 'refresh-fixture',
  refreshTokenExpiresAt: '2099-01-01T00:00:00Z',
};

describe('AuthApiService', () => {
  let service: AuthApiService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideAppConfig({
          production: false,
          apiBaseUrl: 'http://localhost:5157/api',
          signalRHubUrl: 'http://localhost:5157/hubs/chat',
        }),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(AuthApiService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('posts the exact login body with anonymous auth context', () => {
    service.login({ login: 'user', password: 'Password1' }).subscribe();
    const request = httpTesting.expectOne('http://localhost:5157/api/auth/login');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ login: 'user', password: 'Password1' });
    expect(request.request.context.get(SKIP_ACCESS_TOKEN)).toBe(true);
    expect(request.request.context.get(SKIP_AUTH_REFRESH)).toBe(true);
    request.flush(authResponse);
  });

  it('posts the exact register body without UI-only fields', () => {
    service
      .register({ email: 'user@example.test', username: 'user', password: 'Password1' })
      .subscribe();
    const request = httpTesting.expectOne('http://localhost:5157/api/auth/register');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      email: 'user@example.test',
      username: 'user',
      password: 'Password1',
    });
    expect(request.request.context.get(SKIP_AUTH_REFRESH)).toBe(true);
    request.flush(authResponse);
  });

  it('handles logout as a 204 anonymous request', () => {
    let completed = false;
    service.logout('refresh-fixture').subscribe({ complete: () => (completed = true) });
    const request = httpTesting.expectOne('http://localhost:5157/api/auth/logout');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ refreshToken: 'refresh-fixture' });
    expect(request.request.context.get(SKIP_AUTH_REFRESH)).toBe(true);
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect(completed).toBe(true);
  });

  it('gets the current user from the protected me endpoint', () => {
    service.me().subscribe((user) => expect(user).toEqual(authResponse.user));
    const request = httpTesting.expectOne('http://localhost:5157/api/auth/me');

    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(SKIP_ACCESS_TOKEN)).toBe(false);
    request.flush(authResponse.user);
  });

  it('uses the dedicated backend client for refresh', () => {
    service.refresh('refresh-fixture').subscribe();
    const request = httpTesting.expectOne('http://localhost:5157/api/auth/refresh');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ refreshToken: 'refresh-fixture' });
    request.flush(authResponse);
  });
});
