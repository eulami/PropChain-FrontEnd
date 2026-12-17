import { middleware, config } from '../../middleware';

// Minimal NextResponse stand-in for jsdom (no Web Request/Response globals).
jest.mock('next/server', () => {
  class MockNextResponse {
    status: number;
    headers: Map<string, string>;
    body?: unknown;
    redirectUrl?: string;

    constructor(status: number, body?: unknown) {
      this.status = status;
      this.headers = new Map();
      this.body = body;
    }

    static redirect(url: URL) {
      const response = new MockNextResponse(307);
      response.redirectUrl = url.toString();
      return response;
    }

    static next(init?: unknown) {
      return new MockNextResponse(200, init);
    }
  }

  return { NextResponse: MockNextResponse };
});

const makeRequest = (pathname: string, token?: string) =>
  ({
    url: `https://propchain.example${pathname}`,
    nextUrl: { pathname },
    cookies: {
      get: jest.fn((name: string) =>
        name === 'auth-token' && token ? { value: token } : undefined
      ),
    },
  }) as any;

describe('route protection middleware', () => {
  const protectedRoutes = ['/dashboard', '/portfolio', '/settings', '/invest'];

  it.each(protectedRoutes)(
    'redirects unauthenticated requests for %s to home with callbackUrl',
    (route) => {
      const response = middleware(makeRequest(route));

      expect(response.status).toBe(307);
      const redirectUrl = new URL(response.redirectUrl!);
      expect(redirectUrl.origin).toBe('https://propchain.example');
      expect(redirectUrl.pathname).toBe('/');
      expect(redirectUrl.searchParams.get('callbackUrl')).toBe(route);
    }
  );

  it('preserves nested pathname in callbackUrl', () => {
    const pathname = '/dashboard/properties/42';
    const response = middleware(makeRequest(pathname));

    const redirectUrl = new URL(response.redirectUrl!);
    expect(redirectUrl.searchParams.get('callbackUrl')).toBe(pathname);
  });

  it.each(protectedRoutes)(
    'allows authenticated requests for %s',
    (route) => {
      const response = middleware(makeRequest(route, 'valid-token'));

      expect(response.status).toBe(200);
      expect(response.redirectUrl).toBeUndefined();
    }
  );

  it.each(['/', '/properties', '/about', '/login'])(
    'allows public route %s without an auth token',
    (route) => {
      const response = middleware(makeRequest(route));

      expect(response.status).toBe(200);
      expect(response.redirectUrl).toBeUndefined();
    }
  );

  it('does not treat an empty auth cookie as authenticated', () => {
    const response = middleware(makeRequest('/dashboard', ''));

    expect(response.status).toBe(307);
  });

  it('matches every protected route family in the config matcher', () => {
    expect(config.matcher).toEqual([
      '/dashboard/:path*',
      '/portfolio/:path*',
      '/settings/:path*',
      '/invest/:path*',
    ]);
  });
});
