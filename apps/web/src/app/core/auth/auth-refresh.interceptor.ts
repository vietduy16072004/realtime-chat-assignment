import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';

import { AuthSessionService } from './auth-session.service';
import {
  AUTH_MANAGED_REQUEST,
  AUTH_RETRY_ATTEMPTED,
  SKIP_AUTH_REFRESH,
} from './auth-http-context';
import { AccessTokenStore } from './access-token.store';

export const authRefreshInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(AuthSessionService);
  const accessTokens = inject(AccessTokenStore);

  return next(request).pipe(
    catchError((error: unknown) => {
      const shouldRefresh =
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        request.context.get(AUTH_MANAGED_REQUEST) &&
        !request.context.get(AUTH_RETRY_ATTEMPTED) &&
        !request.context.get(SKIP_AUTH_REFRESH) &&
        session.hasRefreshSession();

      if (!shouldRefresh) {
        return throwError(() => error);
      }

      return session.refreshSession().pipe(
        switchMap(() => {
          const accessToken = accessTokens.readAccessToken();
          if (!accessToken) {
            return throwError(() => error);
          }

          return next(
            request.clone({
              setHeaders: { Authorization: `Bearer ${accessToken}` },
              context: request.context.set(AUTH_RETRY_ATTEMPTED, true),
            }),
          );
        }),
      );
    }),
  );
};
