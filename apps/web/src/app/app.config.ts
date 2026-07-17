import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';

import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { authTokenInterceptor } from './core/auth/auth-token.interceptor';
import { authRefreshInterceptor } from './core/auth/auth-refresh.interceptor';
import { AuthSessionService } from './core/auth/auth-session.service';
import {
  RefreshTokenStore,
  SessionStorageRefreshTokenStore,
} from './core/auth/refresh-token.store';
import { provideAppConfig } from './core/config/app-config';
import { apiErrorInterceptor } from './core/http/api-error.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAppConfig(environment),
    { provide: RefreshTokenStore, useClass: SessionStorageRefreshTokenStore },
    // Response errors flow right-to-left, so refresh observes raw 401s before API error mapping.
    provideHttpClient(
      withInterceptors([authTokenInterceptor, apiErrorInterceptor, authRefreshInterceptor]),
    ),
    provideRouter(routes),
    provideAppInitializer(() => inject(AuthSessionService).initialize()),
  ],
};
