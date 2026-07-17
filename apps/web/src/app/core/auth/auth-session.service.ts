import { computed, inject, Injectable, signal } from '@angular/core';
import {
  catchError,
  finalize,
  firstValueFrom,
  Observable,
  shareReplay,
  Subject,
  takeUntil,
  tap,
  throwError,
  timeout,
} from 'rxjs';

import { AuthRefreshClient } from '../../features/auth/data-access/auth-refresh.client';
import { AuthTokenResponse, UserResponse } from '../../features/auth/models/auth.models';
import { ApiError } from '../http/api-error';
import { AccessTokenStore } from './access-token.store';
import { AUTH_TIMING } from './auth-timing';
import { RefreshTokenStore } from './refresh-token.store';

export type AuthSessionStatus =
  | 'initializing'
  | 'anonymous'
  | 'authenticating'
  | 'authenticated'
  | 'logging-out';

export type SessionOperationTicket = number;

@Injectable({ providedIn: 'root' })
export class AuthSessionService {
  private readonly accessTokens = inject(AccessTokenStore);
  private readonly refreshTokens = inject(RefreshTokenStore);
  private readonly refreshClient = inject(AuthRefreshClient);
  private readonly timing = inject(AUTH_TIMING);

  private readonly statusState = signal<AuthSessionStatus>('initializing');
  private readonly userState = signal<UserResponse | null>(null);
  private readonly errorState = signal<ApiError | null>(null);
  private readonly initializedState = signal(false);
  private initializationPromise: Promise<void> | null = null;
  private refreshInFlight: Observable<AuthTokenResponse> | null = null;
  private readonly refreshCancellation = new Subject<void>();
  private sessionGeneration = 0;

  readonly status = this.statusState.asReadonly();
  readonly currentUser = this.userState.asReadonly();
  readonly operationError = this.errorState.asReadonly();
  readonly initialized = this.initializedState.asReadonly();
  readonly isAuthenticated = computed(
    () => this.statusState() === 'authenticated' && this.userState() !== null,
  );
  readonly isBusy = computed(
    () => this.statusState() === 'authenticating' || this.statusState() === 'logging-out',
  );

  initialize(): Promise<void> {
    if (this.initializedState()) {
      return Promise.resolve();
    }

    this.initializationPromise ??= this.restoreSession();
    return this.initializationPromise;
  }

  hasRefreshSession(): boolean {
    return this.refreshTokens.read() !== null;
  }

  refreshSession(): Observable<AuthTokenResponse> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    const record = this.refreshTokens.read();
    if (!record) {
      return throwError(
        () => new ApiError('No restorable session is available.', 401, 'authentication', 'Session expired'),
      );
    }

    const refreshGeneration = this.captureSessionGeneration();
    let request: Observable<AuthTokenResponse>;
    request = this.refreshClient.refresh(record.refreshToken).pipe(
      takeUntil(this.refreshCancellation),
      tap((response) => {
        this.establishSessionIfCurrent(response, refreshGeneration);
      }),
      catchError((error: unknown) => {
        if (this.isSessionGenerationCurrent(refreshGeneration)) {
          this.clearSession();
        }
        return throwError(() => error);
      }),
      finalize(() => {
        if (this.refreshInFlight === request) {
          this.refreshInFlight = null;
        }
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    this.refreshInFlight = request;
    return request;
  }

  beginAuthenticationOperation(): SessionOperationTicket {
    const ticket = this.invalidateSessionOperations();
    this.errorState.set(null);
    this.statusState.set('authenticating');
    return ticket;
  }

  beginLogout(): boolean {
    if (this.statusState() === 'logging-out') {
      return false;
    }

    this.errorState.set(null);
    this.statusState.set('logging-out');
    return true;
  }

  captureSessionGeneration(): SessionOperationTicket {
    return this.sessionGeneration;
  }

  isSessionGenerationCurrent(ticket: SessionOperationTicket): boolean {
    return ticket === this.sessionGeneration;
  }

  establishSessionIfCurrent(
    response: AuthTokenResponse,
    ticket: SessionOperationTicket,
  ): boolean {
    if (!this.isSessionGenerationCurrent(ticket)) {
      return false;
    }

    this.establishSession(response);
    return true;
  }

  setCurrentUserIfCurrent(user: UserResponse, ticket: SessionOperationTicket): boolean {
    if (!this.isSessionGenerationCurrent(ticket)) {
      return false;
    }

    this.userState.set(user);
    this.statusState.set('authenticated');
    return true;
  }

  setOperationErrorIfCurrent(error: ApiError, ticket: SessionOperationTicket): boolean {
    if (!this.isSessionGenerationCurrent(ticket)) {
      return false;
    }

    this.errorState.set(error);
    this.statusState.set(this.userState() ? 'authenticated' : 'anonymous');
    return true;
  }

  private establishSession(response: AuthTokenResponse): void {
    const stored = this.refreshTokens.save({
      refreshToken: response.refreshToken,
      refreshTokenExpiresAt: response.refreshTokenExpiresAt,
    });

    if (!stored) {
      this.clearSession();
      throw new ApiError(
        'The browser session could not be stored.',
        null,
        'unexpected',
        'Session unavailable',
      );
    }

    this.accessTokens.setAccessToken(response.accessToken);
    this.userState.set(response.user);
    this.errorState.set(null);
    this.statusState.set('authenticated');
  }

  clearOperationError(): void {
    this.errorState.set(null);
  }

  readRefreshTokenForLogout(): string | null {
    return this.refreshTokens.read()?.refreshToken ?? null;
  }

  clearSession(): void {
    this.invalidateSessionOperations();
    this.accessTokens.clearAccessToken();
    this.refreshTokens.clear();
    this.userState.set(null);
    this.errorState.set(null);
    this.statusState.set('anonymous');
  }

  private async restoreSession(): Promise<void> {
    this.statusState.set('initializing');
    const restoreGeneration = this.captureSessionGeneration();
    try {
      if (!this.hasRefreshSession()) {
        this.clearSession();
        return;
      }

      await firstValueFrom(
        this.refreshSession().pipe(timeout({ first: this.timing.startupRestoreTimeoutMs })),
      );
    } catch {
      if (this.isSessionGenerationCurrent(restoreGeneration)) {
        this.clearSession();
      }
    } finally {
      this.initializedState.set(true);
    }
  }

  private invalidateSessionOperations(): SessionOperationTicket {
    this.sessionGeneration += 1;
    this.refreshCancellation.next();
    return this.sessionGeneration;
  }
}
