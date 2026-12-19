'use client';

import { useSession } from 'next-auth/react';
import { createRnbApi, rnbApi } from '@/utils/rnbApi';
import { RELAY_BASE_PATH } from '@/utils/apiRelay';
import { sessionExpiredUrl } from '@/utils/sessionExpired';

// Several calls in flight may get the 401: a single redirection.
let leavingExpiredSession = false;

function leaveExpiredSession() {
  if (leavingExpiredSession) return;
  leavingExpiredSession = true;
  const { pathname, search, hash } = window.location;
  window.location.assign(sessionExpiredUrl(`${pathname}${search}${hash}`));
}

const relayApi = createRnbApi({
  baseUrl: RELAY_BASE_PATH,
  onSessionExpired: leaveExpiredSession,
});

// Signed in: the site relay, which adds the session id server-side; a session
// the API refuses ends and sends to the login page. Otherwise the public
// client, so an anonymous report still posts to the API.
export function useRnbApi() {
  const { status } = useSession();
  return status === 'authenticated' ? relayApi : rnbApi;
}
