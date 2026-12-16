import { NextRequest, NextResponse } from 'next/server';
import {
  isSessionCookieName,
  loginAfterSessionExpiredUrl,
  safeRedirectPath,
} from '@/utils/sessionExpired';

// Termine une session dont le token d'API a été révoqué par le back : efface le
// cookie next-auth (le JWT garde le token mort) et renvoie vers la connexion.
// Atteinte par une redirection du serveur ou par `useRnbApi` côté navigateur.
// Un GET depuis un autre site (lien, image) ne déconnecte personne.
const LEGITIMATE_FETCH_SITES = new Set(['same-origin', 'none']);

export function GET(request: NextRequest) {
  const redirectTo = safeRedirectPath(
    request.nextUrl.searchParams.get('redirect'),
  );
  const response = NextResponse.redirect(
    new URL(loginAfterSessionExpiredUrl(redirectTo), request.url),
  );

  // Absent sur un navigateur ancien : on fait confiance à la requête
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && !LEGITIMATE_FETCH_SITES.has(fetchSite)) {
    return response;
  }

  for (const { name } of request.cookies.getAll()) {
    if (isSessionCookieName(name)) {
      response.cookies.set(name, '', {
        maxAge: 0,
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        // Exigé par le navigateur pour toucher un cookie `__Secure-`
        secure: name.startsWith('__Secure-'),
      });
    }
  }
  return response;
}
