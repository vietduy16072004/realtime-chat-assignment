import { TestBed } from '@angular/core/testing';

import { APP_CONFIG, provideAppConfig } from './app-config';
import { ApiUrlBuilder } from '../http/api-url-builder';
import { isNormalApiUrl, isUrlWithinBase, joinUrl, normalizeBaseUrl } from './url-utils';

describe('application configuration', () => {
  it('provides a normalized typed configuration', () => {
    TestBed.configureTestingModule({
      providers: [
        provideAppConfig({
          production: false,
          apiBaseUrl: 'http://localhost:5157/api/',
          signalRHubUrl: 'http://localhost:5157/hubs/chat/',
        }),
      ],
    });

    expect(TestBed.inject(APP_CONFIG)).toEqual({
      production: false,
      apiBaseUrl: 'http://localhost:5157/api',
      signalRHubUrl: 'http://localhost:5157/hubs/chat',
    });
    expect(TestBed.inject(ApiUrlBuilder).build('/health')).toBe(
      'http://localhost:5157/api/health',
    );
  });

  it('normalizes URL boundaries without producing duplicate slashes', () => {
    expect(normalizeBaseUrl(' /api/// ')).toBe('/api');
    expect(joinUrl('/api/', '/health')).toBe('/api/health');
    expect(joinUrl('http://localhost:5157/api///', 'users/search')).toBe(
      'http://localhost:5157/api/users/search',
    );
  });

  it('matches complete URL path segments instead of string prefixes', () => {
    const baseUrl = 'http://localhost:5157/api';

    expect(isUrlWithinBase('http://localhost:5157/api/users', baseUrl)).toBe(true);
    expect(isUrlWithinBase('http://localhost:5157/api-malicious/users', baseUrl)).toBe(false);
    expect(isUrlWithinBase('http://localhost:5157.evil.example/api/users', baseUrl)).toBe(false);
    expect(isUrlWithinBase('http://user:password@localhost:5157/api/users', baseUrl)).toBe(false);
  });

  it('allows only relative requests when the configured API base is relative', () => {
    expect(isUrlWithinBase('/api/health', '/api')).toBe(true);
    expect(isUrlWithinBase('https://example.test/api/health', '/api')).toBe(false);
    expect(isUrlWithinBase('//example.test/api/health', '/api')).toBe(false);
  });

  it('excludes the canonical Integration API path while retaining normal API routes', () => {
    for (const requestUrl of [
      'http://localhost:5157/api/integration',
      'http://localhost:5157/api/integration/conversations',
      'http://localhost:5157/api/%69ntegration/conversations',
      'http://localhost:5157/api/Integration/conversations',
    ]) {
      expect(isNormalApiUrl(requestUrl, 'http://localhost:5157/api')).toBe(false);
    }

    for (const requestUrl of ['/api/integration', '/api/integration/conversations']) {
      expect(isNormalApiUrl(requestUrl, '/api')).toBe(false);
    }

    for (const requestUrl of ['/api/auth/me', '/api/conversations', '/api/media/images']) {
      expect(isNormalApiUrl(requestUrl, '/api')).toBe(true);
    }
  });
});
