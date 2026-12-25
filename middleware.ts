import { NextRequest, NextResponse } from 'next/server';
import { expireCookie, isLegacySessionCookieName } from '@/utils/sessionCookie';

// Taken from https://nextjs.org/docs/app/guides/content-security-policy
function cspMiddleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const rnbApiOrigin = new URL(process.env.NEXT_PUBLIC_API_BASE!).origin;
  const banApiOrigins = [
    'https://data.geopf.fr/',
    'https://plateforme.adresse.data.gouv.fr',
  ];
  const tileOrigins = [
    'https://data.geopf.fr/',
    'https://openmaptiles.geo.data.gouv.fr/',
    'https://openmaptiles.data.gouv.fr/',
    'https://openmaptiles.github.io/',
  ];
  const sentryOrigin = 'https://sentry.incubateur.net/';
  const analyticsOrigins = [
    'https://cdn.us.heap-api.com',
    'https://c.us.heap-api.com',
    'https://cdn.eu.heap-api.com',
    'https://c.eu.heap-api.com',
    'https://heapanalytics.com',
  ];
  const connectOrigins = [
    rnbApiOrigin,
    ...banApiOrigins,
    ...tileOrigins,
    sentryOrigin,
    ...analyticsOrigins,
  ];
  const frameOrigins = ['https://rnb-api.beta.gouv.fr/'];
  const mediaOrigins = [
    'https://rnb-open.s3.fr-par.scw.cloud/',
    'https://referentiel-national-du-batiment.ghost.io/',
    'https://storage.ghost.io/',
    ...analyticsOrigins,
  ];
  // We allow `unsafe-inline` for the style-src directive because of https://github.com/vercel/next.js/issues/57415
  // When it's fixed, we can remove it.
  const cspHeader = `
    default-src 'self';
    frame-src 'self' ${frameOrigins.join(' ')};
    connect-src 'self' ${connectOrigins.join(' ')};
    script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval' ${isDev ? "'unsafe-eval'" : ''};
    style-src 'self' 'unsafe-inline';
    media-src 'self' blob: data: ${mediaOrigins.join(' ')};
    img-src 'self' blob: data: ${mediaOrigins.join(' ')};
    font-src 'self';
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    upgrade-insecure-requests;
`;
  // Replace newline characters and spaces
  const contentSecurityPolicyHeaderValue = cspHeader
    .replace(/\s{2,}/g, ' ')
    .trim();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);

  requestHeaders.set(
    'Content-Security-Policy',
    contentSecurityPolicyHeaderValue,
  );

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set(
    'Content-Security-Policy',
    contentSecurityPolicyHeaderValue,
  );

  return response;
}

// A session cookie set before the session id of RNB-coeur holds an API key:
// next-auth no longer reads it, the browser drops it.
function expireLegacySessionCookies({
  request,
  response,
}: {
  request: NextRequest;
  response: NextResponse;
}) {
  for (const { name } of request.cookies.getAll()) {
    if (isLegacySessionCookieName(name)) expireCookie({ response, name });
  }
}

export function middleware(request: NextRequest) {
  const response = cspMiddleware(request);
  expireLegacySessionCookies({ request, response });
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - monitoring (Sentry tunnel route, must be excluded per Sentry docs)
     */
    {
      source: '/((?!_next/static|_next/image|favicon.ico|monitoring).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
