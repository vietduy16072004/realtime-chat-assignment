import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class AccessTokenStore {
  private accessToken: string | null = null;

  readAccessToken(): string | null {
    return this.accessToken;
  }

  setAccessToken(token: string): void {
    const normalized = token.trim();
    this.accessToken = normalized || null;
  }

  clearAccessToken(): void {
    this.accessToken = null;
  }
}
