import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { APP_CONFIG } from '../config/app-config';
import { isNormalApiUrl } from '../config/url-utils';
import { AccessTokenStore } from './access-token.store';
import { AUTH_MANAGED_REQUEST, SKIP_ACCESS_TOKEN } from './auth-http-context';

export const authTokenInterceptor: HttpInterceptorFn = (request, next) => {
  const config = inject(APP_CONFIG);
  const token = inject(AccessTokenStore).readAccessToken();

  if (
    request.headers.has('Authorization') ||
    request.context.get(SKIP_ACCESS_TOKEN) ||
    !token ||
    !isNormalApiUrl(request.url, config.apiBaseUrl)
  ) {
    return next(request);
  }

  return next(
    request.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
      context: request.context.set(AUTH_MANAGED_REQUEST, true),
    }),
  );
};
