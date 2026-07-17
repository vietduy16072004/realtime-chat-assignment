import { InjectionToken } from '@angular/core';

export interface AuthTiming {
  readonly startupRestoreTimeoutMs: number;
  readonly logoutRevokeTimeoutMs: number;
}

export const AUTH_TIMING = new InjectionToken<AuthTiming>('AUTH_TIMING', {
  providedIn: 'root',
  factory: () => ({
    startupRestoreTimeoutMs: 10_000,
    logoutRevokeTimeoutMs: 5_000,
  }),
});
