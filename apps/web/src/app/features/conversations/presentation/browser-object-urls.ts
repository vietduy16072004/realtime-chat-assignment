import { InjectionToken } from '@angular/core';

export interface BrowserObjectUrls {
  create(value: Blob): string;
  revoke(url: string): void;
}

export const BROWSER_OBJECT_URLS = new InjectionToken<BrowserObjectUrls>('BROWSER_OBJECT_URLS', {
  providedIn: 'root',
  factory: () => ({
    create: (value) => URL.createObjectURL(value),
    revoke: (url) => URL.revokeObjectURL(url),
  }),
});
