export const protectedHomeUrl = '/app';

const ambiguousEncodedPathSeparator = /%(?:2f|5c)/i;
const guestAuthPaths = ['/auth/login', '/auth/register'] as const;

export function safeReturnUrl(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return protectedHomeUrl;
  }

  try {
    const parsed = new URL(value, 'http://application.local');
    if (parsed.origin !== 'http://application.local') {
      return protectedHomeUrl;
    }

    decodeURIComponent(value);
    if (ambiguousEncodedPathSeparator.test(parsed.pathname)) {
      return protectedHomeUrl;
    }

    const canonicalPath = decodeURIComponent(parsed.pathname);
    if (
      canonicalPath.startsWith('//') ||
      canonicalPath.includes('\\') ||
      guestAuthPaths.some(
        (authPath) => canonicalPath === authPath || canonicalPath.startsWith(`${authPath}/`),
      )
    ) {
      return protectedHomeUrl;
    }

    return `${canonicalPath}${parsed.search}${parsed.hash}`;
  } catch {
    return protectedHomeUrl;
  }
}
