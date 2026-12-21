import { BrowserContext, Page } from '@playwright/test';
import { test, expect } from '@/tests/fixtures';
import { SESSION_COOKIE_NAME } from '@/tests/fixtures/utils/auth-mock';

// The API no longer accepts the session kept in the next-auth JWT (expired,
// closed by a password change…): the session ends and the user is sent to the
// login page. The browser side, through the relay, is in tests/api-relay.spec.ts.

const DAY_AND_AN_HOUR_MS = 25 * 60 * 60 * 1000;

const hasSessionCookie = async (context: BrowserContext) =>
  (await context.cookies()).some(
    (cookie) => cookie.name === SESSION_COOKIE_NAME,
  );

const expectBackOnLogin = async (page: Page, redirect: string) => {
  await expect(page).toHaveURL(
    `/connexion?redirect=${encodeURIComponent(redirect)}&session=expiree`,
  );
  await expect(page.getByText('Votre session a expiré')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Se connecter avec mon email' }),
  ).toBeVisible();
};

test.describe('Session refusée par l’API', () => {
  test.beforeEach(async ({ httpMocker }) => {
    await httpMocker.install();
  });

  test('un appel serveur en 401 renvoie vers la connexion', async ({
    auth,
    context,
    page,
  }) => {
    await auth.signIn({ sessionId: 'session_fermee' });

    await page.goto('/mon-compte/notifications');

    await expectBackOnLogin(page, '/mon-compte/notifications');
    expect(await hasSessionCookie(context)).toBe(false);
  });

  /**
   * Input: a session cookie whose session the API refuses at the daily check
   * (mock server, `session_fermee`, last checked 25 h ago), then
   * /mon-compte/cles-api as the first page visited.
   * Expected: the login page shows the expired session message and leads back
   * to /mon-compte/cles-api; the cookie is cleared.
   */
  test('une session refusée au contrôle quotidien renvoie vers la connexion avec le message', async ({
    auth,
    context,
    page,
  }) => {
    await auth.signIn({
      sessionId: 'session_fermee',
      sessionCheckedAt: Date.now() - DAY_AND_AN_HOUR_MS,
    });

    await page.goto('/mon-compte/cles-api');

    await expectBackOnLogin(page, '/mon-compte/cles-api');
    expect(await hasSessionCookie(context)).toBe(false);
  });

  /**
   * Input: the same refused session, with the edition map as the first page
   * visited (a bookmark).
   * Expected: same as the account pages, the query string kept in the return
   * path.
   */
  test('une session refusée au contrôle quotidien sur la carte d’édition renvoie vers la connexion avec le message', async ({
    auth,
    context,
    page,
  }) => {
    await auth.signIn({
      sessionId: 'session_fermee',
      sessionCheckedAt: Date.now() - DAY_AND_AN_HOUR_MS,
    });

    await page.goto('/edition?q=CDVXSAKG94Q5');

    await expectBackOnLogin(page, '/edition?q=CDVXSAKG94Q5');
    expect(await hasSessionCookie(context)).toBe(false);
  });

  for (const path of ['/mon-compte/cles-api', '/mon-compte/notifications']) {
    test(`un visiteur sans session de ${path} est renvoyé vers la connexion sans message`, async ({
      page,
    }) => {
      await page.goto(path);

      await expect(page).toHaveURL(
        `/connexion?redirect=${encodeURIComponent(path)}`,
      );
      await expect(page.getByText('Votre session a expiré')).toHaveCount(0);
    });
  }

  test('un lien depuis un autre site ne déconnecte pas', async ({
    auth,
    context,
  }) => {
    await auth.signIn();

    const response = await context.request.get(
      '/api/auth/session-expiree?redirect=/mon-compte',
      { headers: { 'Sec-Fetch-Site': 'cross-site' }, maxRedirects: 0 },
    );

    expect(response.status()).toBe(307);
    expect(response.headers()['set-cookie']).toBeUndefined();
    expect(await hasSessionCookie(context)).toBe(true);
  });

  /**
   * Input: an open session, and the expired session route requested without
   * Sec-Fetch-Site, as by a link from another site in a browser that does not
   * send it.
   * Expected: the session cookie is kept.
   */
  test('un navigateur sans Sec-Fetch-Site ne déconnecte pas une session ouverte', async ({
    auth,
    context,
  }) => {
    await auth.signIn();

    const response = await context.request.get(
      '/api/auth/session-expiree?redirect=/mon-compte',
      { maxRedirects: 0 },
    );

    expect(response.status()).toBe(307);
    expect(response.headers()['set-cookie']).toBeUndefined();
    expect(await hasSessionCookie(context)).toBe(true);
  });

  /**
   * Input: a page of the site sent to the expired session route while the
   * cookie already holds another session, open, from a login in another tab.
   * Expected: the cookie of the open session is kept.
   */
  test('une session ouverte entre-temps dans un autre onglet est conservée', async ({
    auth,
    context,
  }) => {
    await auth.signIn({ sessionId: 'session_ouverte_ailleurs' });

    const response = await context.request.get(
      '/api/auth/session-expiree?redirect=/mon-compte',
      { headers: { 'Sec-Fetch-Site': 'same-origin' }, maxRedirects: 0 },
    );

    expect(response.status()).toBe(307);
    expect(response.headers()['set-cookie']).toBeUndefined();
    expect(await hasSessionCookie(context)).toBe(true);
  });

  /**
   * Input: a page of the site sent to the expired session route, its return
   * path being the key review after a password change, while the cookie
   * already holds another session, open, from a login in another tab.
   * Expected: back on the key review, not on the edition map where the login
   * page sends an open session.
   */
  test('une session ouverte entre-temps ramène à la page demandée', async ({
    auth,
    page,
  }) => {
    await auth.signIn({ sessionId: 'session_ouverte_ailleurs' });
    const keysReview = '/mon-compte/cles-api?verification=mot-de-passe';

    await page.goto(
      `/api/auth/session-expiree?redirect=${encodeURIComponent(keysReview)}`,
    );

    await expect(page).toHaveURL(keysReview);
    await expect(
      page.getByRole('heading', { name: "Mes clés d'API" }),
    ).toBeVisible();
  });

  /**
   * Input: an open session, and a return path that the browser resolves to
   * another site: once it drops the tab (`/\t/evil.test/`), or once it resolves
   * the dot segment (`/.//evil.test/`).
   * Expected: the redirect stays on the site, at its home page.
   */
  for (const path of ['/\t/evil.test/', '/.//evil.test/']) {
    test(`une session ouverte ne permet pas de redirection hors du site par ${JSON.stringify(path)}`, async ({
      auth,
      context,
    }) => {
      await auth.signIn();

      const response = await context.request.get(
        `/api/auth/session-expiree?redirect=${encodeURIComponent(path)}`,
        { maxRedirects: 0 },
      );

      const location = new URL(response.headers().location);
      expect(location.host).toBe(new URL(response.url()).host);
      expect(location.pathname).toBe('/');
    });
  }

  /**
   * Input: a session the API has closed (GET /auth/session/ answers 401), and
   * a link from another site, such as the API key e-mail, to /mon-compte/cles-api.
   * Expected: the cookie is cleared, the login page shows the expired session
   * message and leads back to /mon-compte/cles-api.
   */
  test('un lien depuis un autre site efface une session déjà fermée', async ({
    auth,
    context,
    page,
  }) => {
    await auth.signIn({ sessionId: 'session_fermee' });

    const response = await context.request.get(
      '/api/auth/session-expiree?redirect=/mon-compte/cles-api',
      { headers: { 'Sec-Fetch-Site': 'cross-site' }, maxRedirects: 0 },
    );

    expect(response.status()).toBe(307);
    expect(await hasSessionCookie(context)).toBe(false);

    await page.goto(response.headers().location);
    await expectBackOnLogin(page, '/mon-compte/cles-api');
  });

  /**
   * Input: a link from another site, while the API answers the session check
   * after 10 s (mock server, `session_lente`).
   * Expected: the redirect comes in under 6 s and the session is kept.
   */
  test('une API lente ne retient pas un lien depuis un autre site', async ({
    auth,
    context,
  }) => {
    await auth.signIn({ sessionId: 'session_lente' });

    const startedAt = Date.now();
    const response = await context.request.get(
      '/api/auth/session-expiree?redirect=/mon-compte',
      { headers: { 'Sec-Fetch-Site': 'cross-site' }, maxRedirects: 0 },
    );

    expect(Date.now() - startedAt).toBeLessThan(6000);
    expect(response.status()).toBe(307);
    expect(await hasSessionCookie(context)).toBe(true);
  });

  test("n'accepte pas de redirection hors du site", async ({ context }) => {
    const response = await context.request.get(
      '/api/auth/session-expiree?redirect=//evil.test/',
      { maxRedirects: 0 },
    );

    expect(new URL(response.headers().location).pathname).toBe('/connexion');
    expect(response.headers().location).toContain('redirect=%2F&');
  });
});
