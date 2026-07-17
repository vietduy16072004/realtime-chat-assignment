import { inject, Injectable } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

import { AuthSessionService } from '../../../core/auth/auth-session.service';
import { AUTH_TIMING } from '../../../core/auth/auth-timing';
import { ApiError } from '../../../core/http/api-error';
import { LoginRequest, RegisterRequest } from '../models/auth.models';
import { AuthApiService } from './auth-api.service';

@Injectable({ providedIn: 'root' })
export class AuthFacade {
  private readonly api = inject(AuthApiService);
  private readonly session = inject(AuthSessionService);
  private readonly timing = inject(AUTH_TIMING);

  readonly status = this.session.status;
  readonly currentUser = this.session.currentUser;
  readonly operationError = this.session.operationError;
  readonly initialized = this.session.initialized;
  readonly isAuthenticated = this.session.isAuthenticated;
  readonly isBusy = this.session.isBusy;

  initialize(): Promise<void> {
    return this.session.initialize();
  }

  async login(request: LoginRequest): Promise<boolean> {
    const ticket = this.session.beginAuthenticationOperation();

    try {
      const response = await firstValueFrom(
        this.api.login({ login: request.login.trim(), password: request.password }),
      );
      return this.session.establishSessionIfCurrent(response, ticket);
    } catch (error: unknown) {
      this.session.setOperationErrorIfCurrent(toApiError(error), ticket);
      return false;
    }
  }

  async register(request: RegisterRequest): Promise<boolean> {
    const ticket = this.session.beginAuthenticationOperation();

    try {
      const response = await firstValueFrom(
        this.api.register({
          email: request.email.trim(),
          username: request.username.trim(),
          password: request.password,
        }),
      );
      return this.session.establishSessionIfCurrent(response, ticket);
    } catch (error: unknown) {
      this.session.setOperationErrorIfCurrent(toApiError(error), ticket);
      return false;
    }
  }

  async loadCurrentUser(): Promise<boolean> {
    const ticket = this.session.captureSessionGeneration();
    try {
      return this.session.setCurrentUserIfCurrent(await firstValueFrom(this.api.me()), ticket);
    } catch (error: unknown) {
      this.session.setOperationErrorIfCurrent(toApiError(error), ticket);
      return false;
    }
  }

  async logout(): Promise<void> {
    if (!this.session.beginLogout()) {
      return;
    }

    const refreshToken = this.session.readRefreshTokenForLogout();
    this.session.clearSession();

    if (refreshToken) {
      void firstValueFrom(
        this.api
          .logout(refreshToken)
          .pipe(timeout({ first: this.timing.logoutRevokeTimeoutMs })),
      ).catch(() => {
        // Server revocation is best-effort; local credentials are already cleared.
      });
    }
  }

  clearOperationError(): void {
    this.session.clearOperationError();
  }
}

function toApiError(error: unknown): ApiError {
  return error instanceof ApiError
    ? error
    : new ApiError('The authentication request failed.', null, 'unexpected', 'Authentication error');
}
