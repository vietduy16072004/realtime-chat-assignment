import { AppConfig } from '../app/core/config/app-config';

export const environment: AppConfig = {
  production: false,
  apiBaseUrl: 'http://localhost:5157/api',
  signalRHubUrl: 'http://localhost:5157/hubs/chat',
};
