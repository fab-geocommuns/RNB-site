import { NextRequest, NextResponse } from 'next/server';
import {
  ApiSessionState,
  checkApiSession,
} from '@/app/api/auth/[...nextauth]/auth';
import { getSessionId } from '@/utils/serverSession';
import {
  loginAfterSessionExpiredUrl,
  safeRedirectPath,
} from '@/utils/sessionExpired';
import { expireCookie, isSessionCookieName } from '@/utils/sessionCookie';

// Ends a session the API no longer accepts: clears the next-auth cookie (its
// JWT keeps the dead session id) and sends to the login page. Reached by a
// server redirect or by `useRnbApi` in the browser. A GET from another site
// (link, image) only clears a session the API has already closed, so it signs
// nobody out.
const LEGITIMATE_FETCH_SITES = new Set(['same-origin', 'none']);

async function isApiSessionClosed(): Promise<boolean> {
  const sessionId = await getSessionId();
  if (!sessionId) return false;
  // State unknown: the session is kept
  return (await checkApiSession(sessionId)) === ApiSessionState.Closed;
}

export async function GET(request: NextRequest) {
  const redirectTo = safeRedirectPath(
    request.nextUrl.searchParams.get('redirect'),
  );
  const response = NextResponse.redirect(
    new URL(loginAfterSessionExpiredUrl(redirectTo), request.url),
  );

  // Absent on an old browser: the request is trusted
  const fetchSite = request.headers.get('sec-fetch-site');
  if (
    fetchSite &&
    !LEGITIMATE_FETCH_SITES.has(fetchSite) &&
    !(await isApiSessionClosed())
  ) {
    return response;
  }

  for (const { name } of request.cookies.getAll()) {
    if (isSessionCookieName(name)) expireCookie({ response, name });
  }
  return response;
}
