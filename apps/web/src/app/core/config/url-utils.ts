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
  return isUrlWithinBasePath(requestUrl, baseUrl, false);
}

export function isNormalApiUrl(requestUrl: string, apiBaseUrl: string): boolean {
  return (
    isUrlWithinBase(requestUrl, apiBaseUrl) &&
    !isUrlWithinBasePath(requestUrl, joinUrl(apiBaseUrl, 'integration'), true)
  );
}

function isUrlWithinBasePath(
  requestUrl: string,
  baseUrl: string,
  ignorePathCase: boolean,
): boolean {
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
    const rawBasePath = canonicalPath(parsedBase.pathname).replace(trailingSlashes, '') || '/';
    const rawRequestPath = canonicalPath(parsedRequest.pathname);
    const basePath = ignorePathCase ? rawBasePath.toLowerCase() : rawBasePath;
    const requestPath = ignorePathCase ? rawRequestPath.toLowerCase() : rawRequestPath;

    if (parsedRequest.username || parsedRequest.password) {
      return false;
    }

    if (parsedBase.origin !== parsedRequest.origin) {
      return false;
    }

    return (
      requestPath === basePath ||
      (basePath !== '/' && requestPath.startsWith(`${basePath}/`))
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

function canonicalPath(pathname: string): string {
  return decodeURIComponent(pathname);
}
