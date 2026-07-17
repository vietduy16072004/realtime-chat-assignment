import { TestBed } from '@angular/core/testing';
import { finalize, firstValueFrom, NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthRefreshClient } from '../../features/auth/data-access/auth-refresh.client';
import { AuthTokenResponse } from '../../features/auth/models/auth.models';
import { ApiError } from '../http/api-error';
import { AccessTokenStore } from './access-token.store';
import { AuthSessionService } from './auth-session.service';
import { AUTH_TIMING } from './auth-timing';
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

class MemoryRefreshStore extends RefreshTokenStore {
  record: RefreshSessionRecord | null = null;
  saveResult = true;

  override read(): RefreshSessionRecord | null {
    return this.record;
  }

  override save(record: RefreshSessionRecord): boolean {
    if (this.saveResult) this.record = record;
    return this.saveResult;
  }

  override clear(): void {
    this.record = null;
  }
}

describe('AuthSessionService', () => {
  let store: MemoryRefreshStore;
  let refresh: { calls: number; result: Observable<AuthTokenResponse> };
  let session: AuthSessionService;

  beforeEach(() => {
    store = new MemoryRefreshStore();
    refresh = { calls: 0, result: of(response) };
    TestBed.configureTestingModule({
      providers: [
        { provide: RefreshTokenStore, useValue: store },
        {
          provide: AUTH_TIMING,
          useValue: { startupRestoreTimeoutMs: 10, logoutRevokeTimeoutMs: 10 },
        },
        {
          provide: AuthRefreshClient,
          useValue: {
            refresh: () => {
              refresh.calls += 1;
              return refresh.result;
            },
          },
        },
      ],
    });
    session = TestBed.inject(AuthSessionService);
  });

  afterEach(() => vi.useRealTimers());

  it('completes startup anonymously without a stored refresh token', async () => {
    await session.initialize();

    expect(session.initialized()).toBe(true);
    expect(session.status()).toBe('anonymous');
    expect(refresh.calls).toBe(0);
  });

  it('restores the user and rotates both tokens during startup', async () => {
    store.record = { refreshToken: 'old-refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' };

    await session.initialize();

    expect(refresh.calls).toBe(1);
    expect(session.currentUser()).toEqual(response.user);
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBe('new-access-fixture');
    expect(store.record?.refreshToken).toBe('new-refresh-fixture');
  });

  it('clears the session when startup refresh fails and still completes initialization', async () => {
    store.record = { refreshToken: 'old-refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' };
    refresh.result = throwError(
      () => new ApiError('Refresh rejected.', 401, 'authentication', 'Unauthorized'),
    );

    await session.initialize();

    expect(session.initialized()).toBe(true);
    expect(session.status()).toBe('anonymous');
    expect(store.record).toBeNull();
  });

  it('shares one in-flight rotation between concurrent consumers', async () => {
    const pending = new Subject<AuthTokenResponse>();
    store.record = { refreshToken: 'old-refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' };
    refresh.result = pending;

    const first = firstValueFrom(session.refreshSession());
    const second = firstValueFrom(session.refreshSession());
    expect(refresh.calls).toBe(1);
    pending.next(response);
    pending.complete();

    expect(await first).toEqual(response);
    expect(await second).toEqual(response);
  });

  it('fails closed when the rotated refresh token cannot be stored', () => {
    store.saveResult = false;
    const ticket = session.beginAuthenticationOperation();

    expect(() => session.establishSessionIfCurrent(response, ticket)).toThrow(ApiError);
    expect(session.status()).toBe('anonymous');
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBeNull();
  });

  it('does not restore a cleared session when an old refresh succeeds late', async () => {
    const pending = new Subject<AuthTokenResponse>();
    let refreshFinalized = false;
    store.record = { refreshToken: 'old-refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' };
    refresh.result = pending.pipe(finalize(() => (refreshFinalized = true)));
    const refreshResult = firstValueFrom(session.refreshSession()).catch(() => undefined);

    session.clearSession();
    pending.next(response);
    pending.complete();
    await refreshResult;

    expect(session.status()).toBe('anonymous');
    expect(session.currentUser()).toBeNull();
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBeNull();
    expect(store.record).toBeNull();
    expect(refreshFinalized).toBe(true);

    const ticket = session.beginAuthenticationOperation();
    session.establishSessionIfCurrent(response, ticket);
    expect(session.status()).toBe('authenticated');
    expect(session.currentUser()).toEqual(response.user);
  });

  it('allows a new refresh after a previous refresh failure', async () => {
    store.record = { refreshToken: 'first-refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' };
    refresh.result = throwError(() => new ApiError('Refresh rejected.', 401, 'authentication', 'Unauthorized'));
    await firstValueFrom(session.refreshSession()).catch(() => undefined);

    store.record = { refreshToken: 'second-refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' };
    refresh.result = of(response);
    expect(await firstValueFrom(session.refreshSession())).toEqual(response);

    expect(refresh.calls).toBe(2);
    expect(session.status()).toBe('authenticated');
  });

  it('keeps teardown callers on the current refresh before starting the next single flight', async () => {
    const responseB: AuthTokenResponse = {
      ...response,
      accessToken: 'access-b-fixture',
      refreshToken: 'refresh-b-fixture',
    };
    const responseC: AuthTokenResponse = {
      ...response,
      accessToken: 'access-c-fixture',
      refreshToken: 'refresh-c-fixture',
    };
    const pendingB = new Subject<AuthTokenResponse>();
    const pendingC = new Subject<AuthTokenResponse>();
    let reentrantRefreshA: Observable<AuthTokenResponse> | undefined;
    let reentrantResultA: Promise<AuthTokenResponse | undefined> | undefined;
    const refreshA = new Observable<AuthTokenResponse>(() => () => {
      store.record = {
        refreshToken: 'refresh-b-request-fixture',
        refreshTokenExpiresAt: '2099-01-01T00:00:00Z',
      };
      refresh.result = pendingB;
      reentrantRefreshA = session.refreshSession();
      reentrantResultA = firstValueFrom(reentrantRefreshA).catch(() => undefined);
    });
    store.record = {
      refreshToken: 'refresh-a-request-fixture',
      refreshTokenExpiresAt: '2099-01-01T00:00:00Z',
    };
    refresh.result = refreshA;

    const requestA = session.refreshSession();
    const resultA = firstValueFrom(requestA).catch(() => undefined);
    expect(refresh.calls).toBe(1);

    session.beginAuthenticationOperation();
    await resultA;
    expect(reentrantRefreshA).toBe(requestA);
    await expect(reentrantResultA).resolves.toBeUndefined();
    expect(refresh.calls).toBe(1);
    expect(session.status()).toBe('authenticating');
    expect(session.currentUser()).toBeNull();
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBeNull();

    const refreshB = session.refreshSession();
    const resultB = firstValueFrom(refreshB);
    expect(refresh.calls).toBe(2);
    const joinedRefreshB = session.refreshSession();
    const joinedResultB = firstValueFrom(joinedRefreshB);
    expect(joinedRefreshB).toBe(refreshB);
    expect(refresh.calls).toBe(2);

    pendingB.next(responseB);
    pendingB.complete();
    expect(await resultB).toEqual(responseB);
    expect(await joinedResultB).toEqual(responseB);
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBe('access-b-fixture');
    expect(store.record?.refreshToken).toBe('refresh-b-fixture');

    refresh.result = pendingC;
    const resultC = firstValueFrom(session.refreshSession());
    expect(refresh.calls).toBe(3);
    pendingC.next(responseC);
    pendingC.complete();
    expect(await resultC).toEqual(responseC);
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBe('access-c-fixture');
    expect(store.record?.refreshToken).toBe('refresh-c-fixture');
  });

  it('does not let stale session restoration clear a newer authenticated operation', async () => {
    const pending = new Subject<AuthTokenResponse>();
    store.record = { refreshToken: 'old-refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' };
    refresh.result = pending;
    const initialization = session.initialize();

    const ticket = session.beginAuthenticationOperation();
    expect(session.establishSessionIfCurrent(response, ticket)).toBe(true);
    await initialization;

    expect(session.initialized()).toBe(true);
    expect(session.status()).toBe('authenticated');
    expect(session.currentUser()).toEqual(response.user);
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBe('new-access-fixture');
  });

  it('times out a stalled startup refresh and completes anonymously', async () => {
    vi.useFakeTimers();
    let refreshFinalized = false;
    store.record = { refreshToken: 'old-refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' };
    refresh.result = NEVER.pipe(finalize(() => (refreshFinalized = true)));

    const initialization = session.initialize();
    await vi.advanceTimersByTimeAsync(11);
    await initialization;

    expect(session.initialized()).toBe(true);
    expect(session.status()).toBe('anonymous');
    expect(session.currentUser()).toBeNull();
    expect(store.record).toBeNull();
    expect(refreshFinalized).toBe(true);
  });
});
