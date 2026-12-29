import * as Sentry from '@sentry/nextjs';
import { signOut } from 'next-auth/react';

let signingOut = false;
// Two sign-outs at once would undo each other
let pendingSignOut: Promise<void> | null = null;

/** ProConnect sign-outs only: a local one never sets it. */
export const isSigningOut = () => signingOut;

async function runSignOut(authProvider: string | undefined) {
  if (authProvider === 'proconnect') {
    signingOut = true;
    try {
      const res = await fetch('/api/auth/proconnect-logout');
      if (!res.ok) throw new Error(`proconnect-logout failed: ${res.status}`);
      const { logout_url: logoutUrl } = await res.json();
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
