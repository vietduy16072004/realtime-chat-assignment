import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AuthRefreshClient } from '../../features/auth/data-access/auth-refresh.client';
import { AuthSessionService } from './auth-session.service';

import {
  RefreshTokenStore,
  SESSION_STORAGE,
  SessionStorageRefreshTokenStore,
  safeResolveSessionStorage,
} from './refresh-token.store';

class TestStorage implements Storage {
  private readonly values = new Map<string, string>();
  throwOnRead = false;
  throwOnWrite = false;
  throwOnRemove = false;

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    if (this.throwOnRead) throw new Error('Storage read denied');
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    if (this.throwOnRemove) throw new Error('Storage removal denied');
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.throwOnWrite) throw new Error('Storage write denied');
    this.values.set(key, value);
  }
}

describe('SessionStorageRefreshTokenStore', () => {
  let storage: TestStorage;
  let store: SessionStorageRefreshTokenStore;

  beforeEach(() => {
    storage = new TestStorage();
    TestBed.configureTestingModule({
      providers: [SessionStorageRefreshTokenStore, { provide: SESSION_STORAGE, useValue: storage }],
    });
    store = TestBed.inject(SessionStorageRefreshTokenStore);
  });

  it('saves, reads, and clears a valid refresh session', () => {
    const record = { refreshToken: 'refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' };

    expect(store.save(record)).toBe(true);
    expect(store.read()).toEqual(record);
    store.clear();
    expect(store.read()).toBeNull();
  });

  it('removes invalid JSON and invalid schema', () => {
    storage.setItem('realtime-chat.refresh-session', '{invalid');
    expect(store.read()).toBeNull();
    storage.setItem('realtime-chat.refresh-session', JSON.stringify({ refreshToken: 42 }));
    expect(store.read()).toBeNull();
  });

  it('removes an explicitly expired UTC record', () => {
    storage.setItem(
      'realtime-chat.refresh-session',
      JSON.stringify({ refreshToken: 'expired-fixture', refreshTokenExpiresAt: '2000-01-01T00:00:00Z' }),
    );

    expect(store.read()).toBeNull();
  });

  it('fails safely when storage throws', () => {
    storage.throwOnRead = true;
    expect(store.read()).toBeNull();
    storage.throwOnRead = false;
    storage.throwOnWrite = true;
    expect(
      store.save({ refreshToken: 'refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' }),
    ).toBe(false);

    storage.throwOnWrite = false;
    storage.throwOnRemove = true;
    expect(() => store.clear()).not.toThrow();
  });

  it('fails safely when session storage property access throws', () => {
    const inaccessibleHost = {
      get sessionStorage(): Storage {
        throw new DOMException('Storage access denied', 'SecurityError');
      },
    };

    expect(safeResolveSessionStorage(inaccessibleHost)).toBeNull();
  });

  it('acts as unavailable when no session storage exists', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [SessionStorageRefreshTokenStore, { provide: SESSION_STORAGE, useValue: null }],
    });
    const unavailableStore = TestBed.inject(SessionStorageRefreshTokenStore);

    expect(unavailableStore.read()).toBeNull();
    expect(
      unavailableStore.save({
        refreshToken: 'refresh-fixture',
        refreshTokenExpiresAt: '2099-01-01T00:00:00Z',
      }),
    ).toBe(false);
    expect(() => unavailableStore.clear()).not.toThrow();
  });

  it('rejects timezone-less and invalid expiry values but accepts an explicit offset', () => {
    for (const refreshTokenExpiresAt of [
      '2099-01-01T00:00:00',
      '2099-02-30T00:00:00Z',
      'not-a-date',
    ]) {
      expect(store.save({ refreshToken: 'refresh-fixture', refreshTokenExpiresAt })).toBe(false);
    }

    expect(
      store.save({
        refreshToken: 'refresh-fixture',
        refreshTokenExpiresAt: '2099-01-01T07:00:00+07:00',
      }),
    ).toBe(true);
  });

  it('allows session restoration to complete anonymously when storage is unavailable', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SESSION_STORAGE, useValue: null },
        { provide: RefreshTokenStore, useClass: SessionStorageRefreshTokenStore },
        { provide: AuthRefreshClient, useValue: { refresh: () => of() } },
      ],
    });
    const session = TestBed.inject(AuthSessionService);

    await expect(session.initialize()).resolves.toBeUndefined();
    expect(session.initialized()).toBe(true);
    expect(session.status()).toBe('anonymous');
  });

  it('stores only the refresh token and its expiry', () => {
    store.save({ refreshToken: 'refresh-fixture', refreshTokenExpiresAt: '2099-01-01T00:00:00Z' });
    const raw = storage.getItem('realtime-chat.refresh-session') ?? '';

    expect(raw).not.toContain('accessToken');
    expect(raw).not.toContain('password');
    expect(raw).not.toContain('username');
  });
});
