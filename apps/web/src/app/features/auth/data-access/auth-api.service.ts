import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { SKIP_ACCESS_TOKEN, SKIP_AUTH_REFRESH } from '../../../core/auth/auth-http-context';
import { ApiUrlBuilder } from '../../../core/http/api-url-builder';
import {
  AuthTokenResponse,
  LoginRequest,
  LogoutRequest,
  RegisterRequest,
  UserResponse,
} from '../models/auth.models';
import { AuthRefreshClient } from './auth-refresh.client';

@Injectable({ providedIn: 'root' })
export class AuthApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlBuilder);
  private readonly refreshClient = inject(AuthRefreshClient);

  register(request: RegisterRequest): Observable<AuthTokenResponse> {
    return this.http.post<AuthTokenResponse>(this.urls.build('/auth/register'), request, {
      context: anonymousAuthContext(),
    });
  }

  login(request: LoginRequest): Observable<AuthTokenResponse> {
    return this.http.post<AuthTokenResponse>(this.urls.build('/auth/login'), request, {
      context: anonymousAuthContext(),
    });
  }

  refresh(refreshToken: string): Observable<AuthTokenResponse> {
    return this.refreshClient.refresh(refreshToken);
  }

  logout(refreshToken: string): Observable<void> {
    const request: LogoutRequest = { refreshToken };
    return this.http.post<void>(this.urls.build('/auth/logout'), request, {
      context: anonymousAuthContext(),
    });
  }

  me(): Observable<UserResponse> {
    return this.http.get<UserResponse>(this.urls.build('/auth/me'));
  }
}

function anonymousAuthContext(): HttpContext {
  return new HttpContext().set(SKIP_ACCESS_TOKEN, true).set(SKIP_AUTH_REFRESH, true);
}
