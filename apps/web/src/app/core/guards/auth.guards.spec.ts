import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  GuardResult,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { firstValueFrom, isObservable } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../auth/auth-session.service';
import { authGuard, guestGuard } from './auth.guards';

describe('authentication guards', () => {
  const authenticated = signal(false);
  let initialize: ReturnType<typeof vi.fn>;
  let router: Router;

  beforeEach(() => {
    authenticated.set(false);
    initialize = vi.fn(async () => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthSessionService,
          useValue: { initialize, isAuthenticated: authenticated },
        },
      ],
    });
    router = TestBed.inject(Router);
  });

  it('allows an authenticated user through the auth guard after initialization', async () => {
    authenticated.set(true);

    expect(await runGuard(authGuard, '/app')).toBe(true);
    expect(initialize).toHaveBeenCalledOnce();
  });

  it('returns a login UrlTree with the requested internal return URL for an anonymous user', async () => {
    const result = await runGuard(authGuard, '/app?view=recent');

    expect(result).not.toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe(
      '/auth/login?returnUrl=%2Fapp%3Fview%3Drecent',
    );
  });

  it('preserves a canonical conversation URL for login return navigation', async () => {
    const result = await runGuard(
      authGuard,
      '/app/conversations/00000000-0000-0000-0000-000000000901',
    );

    expect(router.serializeUrl(result as UrlTree)).toBe(
      '/auth/login?returnUrl=%2Fapp%2Fconversations%2F00000000-0000-0000-0000-000000000901',
    );
  });

  it('allows an anonymous user through the guest guard', async () => {
    expect(await runGuard(guestGuard, '/auth/login')).toBe(true);
  });

  it('redirects an authenticated guest route to protected home', async () => {
    authenticated.set(true);
    const result = await runGuard(guestGuard, '/auth/login');

    expect(router.serializeUrl(result as UrlTree)).toBe('/app');
  });

  it('waits for session initialization before deciding', async () => {
    let finishInitialization: (() => void) | undefined;
    initialize.mockImplementation(
      () => new Promise<void>((resolve) => (finishInitialization = resolve)),
    );

    const result = runGuard(authGuard, '/app');
    await Promise.resolve();
    authenticated.set(true);
    finishInitialization?.();

    expect(await result).toBe(true);
  });
});

async function runGuard(guard: CanActivateFn, url: string): Promise<GuardResult> {
  const result = TestBed.runInInjectionContext(() =>
    guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  );
  if (isObservable(result)) return firstValueFrom(result);
  return Promise.resolve(result);
}
