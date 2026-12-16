// Fin de session quand le back a révoqué le token d'API gardé dans le JWT
// next-auth : la route `SESSION_EXPIRED_PATH` efface le cookie de session et
// renvoie vers la page de connexion. Partagé par le client (`useRnbApi`) et le
// serveur (`createSessionRnbApi`).

export const SESSION_EXPIRED_PATH = '/api/auth/session-expiree';

// Query param posé sur /connexion pour afficher le message de session expirée.
export const SESSION_EXPIRED_PARAM = 'session';
export const SESSION_EXPIRED_VALUE = 'expiree';

// Chemin relatif au site uniquement : pas d'URL absolue ni de `//hote`.
export function safeRedirectPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || /^\/[/\\]/.test(value)) return '/';
  return value;
}

export function sessionExpiredUrl(redirectTo: string): string {
  return `${SESSION_EXPIRED_PATH}?redirect=${encodeURIComponent(safeRedirectPath(redirectTo))}`;
}

export function loginAfterSessionExpiredUrl(redirectTo: string): string {
  const query = new URLSearchParams({
    redirect: safeRedirectPath(redirectTo),
    [SESSION_EXPIRED_PARAM]: SESSION_EXPIRED_VALUE,
  });
  return `/connexion?${query}`;
}

// next-auth v4 : `__Secure-` en HTTPS, découpé en `.0`, `.1`… au-delà de 4 Ko.
export const isSessionCookieName = (name: string) =>
  /^(__Secure-)?next-auth\.session-token(\.\d+)?$/.test(name);
