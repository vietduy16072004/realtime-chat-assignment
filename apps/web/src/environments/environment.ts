import { AppConfig } from '../app/core/config/app-config';

export const environment: AppConfig = {
  production: true,
  apiBaseUrl: '/api',
  signalRHubUrl: '/hubs/chat',
};
