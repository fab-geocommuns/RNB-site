import * as Sentry from '@sentry/nextjs';
import { getSession, signOut } from 'next-auth/react';

let signingOut = false;
// Two sign-outs at once would undo each other
let pendingSignOut: Promise<void> | null = null;

let keptLogoutUrl: string | null = null;

/** Until the page leaves for ProConnect: false again before a local sign-out. */
export const isSigningOut = () => signingOut;

const readLogoutUrl = () => fetch('/api/auth/proconnect-logout');

async function logoutUrlOf(res: Response): Promise<string> {
  if (!res.ok) throw new Error(`proconnect-logout failed: ${res.status}`);
  return (await res.json()).logout_url;
}

/**
 * To call before closing the API session of a signed-in ProConnect user: the
 * API then refuses to give the address that also closes the ProConnect session.
 */
export async function keepProConnectLogoutUrl() {
  try {
    keptLogoutUrl = await logoutUrlOf(await readLogoutUrl());
  } catch (error) {
    // The action of the user goes on
    Sentry.captureException(error);
  }
}

async function proConnectLogoutUrl() {
  const res = await readLogoutUrl();
  return res.status === 401 && keptLogoutUrl ? keptLogoutUrl : logoutUrlOf(res);
}

// Another tab may have replaced the session the page shows
async function currentAuthProvider(shownAuthProvider: string | undefined) {
  const session = await getSession({ broadcast: false });
  // null also when the read fails
  return session ? session.authProvider : shownAuthProvider;
}

async function runSignOut(shownAuthProvider: string | undefined) {
  signingOut = true;
  try {
    if ((await currentAuthProvider(shownAuthProvider)) === 'proconnect') {
      const logoutUrl = await proConnectLogoutUrl();
      await signOut({ redirect: false });
      window.location.href = logoutUrl;
      return;
    }
  } catch (error) {
    // Fall back to a local sign-out: the ProConnect session stays open
    Sentry.captureException(error);
  }
  signingOut = false;
  await signOut();
}

/** `authProvider`: the one the page shows, used when the session cannot be read. */
export function signOutUser(authProvider: string | undefined) {
  pendingSignOut ??= runSignOut(authProvider).finally(() => {
    pendingSignOut = null;
  });
  return pendingSignOut;
}
