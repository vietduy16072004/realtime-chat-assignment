import { HttpErrorResponse } from '@angular/common/http';

import { mapApiError } from './api-error';

describe('mapApiError', () => {
  it('maps a network failure without exposing the transport body', () => {
    const result = mapApiError(new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }));

    expect(result.category).toBe('network');
    expect(result.status).toBe(0);
    expect(result.message).toContain('could not be reached');
    expect(result.problemDetails).toBeUndefined();
  });

  it('uses safe RFC ProblemDetails fields', () => {
    const result = mapApiError(
      new HttpErrorResponse({
        status: 400,
        error: {
          type: 'https://example.test/problems/validation',
          title: 'Bad Request',
          status: 400,
          detail: 'A field is invalid.',
          sensitiveExtension: 'must not be copied',
        },
      }),
    );

    expect(result.category).toBe('validation');
    expect(result.title).toBe('Bad Request');
    expect(result.message).toBe('A field is invalid.');
    expect(result.problemDetails).toEqual({
      type: 'https://example.test/problems/validation',
      title: 'Bad Request',
      status: 400,
      detail: 'A field is invalid.',
      instance: undefined,
    });
  });

  it('provides a stable message for an empty 401 response', () => {
    const result = mapApiError(new HttpErrorResponse({ status: 401 }));

    expect(result.category).toBe('authentication');
    expect(result.message).toBe('Authentication is required to continue.');
  });

  it('maps an unexpected 5xx response to a safe fallback', () => {
    const result = mapApiError(
      new HttpErrorResponse({ status: 502, error: { internalTrace: 'not copied' } }),
    );

    expect(result.category).toBe('server');
    expect(result.title).toBe('Server error');
    expect(result.message).toBe('The service encountered an unexpected error.');
    expect(result.problemDetails).toBeUndefined();
  });

  it.each([
    [403, 'authorization'],
    [404, 'not-found'],
    [409, 'conflict'],
    [503, 'unavailable'],
  ] as const)('maps status %i to %s', (status, category) => {
    expect(mapApiError(new HttpErrorResponse({ status })).category).toBe(category);
  });
});
