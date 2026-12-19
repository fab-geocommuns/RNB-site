import { APIRequestContext, BrowserContext } from '@playwright/test';
import { encode } from 'next-auth/jwt';
import { test, expect } from '@/tests/fixtures';
import {
  APP_URL,
  MOCK_HOST,
  MOCK_PORT,
  SITE_PROXY_SECRET,
} from '@/tests/config';
import {
  readSessionJwt,
  SESSION_COOKIE_NAME,
} from '@/tests/fixtures/utils/auth-mock';

// The relay /api/rnb and the session of the site, against the mock server
// (tests/mock-server): no browser stub, the calls really reach it.

const MOCK_URL = `http://${MOCK_HOST}:${MOCK_PORT}`;
// Sent by a browser of the site that does not send Sec-Fetch-Site
const SITE_ORIGIN = { origin: APP_URL };
const DAY_AND_AN_HOUR_MS = 25 * 60 * 60 * 1000;

type ReceivedRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
};

const clearReceivedRequests = (request: APIRequestContext) =>
  request.delete(`${MOCK_URL}/__requests`);

const receivedRequests = async (
  request: APIRequestContext,
): Promise<ReceivedRequest[]> =>
  (await request.get(`${MOCK_URL}/__requests`)).json();

const hasCookie = async ({
  context,
  name,
}: {
  context: BrowserContext;
  name: string;
}) => (await context.cookies()).some((cookie) => cookie.name === name);

test.describe('Relais du site vers l’API', () => {
  test('ajoute la session, l’IP du contributeur et le secret du site', async ({
    auth,
    context,
  }) => {
    await auth.signIn({ sessionId: 'session_relais' });
    await clearReceivedRequests(context.request);

    const response = await context.request.put(
      '/api/rnb/notifications/preferences/?from=site',
      {
        data: { subscribed: false },
        headers: { ...SITE_ORIGIN, 'x-real-ip': '203.0.113.7' },
      },
    );

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ subscribed: false });
    const [received] = (await receivedRequests(context.request)).filter(
      ({ path }) => path === '/api/alpha/notifications/preferences/',
    );
    expect(received.method).toBe('PUT');
    expect(received.query).toEqual({ from: 'site' });
    expect(received.headers.authorization).toBe('Token session_relais');
    expect(received.headers['x-site-client-ip']).toBe('203.0.113.7');
    expect(received.headers['x-site-proxy-secret']).toBe(SITE_PROXY_SECRET);
  });

  test('refuse un chemin ou une méthode hors de la liste', async ({
    auth,
    context,
  }) => {
    await auth.signIn();

    for (const [method, path] of [
      ['GET', '/api/rnb/auth/users/me/tokens/'],
      ['POST', '/api/rnb/auth/logout/'],
      ['GET', '/api/rnb/notifications/preferences/'],
    ]) {
      const response = await context.request.fetch(path, {
        method,
        headers: SITE_ORIGIN,
      });
      expect(response.status(), `${method} ${path}`).toBe(404);
    }
  });

  test('refuse un appel venu d’un autre site', async ({ auth, context }) => {
    await auth.signIn();

    const crossSite = await context.request.put(
      '/api/rnb/notifications/preferences/',
      { data: {}, headers: { 'Sec-Fetch-Site': 'cross-site' } },
    );
    const foreignOrigin = await context.request.put(
      '/api/rnb/notifications/preferences/',
      { data: {}, headers: { origin: 'https://evil.test' } },
    );

    expect(crossSite.status()).toBe(403);
    expect(foreignOrigin.status()).toBe(403);
  });

  test('refuse un appel sans session', async ({ context }) => {
    const response = await context.request.put(
      '/api/rnb/notifications/preferences/',
      { data: {}, headers: SITE_ORIGIN },
    );

    expect(response.status()).toBe(401);
  });

  test('une session refusée par l’API pendant la visite renvoie vers la connexion', async ({
    auth,
    context,
    httpMocker,
    page,
  }) => {
    // No stub for the relay: the call goes through it to the mock server
    await httpMocker.install();
    await auth.signIn();
    await page.goto('/mon-compte/notifications');
    await page.waitForLoadState('networkidle');
    const label =
      'Recevoir un email quand un de mes signalements est traité, refusé ou commenté';
    await expect(page.getByRole('checkbox', { name: label })).toBeEnabled();

    // Closed meanwhile, as by a password change in another browser
    await auth.signIn({ sessionId: 'session_fermee' });
    await page.getByText(label).click();

    await expect(page).toHaveURL(
      `/connexion?redirect=${encodeURIComponent('/mon-compte/notifications')}&session=expiree`,
    );
    await expect(page.getByText('Votre session a expiré')).toBeVisible();
    expect(await hasCookie({ context, name: SESSION_COOKIE_NAME })).toBe(false);
  });
});

test.describe('Session du site', () => {
  test('/api/auth/session ne contient pas l’identifiant de session', async ({
    auth,
    context,
  }) => {
    await auth.signIn({ sessionId: 'session_secrete' });

    const response = await context.request.get('/api/auth/session');
    const body = await response.text();

    expect(JSON.parse(body).username).toBe('e2e-tester');
    expect(body).not.toContain('session_secrete');
  });

  test('un ancien cookie next-auth est ignoré et effacé', async ({
    context,
    httpMocker,
    page,
  }) => {
    await httpMocker.install();
    const legacyJwt = await encode({
      token: { username: 'ancien', accessToken: 'cle-historique' },
      secret: 'test-secret-do-not-use-in-prod',
      maxAge: 60 * 60,
    });
    await context.addCookies([
      {
        name: 'next-auth.session-token',
        value: legacyJwt,
        domain: 'localhost',
        path: '/',
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);

    await page.goto('/');

    await expect(
      page.getByRole('link', { name: 'Se connecter' }).first(),
    ).toBeVisible();
    expect(await hasCookie({ context, name: 'next-auth.session-token' })).toBe(
      false,
    );
  });

  test('la déconnexion ferme la session de l’API', async ({
    auth,
    context,
  }) => {
    await auth.signIn({ sessionId: 'session_a_fermer' });
    await clearReceivedRequests(context.request);

    const { csrfToken } = await (
      await context.request.get('/api/auth/csrf')
    ).json();
    await context.request.post('/api/auth/signout', {
      form: { csrfToken, json: 'true' },
    });

    const logouts = (await receivedRequests(context.request)).filter(
      ({ method, path }) =>
        method === 'POST' && path === '/api/alpha/auth/logout/',
    );
    expect(logouts).toHaveLength(1);
    expect(logouts[0].headers.authorization).toBe('Token session_a_fermer');
    expect(await hasCookie({ context, name: SESSION_COOKIE_NAME })).toBe(false);
  });

  /**
   * Input: a session whose sign-out the API answers after 10 s (mock server,
   * `session_lente`).
   * Expected: the sign-out of the site ends in under 6 s and clears the
   * session cookie.
   */
  test('une API lente ne retient pas la déconnexion', async ({
    auth,
    context,
  }) => {
    await auth.signIn({ sessionId: 'session_lente' });

    const { csrfToken } = await (
      await context.request.get('/api/auth/csrf')
    ).json();
    const startedAt = Date.now();
    await context.request.post('/api/auth/signout', {
      form: { csrfToken, json: 'true' },
    });

    expect(Date.now() - startedAt).toBeLessThan(6000);
    expect(await hasCookie({ context, name: SESSION_COOKIE_NAME })).toBe(false);
  });

  test('la session de l’API est vérifiée après 24 h', async ({
    auth,
    context,
  }) => {
    const checkedAt = Date.now() - DAY_AND_AN_HOUR_MS;
    await auth.signIn({
      sessionId: 'session_active',
      sessionCheckedAt: checkedAt,
    });
    await clearReceivedRequests(context.request);

    const session = await (
      await context.request.get('/api/auth/session')
    ).json();

    expect(session.username).toBe('e2e-tester');
    const checks = (await receivedRequests(context.request)).filter(
      ({ method, path }) =>
        method === 'GET' && path === '/api/alpha/auth/session/',
    );
    expect(checks).toHaveLength(1);
    expect(checks[0].headers.authorization).toBe('Token session_active');
    const jwt = await readSessionJwt(context);
    expect(jwt?.sessionCheckedAt).toBeGreaterThan(checkedAt);
  });

  /**
   * Input: a session last checked 25 h ago, then the HTML of
   * /mon-compte/cles-api fetched without running its scripts (the root layout
   * and the page each read the session during the server render).
   * Expected: the page is served and the API receives a single session check.
   */
  test('une page réservée aux connectés vérifie la session une seule fois', async ({
    auth,
    context,
  }) => {
    await auth.signIn({
      sessionId: 'session_active',
      sessionCheckedAt: Date.now() - DAY_AND_AN_HOUR_MS,
    });
    await clearReceivedRequests(context.request);

    const response = await context.request.get('/mon-compte/cles-api', {
      maxRedirects: 0,
    });

    expect(response.status()).toBe(200);
    const checks = (await receivedRequests(context.request)).filter(
      ({ method, path }) =>
        method === 'GET' && path === '/api/alpha/auth/session/',
    );
    expect(checks).toHaveLength(1);
  });

  /**
   * Input: a session last checked 25 h ago, whose check the API answers after
   * 10 s (mock server, `session_lente`).
   * Expected: the session is served in under 6 s, kept, and its check time is
   * left unchanged so that the next visit checks again.
   */
  test('une API lente ne retient pas la vérification de session', async ({
    auth,
    context,
  }) => {
    const checkedAt = Date.now() - DAY_AND_AN_HOUR_MS;
    await auth.signIn({
      sessionId: 'session_lente',
      sessionCheckedAt: checkedAt,
    });

    const startedAt = Date.now();
    const session = await (
      await context.request.get('/api/auth/session')
    ).json();

    expect(Date.now() - startedAt).toBeLessThan(6000);
    expect(session.username).toBe('e2e-tester');
    const jwt = await readSessionJwt(context);
    expect(jwt?.sessionCheckedAt).toBe(checkedAt);
  });

  test('une session refusée lors de la vérification déconnecte', async ({
    auth,
    context,
  }) => {
    await auth.signIn({
      sessionId: 'session_fermee',
      sessionCheckedAt: Date.now() - DAY_AND_AN_HOUR_MS,
    });

    const session = await (
      await context.request.get('/api/auth/session')
    ).json();

    expect(session).toEqual({});
    expect(await hasCookie({ context, name: SESSION_COOKIE_NAME })).toBe(false);
  });

  /**
   * Input: a session the API refuses (mock server, `session_fermee`), last
   * checked 25 h ago, then two pages visited in the browser.
   * Expected: the first page clears the session cookie, which the server
   * render cannot do; the second page no longer asks the API to check it.
   */
  test('une session refusée pendant l’affichage d’une page efface le cookie', async ({
    auth,
    context,
    httpMocker,
    page,
  }) => {
    await httpMocker.install();
    await auth.signIn({
      sessionId: 'session_fermee',
      sessionCheckedAt: Date.now() - DAY_AND_AN_HOUR_MS,
    });

    await page.goto('/');

    await expect
      .poll(() => hasCookie({ context, name: SESSION_COOKIE_NAME }))
      .toBe(false);

    await clearReceivedRequests(context.request);
    await page.goto('/');
    await expect(
      page.getByRole('link', { name: 'Se connecter' }).first(),
    ).toBeVisible();
    const checks = (await receivedRequests(context.request)).filter(
      ({ method, path }) =>
        method === 'GET' && path === '/api/alpha/auth/session/',
    );
    expect(checks).toHaveLength(0);
  });
});
