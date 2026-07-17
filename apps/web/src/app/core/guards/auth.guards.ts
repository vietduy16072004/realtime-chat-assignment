import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthSessionService } from '../auth/auth-session.service';
import { protectedHomeUrl, safeReturnUrl } from './return-url';

export const authGuard: CanActivateFn = async (_route, state) => {
  const session = inject(AuthSessionService);
  const router = inject(Router);
  await session.initialize();

  return session.isAuthenticated()
    ? true
    : router.createUrlTree(['/auth/login'], {
        queryParams: { returnUrl: safeReturnUrl(state.url) },
      });
};

export const guestGuard: CanActivateFn = async () => {
  const session = inject(AuthSessionService);
  const router = inject(Router);
  await session.initialize();

  return session.isAuthenticated() ? router.parseUrl(protectedHomeUrl) : true;
};
