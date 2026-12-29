'use client';

import { useSession } from 'next-auth/react';
import { useMemo } from 'react';
import { createRnbApi, rnbApi } from '@/utils/rnbApi';
import {
  RELAY_ACCOUNT_HEADER,
  RELAY_BASE_PATH,
  relayAccountHeaderValue,
} from '@/utils/apiRelay';
import { sessionExpiredUrl } from '@/utils/sessionExpired';
import { isSigningOut } from '@/utils/signOutUser';

// Several calls in flight may get the 401: a single redirection.
let leavingExpiredSession = false;

function leaveExpiredSession() {
  // The login redirect would replace the one to ProConnect during a sign-out
  if (leavingExpiredSession || isSigningOut()) return;
  leavingExpiredSession = true;
  const { pathname, search, hash } = window.location;
  window.location.assign(sessionExpiredUrl(`${pathname}${search}${hash}`));
}

// Signed in: the site relay, which adds the session id server-side, for the
// account the page shows only; a session the API refuses ends and sends to the
// login page. Otherwise the public client, so an anonymous report still posts
// to the API.
// `account`: the account a page rendered by the server shows. The browser may
// already have read the session of another one, signed in from another tab.
export function useRnbApi({ account }: { account?: string } = {}) {
  const { status, data: session } = useSession();
  const signedIn = status === 'authenticated';
  const username = account ?? session?.username;
  return useMemo(
    () =>
      signedIn
        ? createRnbApi({
            baseUrl: RELAY_BASE_PATH,
            headers: {
              [RELAY_ACCOUNT_HEADER]: relayAccountHeaderValue(username),
            },
            onSessionExpired: leaveExpiredSession,
          })
        : rnbApi,
    [signedIn, username],
  );
}
