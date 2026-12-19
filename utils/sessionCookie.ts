import type { NextResponse } from 'next/server';

// Cookie of the next-auth session. Its name changed with the session id of
// RNB-coeur: a cookie set before holds an API key and is never read again.

// Same rule as next-auth for its own cookies (`getToken`, `useSecureCookies`)
export const SECURE_COOKIES =
  process.env.NEXTAUTH_URL?.startsWith('https://') ?? !!process.env.VERCEL;

export const SESSION_COOKIE_NAME = `${SECURE_COOKIES ? '__Secure-' : ''}rnb.session-token`;

// `__Secure-` in HTTPS, split into `.0`, `.1`… past 4 KB.
export const isSessionCookieName = (name: string) =>
  /^(__Secure-)?rnb\.session-token(\.\d+)?$/.test(name);

export const isLegacySessionCookieName = (name: string) =>
  /^(__Secure-)?next-auth\.session-token(\.\d+)?$/.test(name);

export function expireCookie({
  response,
  name,
}: {
  response: NextResponse;
  name: string;
}) {
  response.cookies.set(name, '', {
    maxAge: 0,
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    // Required by the browser to touch a `__Secure-` cookie
    secure: name.startsWith('__Secure-'),
  });
}
