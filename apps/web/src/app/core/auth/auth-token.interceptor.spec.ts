import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { provideAppConfig } from '../config/app-config';
import { AccessTokenStore } from './access-token.store';
import { AUTH_MANAGED_REQUEST, SKIP_ACCESS_TOKEN } from './auth-http-context';
import { authTokenInterceptor } from './auth-token.interceptor';

describe('authTokenInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let tokenStore: AccessTokenStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideAppConfig({
          production: false,
          apiBaseUrl: 'http://localhost:5157/api',
          signalRHubUrl: 'http://localhost:5157/hubs/chat',
        }),
        provideHttpClient(withInterceptors([authTokenInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    tokenStore = TestBed.inject(AccessTokenStore);
  });

  afterEach(() => httpTesting.verify());

  it('attaches a Bearer token to the configured normal API', () => {
    tokenStore.setAccessToken('test-access-token');

    http.get('http://localhost:5157/api/users/search').subscribe();

    const request = httpTesting.expectOne('http://localhost:5157/api/users/search');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-access-token');
    expect(request.request.context.get(AUTH_MANAGED_REQUEST)).toBe(true);
    expect(request.request.headers.keys()).toEqual(['Authorization']);
    request.flush({});
  });

  it('does not attach or mark a request that explicitly skips access-token authentication', () => {
    tokenStore.setAccessToken('test-access-token');
    const context = new HttpContext().set(SKIP_ACCESS_TOKEN, true);

    http.post('http://localhost:5157/api/auth/login', {}, { context }).subscribe();

    const request = httpTesting.expectOne('http://localhost:5157/api/auth/login');
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.context.get(AUTH_MANAGED_REQUEST)).toBe(false);
    request.flush({});
  });

  it('does not add Authorization when the store is empty', () => {
    http.get('http://localhost:5157/api/health').subscribe();

    const request = httpTesting.expectOne('http://localhost:5157/api/health');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
  });

  it('preserves an Authorization header supplied by the caller', () => {
    tokenStore.setAccessToken('test-access-token');

    http
      .get('http://localhost:5157/api/users/search', {
        headers: { Authorization: 'Basic caller-value' },
      })
      .subscribe();

    const request = httpTesting.expectOne('http://localhost:5157/api/users/search');
    expect(request.request.headers.get('Authorization')).toBe('Basic caller-value');
    expect(request.request.headers.get('Authorization')).not.toBe('Bearer test-access-token');
    request.flush({});
  });

  it('detects a caller Authorization header without case sensitivity', () => {
    tokenStore.setAccessToken('test-access-token');

    http
      .get('http://localhost:5157/api/users/search', {
        headers: { authorization: 'Basic caller-value' },
      })
      .subscribe();

    const request = httpTesting.expectOne('http://localhost:5157/api/users/search');
    expect(request.request.headers.get('Authorization')).toBe('Basic caller-value');
    request.flush({});
  });

  it('does not send the token to a foreign origin', () => {
    tokenStore.setAccessToken('test-access-token');

    http.get('https://example.test/api/users').subscribe();

    const request = httpTesting.expectOne('https://example.test/api/users');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
  });

  it('does not trust a URL whose hostname only shares a string prefix', () => {
    tokenStore.setAccessToken('test-access-token');

    http.get('http://localhost:5157.evil.example/api/users').subscribe();

    const request = httpTesting.expectOne('http://localhost:5157.evil.example/api/users');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
  });

  it('does not trust a URL whose path only shares a string prefix', () => {
    tokenStore.setAccessToken('test-access-token');

    http.get('http://localhost:5157/api-malicious/users').subscribe();

    const request = httpTesting.expectOne('http://localhost:5157/api-malicious/users');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
  });

  it('does not send the token to an API URL containing embedded credentials', () => {
    tokenStore.setAccessToken('test-access-token');

    http.get('http://user:password@localhost:5157/api/users').subscribe();

    const request = httpTesting.expectOne('http://user:password@localhost:5157/api/users');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
  });

  it.each([
    'http://localhost:5157/api/integration',
    'http://localhost:5157/api/integration/conversations',
  ])('does not attach or manage an absolute Integration API request %s', (url) => {
    tokenStore.setAccessToken('test-access-token');

    http.get(url).subscribe();

    const request = httpTesting.expectOne(url);
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.context.get(AUTH_MANAGED_REQUEST)).toBe(false);
    request.flush({});
  });
});

describe('authTokenInterceptor with a production-relative API base', () => {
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
        provideHttpClient(withInterceptors([authTokenInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    TestBed.inject(AccessTokenStore).setAccessToken('test-access-token');
  });

  afterEach(() => httpTesting.verify());

  it.each(['/api/integration', '/api/integration/conversations'])(
    'does not attach or manage a relative Integration API request %s',
    (url) => {
      http.get(url).subscribe();

      const request = httpTesting.expectOne(url);
      expect(request.request.headers.has('Authorization')).toBe(false);
      expect(request.request.context.get(AUTH_MANAGED_REQUEST)).toBe(false);
      request.flush({});
    },
  );

  it.each(['/api/auth/me', '/api/conversations', '/api/media/images'])(
    'continues to attach Bearer authentication to normal API route %s',
    (url) => {
      http.get(url).subscribe();

      const request = httpTesting.expectOne(url);
      expect(request.request.headers.get('Authorization')).toBe('Bearer test-access-token');
      expect(request.request.context.get(AUTH_MANAGED_REQUEST)).toBe(true);
      request.flush({});
    },
  );
});
