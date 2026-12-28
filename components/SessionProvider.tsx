'use client';

import type { Session } from 'next-auth';
import { SessionProvider, getSession } from 'next-auth/react';
import { useEffect } from 'react';

type Props = {
  // Read on the server by the root layout: with an initial session, the
  // provider does not fetch /api/auth/session on mount.
  session: Session | null;
  // The request carries a session cookie, valid or not (httpOnly: only the
  // server sees it)
  hasSessionCookie: boolean;
  children: React.ReactNode;
};

// Only /api/auth/session can set the session cookie: the server read of the
// root layout cannot. Call it once per page load, after rendering, whenever
// the request carries the cookie:
// - signed in, it issues the cookie again for 30 days, so that an active user
//   stays signed in;
// - with a session the API refused (session null), it clears the dead cookie.
function ExtendSessionCookie({
  hasSessionCookie,
}: {
  hasSessionCookie: boolean;
}) {
  useEffect(() => {
    if (hasSessionCookie) {
      // No broadcast: other tabs do not need to refetch their session
      getSession({ broadcast: false });
    }
  }, [hasSessionCookie]);
  return null;
}

const RNBSessionProvider = ({ session, hasSessionCookie, children }: Props) => {
  return (
    <SessionProvider session={session}>
      <ExtendSessionCookie hasSessionCookie={hasSessionCookie} />
      {children}
    </SessionProvider>
  );
};

export default RNBSessionProvider;
