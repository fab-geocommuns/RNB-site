import type { Session } from 'next-auth';
import { redirect } from 'next/navigation';
import { createRnbApi } from '@/utils/rnbApi';
import { sessionExpiredUrl } from '@/utils/sessionExpired';

// Client API authentifié pour un composant serveur : un token révoqué par le
// back termine la session et renvoie vers la connexion, puis vers `currentPath`.
export function createSessionRnbApi(session: Session, currentPath: string) {
  return createRnbApi({
    token: session.accessToken,
    onSessionExpired: () => redirect(sessionExpiredUrl(currentPath)),
  });
}
