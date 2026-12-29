import { Page } from '@playwright/test';
import { test, expect } from '@/tests/fixtures';
import { emptyReportStats } from '@/tests/fixtures/data/reports';
import { openAccountMenu } from '@/tests/fixtures/utils/account-menu';
import { SESSION_COOKIE_NAME } from '@/tests/fixtures/utils/auth-mock';

const LOGIN_CHECK = 'verification-onglet';

// Opens the callback as if the login had been started from this tab: the
// button stores a value in sessionStorage and adds it to the callback URL.
const gotoCallbackFromThisTab = async (page: Page, query: string) => {
  await page.addInitScript((value) => {
    if (location.pathname === '/auth/proconnect/callback') {
      sessionStorage.setItem('proconnect_login_check', value);
    }
  }, LOGIN_CHECK);
  await page.goto(
    `/auth/proconnect/callback?${query}&login_check=${LOGIN_CHECK}`,
  );
};

test.describe('Retour de ProConnect avec un code à usage unique', () => {
  test.beforeEach(async ({ httpMocker }) => {
    await httpMocker.install();
  });

  test("ouvre la session avec les groupes renvoyés par l'API, sans jeton dans l'URL", async ({
    page,
  }) => {
    const visitedUrls: string[] = [];
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) visitedUrls.push(frame.url());
    });

    await gotoCallbackFromThisTab(page, 'code=code-valide&redirect=/a-propos');
    // A glob would already match the callback URL (its query ends with /a-propos)
    await page.waitForURL((url) => url.pathname === '/a-propos');

    const session = await (await page.request.get('/api/auth/session')).json();
    expect(session.username).toBe('agent-proconnect');
    expect(session.groups).toEqual(['Contributors', 'Admins']);
    expect(session.authProvider).toBe('proconnect');
    expect(visitedUrls.some((url) => url.includes('jeton-proconnect'))).toBe(
      false,
    );
  });

  /**
   * Input: a tab signed in with the account A, whose session cookie is then
   * cleared without telling the tab (as the expired session route does), and
   * a ProConnect login in a second tab.
   * Expected: the first tab reads its session again and follows the new
   * account, as after a login with the form.
   */
  test('les autres onglets suivent le compte connecté', async ({
    auth,
    context,
    page,
  }) => {
    await auth.signIn({ username: 'compte-a' });
    const otherTab = await context.newPage();
    await otherTab.goto('/a-propos');
    await otherTab.waitForLoadState('networkidle');
    await context.clearCookies({ name: SESSION_COOKIE_NAME });
    const reread = otherTab.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/auth/session',
    );

    await gotoCallbackFromThisTab(page, 'code=code-valide&redirect=/a-propos');

    expect((await (await reread).json()).username).toBe('agent-proconnect');
  });

  test("consomme le code même quand un paramètre error est ajouté à l'URL", async ({
    page,
  }) => {
    await gotoCallbackFromThisTab(
      page,
      'error=x&code=code-valide&redirect=/a-propos',
    );
    await page.waitForURL((url) => url.pathname === '/a-propos');

    const session = await (await page.request.get('/api/auth/session')).json();
    expect(session.username).toBe('agent-proconnect');
    expect(session.groups).toEqual(['Contributors', 'Admins']);
    expect(session.authProvider).toBe('proconnect');
  });

  test('consomme le code même quand le visiteur est déjà connecté', async ({
    page,
    auth,
  }) => {
    await auth.signIn();

    await gotoCallbackFromThisTab(page, 'code=code-valide&redirect=/a-propos');
    await page.waitForURL((url) => url.pathname === '/a-propos');

    const session = await (await page.request.get('/api/auth/session')).json();
    expect(session.username).toBe('agent-proconnect');
    expect(session.groups).toEqual(['Contributors', 'Admins']);
  });

  test('affiche une erreur quand le code est expiré ou déjà utilisé', async ({
    page,
  }) => {
    await gotoCallbackFromThisTab(page, 'code=code-expire');

    await expect(
      page.getByText(
        'Votre lien de connexion ProConnect est invalide ou a expiré. Veuillez vous reconnecter.',
      ),
    ).toBeVisible();
    const session = await (await page.request.get('/api/auth/session')).json();
    expect(session).toEqual({});
  });

  test('ouvre la session quand la connexion part du bouton ProConnect de cet onglet', async ({
    page,
  }) => {
    // Stands in for ProConnect and the API: sends the browser straight back to
    // the callback URL the site asked for, with a code.
    await page.route(
      (url) => url.pathname.endsWith('/auth/pro_connect/authorize/'),
      (route) => {
        const callbackUrl = new URL(
          new URL(route.request().url()).searchParams.get('redirect_uri')!,
        );
        callbackUrl.searchParams.set('code', 'code-valide');
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({ authorization_url: callbackUrl.toString() }),
        });
      },
    );

    await page.goto('/connexion?redirect=/a-propos');
    await page.getByRole('button', { name: /ProConnect/ }).click();
    await page.waitForURL((url) => url.pathname === '/a-propos');

    const session = await (await page.request.get('/api/auth/session')).json();
    expect(session.username).toBe('agent-proconnect');
  });

  test("refuse un code dont la connexion n'a pas été lancée depuis ce navigateur", async ({
    page,
  }) => {
    await page.goto(
      `/auth/proconnect/callback?code=code-valide&login_check=${LOGIN_CHECK}`,
    );

    await expect(
      page.getByText(
        'Votre lien de connexion ProConnect est invalide ou a expiré. Veuillez vous reconnecter.',
      ),
    ).toBeVisible();
    const session = await (await page.request.get('/api/auth/session')).json();
    expect(session).toEqual({});
  });

  test("refuse un code dont la valeur de vérification ne correspond pas à l'onglet", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('proconnect_login_check', 'autre-valeur');
    });
    await page.goto(
      `/auth/proconnect/callback?code=code-valide&login_check=${LOGIN_CHECK}`,
    );

    await expect(
      page.getByText(
        'Votre lien de connexion ProConnect est invalide ou a expiré. Veuillez vous reconnecter.',
      ),
    ).toBeVisible();
    const session = await (await page.request.get('/api/auth/session')).json();
    expect(session).toEqual({});
  });

  test('affiche une erreur quand le code est absent', async ({ page }) => {
    await page.goto('/auth/proconnect/callback');

    await expect(
      page.getByText('Paramètres de connexion manquants.'),
    ).toBeVisible();
  });

  test('affiche un message dédié quand la double authentification manque', async ({
    page,
  }) => {
    await page.goto('/auth/proconnect/callback?error=mfa_required');

    await expect(
      page.getByText(
        "Votre compte ProConnect doit utiliser une double authentification. Activez-la auprès de votre fournisseur d'identité, puis reconnectez-vous.",
      ),
    ).toBeVisible();
  });

  test('affiche un message dédié quand ProConnect refuse la connexion', async ({
    page,
  }) => {
    await page.goto('/auth/proconnect/callback?error=access_denied');

    await expect(
      page.getByText(
        "ProConnect n'a pas autorisé la connexion de votre compte à ce service.",
      ),
    ).toBeVisible();
  });
});

test.describe('Déconnexion depuis le menu du compte', () => {
  test.setTimeout(60000);

  test.beforeEach(async ({ httpMocker }) => {
    await httpMocker.install();
  });

  const getSession = async (page: Page) =>
    (await page.request.get('/api/auth/session')).json();

  const openAccountPage = async (page: Page) => {
    await page.goto('/mon-compte/notifications');
    await openAccountMenu(page);
  };

  const waitForProConnectLogout = (page: Page) =>
    page.waitForURL(
      (url) =>
        url.host === 'proconnect.example' &&
        url.pathname === '/logout' &&
        url.searchParams.get('id_token_hint') === 'jeton-id',
    );

  test('passe par ProConnect pour une session ProConnect', async ({
    page,
    auth,
  }) => {
    await page.route('https://proconnect.example/**', (route) =>
      route.fulfill({ status: 200, body: 'ProConnect' }),
    );
    await auth.signIn({ authProvider: 'proconnect' });

    await openAccountPage(page);
    await page.getByRole('button', { name: 'Se déconnecter' }).click();

    await waitForProConnectLogout(page);
    expect(await getSession(page)).toEqual({});
  });

  /**
   * Input: a ProConnect session whose reads fail once the menu is open.
   * Expected: the browser still goes to ProConnect. A local sign-out would
   * leave the ProConnect session open for the next person on the computer.
   */
  test('passe par ProConnect même quand la lecture de session échoue', async ({
    page,
    auth,
  }) => {
    await page.route('https://proconnect.example/**', (route) =>
      route.fulfill({ status: 200, body: 'ProConnect' }),
    );
    await auth.signIn({ authProvider: 'proconnect' });

    await openAccountPage(page);
    await page.route('**/api/auth/session', (route) =>
      route.fulfill({ status: 500, body: '{}' }),
    );
    await page.getByRole('button', { name: 'Se déconnecter' }).click();

    await waitForProConnectLogout(page);
    expect(await getSession(page)).toEqual({});
  });

  /**
   * Input: a ProConnect session on /edition, a page that sends the user to the
   * login as soon as the session ends, and ProConnect answering after 1 s.
   * Expected: the browser still goes to ProConnect, not to the login.
   */
  test("passe par ProConnect depuis la carte d'édition", async ({
    page,
    auth,
    httpMocker,
    browserName,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Pas de support de WebGL2 sur Firefox headless',
    );
    httpMocker.get('/reports/stats/?from=site', emptyReportStats);
    await page.route('https://proconnect.example/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.fulfill({ status: 200, body: 'ProConnect' });
    });
    await auth.signIn({ authProvider: 'proconnect' });

    await page.goto('/edition');
    await openAccountMenu(page);
    await page.getByRole('button', { name: 'Se déconnecter' }).click();

    await waitForProConnectLogout(page);
    expect(await getSession(page)).toEqual({});
  });

  /**
   * Input: a save still running at the sign-out of a ProConnect session, refused
   * with a 401 while the browser waits for `slowUrl`.
   * Expected: the browser still goes to ProConnect, not to the login with the
   * expired session message.
   */
  for (const { moment, slowUrl } of [
    {
      moment: "avant de connaître l'adresse de ProConnect",
      slowUrl: '**/api/auth/proconnect-logout',
    },
    {
      moment: 'avant la réponse de ProConnect',
      slowUrl: 'https://proconnect.example/**',
    },
  ]) {
    test(`passe par ProConnect quand un enregistrement est refusé ${moment}`, async ({
      page,
      auth,
      browserName,
    }) => {
      test.skip(
        browserName === 'firefox' && slowUrl.startsWith('https://proconnect'),
        'Firefox annule les appels en cours au départ vers ProConnect',
      );
      const saveUrl = '**/api/rnb/notifications/preferences**';
      await page.route('https://proconnect.example/**', (route) =>
        route.fulfill({ status: 200, body: 'ProConnect' }),
      );
      await page.route(slowUrl, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await route.fallback();
      });
      await page.route(saveUrl, async (route) => {
        await page.waitForRequest(slowUrl);
        await route.fulfill({
          status: 401,
          json: { detail: 'Session refusée' },
        });
      });
      await auth.signIn({ authProvider: 'proconnect' });

      await page.goto('/mon-compte/notifications');
      await page.waitForLoadState('networkidle');
      const saveStarted = page.waitForRequest(saveUrl);
      await page.getByText(/^Recevoir un email quand un de mes/).click();
      await saveStarted;
      const saveRefused = page.waitForResponse(saveUrl);
      await openAccountMenu(page);
      await page.getByRole('button', { name: 'Se déconnecter' }).click();

      expect((await saveRefused).status()).toBe(401);
      await waitForProConnectLogout(page);
      expect(await getSession(page)).toEqual({});
    });
  }

  /**
   * Input: a tab signed in with a password, a ProConnect login in a second tab,
   * then a sign-out from the first one before it has read the new session.
   * Expected: the browser goes to ProConnect. The menu still holds the password
   * session: relying on it would leave the ProConnect session open.
   */
  test('passe par ProConnect quand un autre onglet vient de se connecter avec', async ({
    page,
    auth,
    context,
  }) => {
    const sessionUrl = '**/api/auth/session';
    await page.route('https://proconnect.example/**', (route) =>
      route.fulfill({ status: 200, body: 'ProConnect' }),
    );
    await auth.signIn();
    await page.goto('/mon-compte/notifications');
    await page.waitForLoadState('networkidle');
    // The read triggered by the login of the other tab, never answered
    await page.route(sessionUrl, () => {}, { times: 1 });
    const reread = page.waitForRequest(sessionUrl);

    const otherTab = await context.newPage();
    await gotoCallbackFromThisTab(
      otherTab,
      'code=code-valide&redirect=/a-propos',
    );
    await reread;
    await openAccountMenu(page);
    await page.getByRole('button', { name: 'Se déconnecter' }).click();

    await waitForProConnectLogout(page);
    expect(await getSession(page)).toEqual({});
  });

  /**
   * Input: a ProConnect session whose sign-out address the API gives after 10 s
   * (mock server, `session_lente`).
   * Expected: the site stops waiting and signs out locally. Without a time
   * limit, the user stays signed in until the answer, then goes to ProConnect.
   */
  test("déconnecte localement quand l'API tarde à répondre", async ({
    page,
    auth,
  }) => {
    await auth.signIn({
      authProvider: 'proconnect',
      sessionId: 'session_lente',
    });

    await openAccountPage(page);
    const logoutAnswer = page.waitForResponse('**/api/auth/proconnect-logout');
    await page.getByRole('button', { name: 'Se déconnecter' }).click();

    expect((await logoutAnswer).status()).toBe(500);
    await page.waitForURL((url) => url.pathname === '/connexion');
    expect(await getSession(page)).toEqual({});
  });

  test('déconnecte localement une session identifiant / mot de passe', async ({
    page,
    auth,
    baseURL,
  }) => {
    const proconnectLogoutCalls: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/auth/proconnect-logout')) {
        proconnectLogoutCalls.push(request.url());
      }
    });
    await auth.signIn();

    await openAccountPage(page);
    // Checking the session before sign-out completes would race with it: the
    // session endpoint renews the cookie that sign-out clears.
    const signedOut = page.waitForResponse('**/api/auth/signout');
    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await signedOut;

    expect(await getSession(page)).toEqual({});
    expect(new URL(page.url()).host).toBe(new URL(baseURL!).host);
    expect(proconnectLogoutCalls).toEqual([]);
  });
});
