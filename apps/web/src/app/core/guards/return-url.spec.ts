import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it.each([
    ['/app', '/app'],
    ['/app?x=1', '/app?x=1'],
    ['/app#section', '/app#section'],
    [
      '/app/conversations/00000000-0000-0000-0000-000000000901',
      '/app/conversations/00000000-0000-0000-0000-000000000901',
    ],
    ['/app?next=%2Fapp%3Fx%3D1', '/app?next=%2Fapp%3Fx%3D1'],
  ])('keeps unambiguous internal return URL %s', (value, expected) => {
    expect(safeReturnUrl(value)).toBe(expected);
  });

  it.each([
    'https://example.test/app',
    '//example.test/app',
    '/\\example.test/app',
    '/%2f%2fevil.example',
    '/%2F%2Fevil.example',
    '/%5cevil.example',
    '/%5Cevil.example',
    '/%E0%A4%A',
    'app',
    '/auth/login',
    '/auth/register?returnUrl=/app',
    '/auth/login/child',
    '/auth/register/child',
    'javascript:alert(1)',
  ])('rejects unsafe or looping return URL %s', (value) => {
    expect(safeReturnUrl(value)).toBe('/app');
  });

  it('uses protected home when the return URL is absent', () => {
    expect(safeReturnUrl(null)).toBe('/app');
  });
});
