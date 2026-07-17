const trailingSlashes = /\/+$/;
const leadingSlashes = /^\/+/;
const relativeOrigin = 'http://application.local';

export function normalizeBaseUrl(value: string): string {
  const normalized = value.trim().replace(trailingSlashes, '');

  if (!normalized) {
    throw new Error('Application URL configuration must not be empty.');
  }

  return normalized;
}

export function joinUrl(baseUrl: string, path: string): string {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const normalizedPath = path.trim().replace(leadingSlashes, '');

  return normalizedPath ? `${normalizedBase}/${normalizedPath}` : normalizedBase;
}

export function isUrlWithinBase(requestUrl: string, baseUrl: string): boolean {
  try {
    const normalizedBase = normalizeBaseUrl(baseUrl);
    const absoluteBase = parseAbsoluteUrl(normalizedBase);
    const absoluteRequest = parseAbsoluteUrl(requestUrl);

    if (absoluteBase && !absoluteRequest) {
      return false;
    }

    if (!absoluteBase && absoluteRequest) {
      return false;
    }

    const parsedBase = absoluteBase ?? new URL(normalizedBase, relativeOrigin);
    const parsedRequest = absoluteRequest ?? new URL(requestUrl, relativeOrigin);
    const basePath = parsedBase.pathname.replace(trailingSlashes, '') || '/';

    if (parsedRequest.username || parsedRequest.password) {
      return false;
    }

    if (parsedBase.origin !== parsedRequest.origin) {
      return false;
    }

    return (
      parsedRequest.pathname === basePath ||
      (basePath !== '/' && parsedRequest.pathname.startsWith(`${basePath}/`))
    );
  } catch {
    return false;
  }
}

function parseAbsoluteUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}
