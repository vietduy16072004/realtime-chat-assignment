import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { APP_CONFIG } from '../config/app-config';
import { isUrlWithinBase } from '../config/url-utils';
import { AccessTokenStore } from './access-token.store';

export const authTokenInterceptor: HttpInterceptorFn = (request, next) => {
  const config = inject(APP_CONFIG);
  const token = inject(AccessTokenStore).readAccessToken();

  if (
    request.headers.has('Authorization') ||
    !token ||
    !isUrlWithinBase(request.url, config.apiBaseUrl)
  ) {
    return next(request);
  }

  return next(
    request.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    }),
  );
};
