// Server only (route handlers and server components): the RNB-coeur session id
// lives in the next-auth JWT and never reaches the browser.

import type { Session } from 'next-auth';
import { getToken } from 'next-auth/jwt';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextRequest } from 'next/server';
import { auth } from '@/app/api/auth/[...nextauth]/auth';
import { createRnbApi } from '@/utils/rnbApi';
import { sessionExpiredUrl } from '@/utils/sessionExpired';
import {
  isSessionCookieName,
  SESSION_COOKIE_NAME,
} from '@/utils/sessionCookie';

// Valid or not: a cookie the API refused stays until /api/auth/session or
// the session expired route clears it
export async function hasSessionCookie(): Promise<boolean> {
  return (await cookies())
    .getAll()
    .some(({ name }) => isSessionCookieName(name));
}

// Session of a page reserved to signed-in users. Without one, a request that
// still carries a session cookie had its session refused by the API: the
// session expired route clears the cookie and tells the user. A visitor is
// only sent to the login page, then back to `currentPath`.
export async function requireSession(currentPath: string): Promise<Session> {
  const session = await auth();
  if (session) return session;
  redirect(
    (await hasSessionCookie())
      ? sessionExpiredUrl(currentPath)
      : `/connexion?redirect=${encodeURIComponent(currentPath)}`,
  );
}

async function readSessionJwt() {
  return getToken({
    // getToken only reads the cookies and headers of the request: the URL is
    // a placeholder
    req: new NextRequest('http://localhost', { headers: await headers() }),
    cookieName: SESSION_COOKIE_NAME,
  });
}

export async function getSessionId(): Promise<string | null> {
  return (await readSessionJwt())?.sessionId ?? null;
}

// Session id of the cookie and the account it was opened for
export async function getSessionOwner(): Promise<{
  sessionId: string;
  username: string | undefined;
} | null> {
  const jwt = await readSessionJwt();
  return jwt?.sessionId
    ? { sessionId: jwt.sessionId, username: jwt.username }
    : null;
}

// RNB-coeur user id, set by next-auth from the user returned at login
export async function getSessionUserId(): Promise<string | null> {
  return (await readSessionJwt())?.sub ?? null;
}

// Authenticated API client of a server page: a session refused by the API ends
// the next-auth session and sends to the login page, then back to `currentPath`.
export async function createSessionRnbApi(currentPath: string) {
  const sessionId = await getSessionId();
  if (!sessionId) {
    redirect(sessionExpiredUrl(currentPath));
  }
  return createRnbApi({
    token: sessionId,
    onSessionExpired: () => redirect(sessionExpiredUrl(currentPath)),
  });
}
