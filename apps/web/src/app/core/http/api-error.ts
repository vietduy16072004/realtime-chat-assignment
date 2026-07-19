import { HttpErrorResponse } from '@angular/common/http';

import { ProblemDetails } from './problem-details';

export type ApiErrorCategory =
  | 'network'
  | 'validation'
  | 'authentication'
  | 'authorization'
  | 'not-found'
  | 'conflict'
  | 'unavailable'
  | 'server'
  | 'unexpected';

export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    message: string,
    readonly status: number | null,
    readonly category: ApiErrorCategory,
    readonly title: string,
    readonly problemDetails?: ProblemDetails,
  ) {
    super(message);
  }
}

const statusDefaults: Readonly<
  Record<
    number,
    { readonly category: ApiErrorCategory; readonly title: string; readonly message: string }
  >
> = {
  400: { category: 'validation', title: 'Invalid request', message: 'The request is invalid.' },
  401: {
    category: 'authentication',
    title: 'Authentication required',
    message: 'Authentication is required to continue.',
  },
  403: {
    category: 'authorization',
    title: 'Access denied',
    message: 'You do not have permission to perform this action.',
  },
  404: {
    category: 'not-found',
    title: 'Not found',
    message: 'The requested resource was not found.',
  },
  409: {
    category: 'conflict',
    title: 'Conflict',
    message: 'The request conflicts with the current resource state.',
  },
  503: {
    category: 'unavailable',
    title: 'Service unavailable',
    message: 'The service is temporarily unavailable.',
  },
};

export function mapApiError(error: HttpErrorResponse): ApiError {
  if (error.status === 0) {
    return new ApiError(
      'The API could not be reached. Check your connection and try again.',
      0,
      'network',
      'Network error',
    );
  }

  const problemDetails = readProblemDetails(error.error);
  const fallback = statusDefaults[error.status];
  const category = fallback?.category ?? (error.status >= 500 ? 'server' : 'unexpected');
  const title = problemDetails?.title ?? fallback?.title ?? defaultTitle(error.status);
  const message = problemDetails?.detail ?? fallback?.message ?? defaultMessage(error.status);

  return new ApiError(message, error.status, category, title, problemDetails);
}

function readProblemDetails(value: unknown): ProblemDetails | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const problemDetails: ProblemDetails = {
    type: readString(value['type']),
    title: readString(value['title']),
    status: typeof value['status'] === 'number' ? value['status'] : undefined,
    detail: readString(value['detail']),
    instance: readString(value['instance']),
    code: readString(value['code']),
  };

  return Object.values(problemDetails).some((item) => item !== undefined)
    ? problemDetails
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function defaultTitle(status: number): string {
  return status >= 500 ? 'Server error' : 'Request failed';
}

function defaultMessage(status: number): string {
  return status >= 500
    ? 'The service encountered an unexpected error.'
    : 'The request could not be completed.';
}
