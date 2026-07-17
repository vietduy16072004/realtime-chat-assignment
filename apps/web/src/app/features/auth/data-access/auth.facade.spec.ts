import { TestBed } from '@angular/core/testing';
import { finalize, NEVER, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../../../core/auth/auth-session.service';
import { AUTH_TIMING } from '../../../core/auth/auth-timing';
import { AccessTokenStore } from '../../../core/auth/access-token.store';
import { RefreshSessionRecord, RefreshTokenStore } from '../../../core/auth/refresh-token.store';
import { ApiError } from '../../../core/http/api-error';
import { AuthRefreshClient } from './auth-refresh.client';
import { AuthApiService } from './auth-api.service';
import { AuthFacade } from './auth.facade';

const response = {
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

const replacementResponse = {
  ...response,
  user: {
    ...response.user,
    id: '00000000-0000-0000-0000-000000000002',
    email: 'replacement@example.test',
    username: 'replacement',
  },
  accessToken: 'replacement-access-fixture',
  refreshToken: 'replacement-refresh-fixture',
};

class FacadeRefreshStore extends RefreshTokenStore {
  record: RefreshSessionRecord | null = null;
  override read(): RefreshSessionRecord | null { return this.record; }
  override save(record: RefreshSessionRecord): boolean { this.record = record; return true; }
  override clear(): void { this.record = null; }
}

describe('AuthFacade', () => {
  let api: {
    login: ReturnType<typeof vi.fn>;
    register: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
    me: ReturnType<typeof vi.fn>;
  };
  let facade: AuthFacade;
  let store: FacadeRefreshStore;

  beforeEach(() => {
    api = {
      login: vi.fn(() => of(response)),
      register: vi.fn(() => of(response)),
      logout: vi.fn(() => of(undefined)),
      me: vi.fn(() => of(response.user)),
    };
    store = new FacadeRefreshStore();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthApiService, useValue: api },
        { provide: RefreshTokenStore, useValue: store },
        {
          provide: AUTH_TIMING,
          useValue: { startupRestoreTimeoutMs: 10, logoutRevokeTimeoutMs: 10 },
        },
        { provide: AuthRefreshClient, useValue: { refresh: vi.fn(() => of(response)) } },
      ],
    });
    facade = TestBed.inject(AuthFacade);
  });

  afterEach(() => vi.useRealTimers());

  it('establishes a session after login without retaining the password in state', async () => {
    expect(await facade.login({ login: ' user ', password: ' Password1 ' })).toBe(true);

    expect(api.login).toHaveBeenCalledWith({ login: 'user', password: ' Password1 ' });
    expect(facade.currentUser()).toEqual(response.user);
    expect(JSON.stringify(facade.currentUser())).not.toContain('Password1');
  });

  it('registers with trimmed identity fields and an unchanged password', async () => {
    expect(
      await facade.register({
        email: ' user@example.test ',
        username: ' user ',
        password: ' Password1 ',
      }),
    ).toBe(true);

    expect(api.register).toHaveBeenCalledWith({
      email: 'user@example.test',
      username: 'user',
      password: ' Password1 ',
    });
  });

  it('ignores a successful login response that arrives after logout', async () => {
    const loginResponse = new Subject<typeof response>();
    api.login.mockReturnValue(loginResponse);
    const pendingLogin = facade.login({ login: 'user', password: 'Password1' });

    await facade.logout();
    loginResponse.next(response);
    loginResponse.complete();

    expect(await pendingLogin).toBe(false);
    expect(facade.status()).toBe('anonymous');
    expect(facade.currentUser()).toBeNull();
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBeNull();
    expect(store.record).toBeNull();
  });

  it('keeps a newer login session when an older login succeeds late', async () => {
    const firstResponse = new Subject<typeof response>();
    const secondResponse = new Subject<typeof response>();
    api.login.mockImplementation((request: { login: string }) =>
      request.login === 'first' ? firstResponse : secondResponse,
    );
    const firstLogin = facade.login({ login: 'first', password: 'Password1' });
    const secondLogin = facade.login({ login: 'second', password: 'Password2' });

    secondResponse.next(replacementResponse);
    secondResponse.complete();
    expect(await secondLogin).toBe(true);
    firstResponse.next(response);
    firstResponse.complete();

    expect(await firstLogin).toBe(false);
    expect(facade.currentUser()).toEqual(replacementResponse.user);
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBe(
      'replacement-access-fixture',
    );
    expect(store.record?.refreshToken).toBe('replacement-refresh-fixture');
  });

  it('ignores a stale login failure after a newer login succeeds', async () => {
    const firstResponse = new Subject<typeof response>();
    const secondResponse = new Subject<typeof response>();
    api.login.mockImplementation((request: { login: string }) =>
      request.login === 'first' ? firstResponse : secondResponse,
    );
    const firstLogin = facade.login({ login: 'first', password: 'Password1' });
    const secondLogin = facade.login({ login: 'second', password: 'Password2' });

    secondResponse.next(replacementResponse);
    secondResponse.complete();
    expect(await secondLogin).toBe(true);
    firstResponse.error(new ApiError('Stale failure.', 401, 'authentication', 'Unauthorized'));

    expect(await firstLogin).toBe(false);
    expect(facade.status()).toBe('authenticated');
    expect(facade.currentUser()).toEqual(replacementResponse.user);
    expect(facade.operationError()).toBeNull();
  });

  it('ignores a successful registration response that arrives after logout', async () => {
    const registerResponse = new Subject<typeof response>();
    api.register.mockReturnValue(registerResponse);
    const pendingRegistration = facade.register({
      email: 'user@example.test',
      username: 'user',
      password: 'Password1',
    });

    await facade.logout();
    registerResponse.next(response);
    registerResponse.complete();

    expect(await pendingRegistration).toBe(false);
    expect(facade.status()).toBe('anonymous');
    expect(facade.currentUser()).toBeNull();
    expect(TestBed.inject(AccessTokenStore).readAccessToken()).toBeNull();
    expect(store.record).toBeNull();
  });

  it('ignores a current-user response that arrives after the session is cleared', async () => {
    await facade.login({ login: 'user', password: 'Password1' });
    const currentUserResponse = new Subject<typeof response.user>();
    api.me.mockReturnValue(currentUserResponse);
    const pendingCurrentUser = facade.loadCurrentUser();

    TestBed.inject(AuthSessionService).clearSession();
    currentUserResponse.next(replacementResponse.user);
    currentUserResponse.complete();

    expect(await pendingCurrentUser).toBe(false);
    expect(facade.status()).toBe('anonymous');
    expect(facade.currentUser()).toBeNull();
  });

  it('allows a new login to establish a session after logout invalidates an older login', async () => {
    const oldResponse = new Subject<typeof response>();
    api.login.mockReturnValueOnce(oldResponse).mockReturnValueOnce(of(replacementResponse));
    const oldLogin = facade.login({ login: 'old', password: 'Password1' });

    await facade.logout();
    expect(await facade.login({ login: 'replacement', password: 'Password2' })).toBe(true);
    oldResponse.next(response);
    oldResponse.complete();

    expect(await oldLogin).toBe(false);
    expect(facade.status()).toBe('authenticated');
    expect(facade.currentUser()).toEqual(replacementResponse.user);
    expect(store.record?.refreshToken).toBe('replacement-refresh-fixture');
  });

  it('exposes a safe operation error after login failure', async () => {
    api.login.mockReturnValue(
      throwError(() => new ApiError('Invalid login or password.', 401, 'authentication', 'Unauthorized')),
    );

    expect(await facade.login({ login: 'user', password: 'Wrong1' })).toBe(false);
    expect(facade.operationError()?.category).toBe('authentication');
    expect(facade.status()).toBe('anonymous');
  });

  it('logs out on the server and clears the local session', async () => {
    await facade.login({ login: 'user', password: 'Password1' });
    await facade.logout();

    expect(api.logout).toHaveBeenCalledWith('refresh-fixture');
    expect(facade.currentUser()).toBeNull();
    expect(store.record).toBeNull();
  });

  it('still clears local state when server logout fails', async () => {
    api.logout.mockReturnValue(throwError(() => new Error('Network unavailable')));
    await facade.login({ login: 'user', password: 'Password1' });
    await facade.logout();

    expect(facade.status()).toBe('anonymous');
    expect(store.record).toBeNull();
  });

  it.each([
    [401, 'authentication'],
    [503, 'unavailable'],
  ] as const)('swallows a server logout status %i after clearing local state', async (status, category) => {
    api.logout.mockReturnValue(
      throwError(() => new ApiError('Logout was not completed.', status, category, 'Logout failed')),
    );
    await facade.login({ login: 'user', password: 'Password1' });

    await expect(facade.logout()).resolves.toBeUndefined();

    expect(facade.status()).toBe('anonymous');
    expect(store.record).toBeNull();
  });

  it('does not wait for a stalled server logout before clearing local state', async () => {
    vi.useFakeTimers();
    let finalized = false;
    api.logout.mockReturnValue(NEVER.pipe(finalize(() => (finalized = true))));
    await facade.login({ login: 'user', password: 'Password1' });

    await facade.logout();

    expect(api.logout).toHaveBeenCalledWith('refresh-fixture');
    expect(facade.status()).toBe('anonymous');
    expect(facade.currentUser()).toBeNull();
    expect(store.record).toBeNull();
    expect(finalized).toBe(false);

    await vi.advanceTimersByTimeAsync(11);
    expect(finalized).toBe(true);
  });

  it('sends at most one revoke request for repeated logout calls', async () => {
    await facade.login({ login: 'user', password: 'Password1' });

    await facade.logout();
    await facade.logout();

    expect(api.logout).toHaveBeenCalledOnce();
  });

  it('loads the current user from the me endpoint when requested', async () => {
    expect(await facade.loadCurrentUser()).toBe(true);
    expect(api.me).toHaveBeenCalledOnce();
    expect(facade.currentUser()).toEqual(response.user);
  });
});
