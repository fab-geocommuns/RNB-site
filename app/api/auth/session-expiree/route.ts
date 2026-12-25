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
// server redirect or by `useRnbApi` in the browser. The cookie is cleared only
// once the API confirms its session is closed: a login in another tab may
// have replaced the refused session, which then leads straight back to
// `redirect`, and a GET from another site (link, image) must sign nobody out.
const LEGITIMATE_FETCH_SITES = new Set(['same-origin', 'none']);

// Session the cookie holds now, not necessarily the one the API refused
async function currentSessionState(): Promise<ApiSessionState> {
  const sessionId = await getSessionId();
  // An unreadable cookie holds no session to keep
  if (!sessionId) return ApiSessionState.Closed;
  return checkApiSession(sessionId);
}

export async function GET(request: NextRequest) {
  const redirectTo = safeRedirectPath(
    request.nextUrl.searchParams.get('redirect'),
  );
  const state = await currentSessionState();
  // The login page would send an open session to /edition
  if (state === ApiSessionState.Open) {
    return NextResponse.redirect(new URL(redirectTo, request.url));
  }

  const response = NextResponse.redirect(
    new URL(loginAfterSessionExpiredUrl(redirectTo), request.url),
  );
  // API unreachable: a page of the site has just seen the session refused,
  // a request from elsewhere (or without Sec-Fetch-Site) proves nothing
  const fromSite = LEGITIMATE_FETCH_SITES.has(
    request.headers.get('sec-fetch-site') ?? '',
  );
  if (state === ApiSessionState.Unknown && !fromSite) return response;

  for (const { name } of request.cookies.getAll()) {
    if (isSessionCookieName(name)) expireCookie({ response, name });
  }
  return response;
}
