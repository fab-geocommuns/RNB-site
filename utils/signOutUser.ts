import * as Sentry from '@sentry/nextjs';
import { signOut } from 'next-auth/react';

let signingOut = false;
// Two sign-outs at once would undo each other
let pendingSignOut: Promise<void> | null = null;

let keptLogoutUrl: string | null = null;

/** ProConnect sign-outs only: a local one never sets it. */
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

async function runSignOut(authProvider: string | undefined) {
  if (authProvider === 'proconnect') {
    signingOut = true;
    try {
      const logoutUrl = await proConnectLogoutUrl();
      await signOut({ redirect: false });
      window.location.href = logoutUrl;
      return;
    } catch (error) {
      signingOut = false;
      // Fall back to a local sign-out: the ProConnect session stays open
      Sentry.captureException(error);
    }
  }
  await signOut();
}

/** `authProvider` is a parameter because `getSession` returns null when its read fails. */
export function signOutUser(authProvider: string | undefined) {
  pendingSignOut ??= runSignOut(authProvider).finally(() => {
    pendingSignOut = null;
  });
  return pendingSignOut;
}
