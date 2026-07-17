import { InjectionToken, Provider } from '@angular/core';

import { normalizeBaseUrl } from './url-utils';

export interface AppConfig {
  readonly production: boolean;
  readonly apiBaseUrl: string;
  readonly signalRHubUrl: string;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');

export function createAppConfig(config: AppConfig): AppConfig {
  return Object.freeze({
    production: config.production,
    apiBaseUrl: normalizeBaseUrl(config.apiBaseUrl),
    signalRHubUrl: normalizeBaseUrl(config.signalRHubUrl),
  });
}

export function provideAppConfig(config: AppConfig): Provider {
  return {
    provide: APP_CONFIG,
    useValue: createAppConfig(config),
  };
}
