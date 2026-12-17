'use client';

import { useSession } from 'next-auth/react';
import { useMemo } from 'react';
import { createRnbApi } from '@/utils/rnbApi';
import { sessionExpiredUrl } from '@/utils/sessionExpired';

// Plusieurs appels en vol peuvent recevoir le 401 : une seule redirection.
let leavingExpiredSession = false;

function leaveExpiredSession() {
  if (leavingExpiredSession) return;
  leavingExpiredSession = true;
  const { pathname, search, hash } = window.location;
  window.location.assign(sessionExpiredUrl(`${pathname}${search}${hash}`));
}

// Client API authentifié avec le token de la session next-auth. Un token
// révoqué par le back termine la session et renvoie vers la connexion.
export function useRnbApi() {
  const { data: session } = useSession();
  const token = session?.accessToken;
  return useMemo(
    () => createRnbApi({ token, onSessionExpired: leaveExpiredSession }),
    [token],
  );
}
