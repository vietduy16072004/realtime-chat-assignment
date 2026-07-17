import { HttpBackend, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, throwError } from 'rxjs';

import { ApiError, mapApiError } from '../../../core/http/api-error';
import { ApiUrlBuilder } from '../../../core/http/api-url-builder';
import { AuthTokenResponse, RefreshTokenRequest } from '../models/auth.models';

@Injectable({ providedIn: 'root' })
export class AuthRefreshClient {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly urls = inject(ApiUrlBuilder);

  refresh(refreshToken: string): Observable<AuthTokenResponse> {
    const request: RefreshTokenRequest = { refreshToken };
    return this.http
      .post<AuthTokenResponse>(this.urls.build('/auth/refresh'), request)
      .pipe(
        catchError((error: unknown) =>
          throwError(() =>
            error instanceof HttpErrorResponse
              ? mapApiError(error)
              : new ApiError('Session refresh failed.', null, 'unexpected', 'Session error'),
          ),
        ),
      );
  }
}
