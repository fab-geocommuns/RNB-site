// End of a session the API no longer accepts (expired, closed by a logout,
// a password change or a 2FA activation): the `SESSION_EXPIRED_PATH` route
// clears the session cookie and sends to the login page. Shared by the browser
// (`useRnbApi`) and the server (`createSessionRnbApi`).

export const SESSION_EXPIRED_PATH = '/api/auth/session-expiree';

// Query param set on /connexion to show the session expired message
export const SESSION_EXPIRED_PARAM = 'session';
export const SESSION_EXPIRED_VALUE = 'expiree';

// A path of the site only: no absolute URL nor `//host`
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
