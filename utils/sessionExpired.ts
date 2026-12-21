// End of a session the API no longer accepts (expired, closed by a logout,
// a password change or a 2FA activation): the `SESSION_EXPIRED_PATH` route
// clears the session cookie and sends to the login page. Shared by the browser
// (`useRnbApi`) and the server (`createSessionRnbApi`).

export const SESSION_EXPIRED_PATH = '/api/auth/session-expiree';

// Query param set on /connexion to show the session expired message
export const SESSION_EXPIRED_PARAM = 'session';
export const SESSION_EXPIRED_VALUE = 'expiree';

const PLACEHOLDER_ORIGIN = 'http://site.invalid';

// A path of the site only, judged as the browser resolves it: `/\t/host`
// loses its tab and becomes `//host`, `/.//host` loses its dot segment and
// leaves the path `//host`, another site once resolved again
export function safeRedirectPath(value: string | null | undefined): string {
  if (!value?.startsWith('/')) return '/';
  let url: URL;
  try {
    url = new URL(value, PLACEHOLDER_ORIGIN);
  } catch {
    // `//` alone: a host left empty
    return '/';
  }
  if (url.origin !== PLACEHOLDER_ORIGIN || url.pathname.startsWith('//')) {
    return '/';
  }
  return `${url.pathname}${url.search}${url.hash}`;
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
