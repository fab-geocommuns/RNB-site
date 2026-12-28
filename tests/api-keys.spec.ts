import { Page } from '@playwright/test';
import { test, expect } from '@/tests/fixtures';
import { MOCK_HOST, MOCK_PORT } from '@/tests/config';
import {
  returnToTab,
  switchAccountInAnotherTab,
} from '@/tests/fixtures/utils/auth-mock';
import { UNEXPECTED_ERROR_MESSAGE } from '@/utils/actionResult';

// "Mes clés d'API": the lists are read server-side from tests/mock-server, the
// creations and deletions go through the site relay, stubbed by `httpMocker`.

const PAGE_PATH = '/mon-compte/cles-api';
const KEYS_PATH = '/auth/users/me/api_keys/?from=site';
const SANDBOX_KEYS_PATH = '/auth/users/me/sandbox_api_keys/?from=site';
const SESSION_LOST_MESSAGE =
  /Vous n'êtes plus connecté, ou la connexion au site est coupée/;
const NEW_KEY = {
  id: 3,
  name: 'Script Python',
  created_at: '2026-12-18T10:00:00Z',
  last_used_at: null,
  key: '0123456789abcdef0123456789abcdef01234567',
};

const productionSection = (page: Page) =>
  page.getByRole('region', { name: 'Environnement de production' });
const sandboxSection = (page: Page) =>
  page.getByRole('region', { name: 'Environnement bac à sable' });

// The buttons wait for the browser session: until then a click does nothing
const openPage = async (page: Page, path = PAGE_PATH) => {
  await page.goto(path);
  await expect(
    productionSection(page).getByRole('button', { name: 'Créer une clé' }),
  ).toBeEnabled();
};

const createKey = async ({ page, name }: { page: Page; name: string }) => {
  const section = productionSection(page);
  await section.getByLabel('Nom de la nouvelle clé de production').fill(name);
  await section.getByRole('button', { name: 'Créer une clé' }).click();
};

// Whether the server-side read of the sandbox keys answers 502 for this session
const setSandboxKeysFailure = async ({
  page,
  sessionId,
  fail,
}: {
  page: Page;
  sessionId: string;
  fail: boolean;
}) => {
  const response = await page.request.post(
    `http://${MOCK_HOST}:${MOCK_PORT}/__sandbox-api-keys`,
    { data: { sessionId, fail } },
  );
  expect(response.ok()).toBe(true);
};

test.describe("Mes clés d'API", () => {
  test.beforeEach(async ({ httpMocker }) => {
    await httpMocker.install();
  });

  test('liste les clés de production et du bac à sable, sans leur valeur', async ({
    auth,
    page,
  }) => {
    await auth.signIn();

    await openPage(page);

    const production = productionSection(page);
    await expect(
      production.getByRole('row', { name: /Clé historique/ }),
    ).toContainText('Aucune utilisation enregistrée');
    await expect(
      production.getByRole('row', { name: /Script FME/ }),
    ).toContainText('10/12/2026');
    await expect(
      sandboxSection(page).getByRole('cell', { name: 'Essais QGIS' }),
    ).toBeVisible();
  });

  test('une clé créée est affichée une seule fois', async ({
    auth,
    httpMocker,
    page,
  }) => {
    httpMocker.post(
      KEYS_PATH,
      { status: 201, body: NEW_KEY },
      { name: NEW_KEY.name },
    );
    await auth.signIn();
    await openPage(page);
    // A reload cutting the page's own refresh short makes Next fall back to a
    // browser navigation, which aborts the reload in Firefox
    const refreshed = page.waitForResponse((response) =>
      response.url().includes(`${PAGE_PATH}?_rsc=`),
    );

    await createKey({ page, name: NEW_KEY.name });

    const production = productionSection(page);
    await expect(
      production.getByText(`Clé créée : ${NEW_KEY.name}`),
    ).toBeVisible();
    await expect(
      production.getByText(
        'Copiez-la maintenant : elle ne sera plus affichée.',
      ),
    ).toBeVisible();
    await expect(page.getByTestId('created-api-key')).toHaveText(NEW_KEY.key);

    await (await refreshed).finished();
    await openPage(page);
    await expect(page.getByText(NEW_KEY.key)).toHaveCount(0);
  });

  /**
   * Input: a creation sent for the account of the page; another account signs in
   * from another tab before its answer, so the refresh that follows lists the
   * keys of that account.
   * Expected: the key of the first account is no longer shown.
   */
  test('une clé créée disparaît quand la page passe à un autre compte', async ({
    auth,
    page,
  }) => {
    await auth.signIn();
    await openPage(page);
    await page.route('**/api/rnb/auth/users/me/api_keys?*', async (route) => {
      await auth.signIn({
        username: 'autre-compte',
        userId: '13',
        sessionId: 'session_autre_compte',
      });
      await route.fulfill({ status: 201, json: NEW_KEY });
    });
    const refreshed = page.waitForResponse((response) =>
      response.url().includes(`${PAGE_PATH}?_rsc=`),
    );

    await createKey({ page, name: NEW_KEY.name });

    await refreshed;
    await expect(page.getByText(NEW_KEY.key)).toHaveCount(0);
  });

  /**
   * Input: a key just created and shown, the refresh of the page over; the tab
   * then reads the session of another account signed in elsewhere.
   * Expected: the key is hidden at once, without any refresh.
   */
  test('une clé affichée est masquée dès que l’onglet passe à un autre compte', async ({
    auth,
    httpMocker,
    page,
  }) => {
    httpMocker.post(
      KEYS_PATH,
      { status: 201, body: NEW_KEY },
      { name: NEW_KEY.name },
    );
    await auth.signIn();
    const loadRead = page.waitForResponse('**/api/auth/session');
    await openPage(page);
    await (await loadRead).finished();
    const refreshed = page.waitForResponse((response) =>
      response.url().includes(`${PAGE_PATH}?_rsc=`),
    );
    await createKey({ page, name: NEW_KEY.name });
    await refreshed;
    await expect(page.getByTestId('created-api-key')).toHaveText(NEW_KEY.key);

    await switchAccountInAnotherTab(page);

    await expect(page.getByText(NEW_KEY.key)).toHaveCount(0);
  });

  /**
   * Input: a creation whose answer arrives once the tab has read the session of
   * another account, the refresh that follows being still pending.
   * Expected: the key is not shown while the refresh is awaited.
   */
  test('une clé reçue après un changement de compte n’est pas affichée avant le rafraîchissement', async ({
    auth,
    page,
  }) => {
    await auth.signIn();
    const loadRead = page.waitForResponse('**/api/auth/session');
    await openPage(page);
    await (await loadRead).finished();
    await page.route('**/api/rnb/auth/users/me/api_keys?*', async (route) => {
      await switchAccountInAnotherTab(page);
      await route.fulfill({ status: 201, json: NEW_KEY });
    });
    // Never answered: the page stays on the account it was rendered for
    await page.route(`**${PAGE_PATH}?_rsc=*`, () => {});
    const refreshAsked = page.waitForRequest(`**${PAGE_PATH}?_rsc=*`);

    await createKey({ page, name: NEW_KEY.name });
    await refreshAsked;

    // Emptied together with the display of the key
    await expect(
      productionSection(page).getByLabel(
        'Nom de la nouvelle clé de production',
      ),
    ).toHaveValue('');
    await expect(page.getByText(NEW_KEY.key)).toHaveCount(0);
  });

  /**
   * Input: a page showing the keys of an account, in a tab that has just read
   * the session of another account signed in elsewhere; a key is created.
   * Expected: the site relay refuses it, no key is created for the other account.
   */
  test('une clé demandée sur la page d’un compte n’est pas créée pour un autre', async ({
    auth,
    page,
  }) => {
    await auth.signIn();
    const loadRead = page.waitForResponse('**/api/auth/session');
    await openPage(page);
    await (await loadRead).finished();
    // The real relay, past the stub
    await page.route('**/api/rnb/auth/users/me/api_keys?*', (route) =>
      route.continue(),
    );
    await switchAccountInAnotherTab(page);
    const creation = page.waitForResponse((response) =>
      response.url().includes('/api/rnb/auth/users/me/api_keys?'),
    );

    await createKey({ page, name: NEW_KEY.name });

    expect((await creation).status()).toBe(401);
  });

  /**
   * Input: the keys page of an account signed out from another tab; the user
   * returns to the page, then clicks the reload button.
   * Expected: a message explains the disabled buttons, then the reload leads to
   * the login page.
   */
  test('après une déconnexion dans un autre onglet, recharger mène à la connexion', async ({
    auth,
    context,
    page,
  }) => {
    await auth.signIn();
    const loadRead = page.waitForResponse('**/api/auth/session');
    await openPage(page);
    await (await loadRead).finished();
    await context.clearCookies();

    await returnToTab(page);

    await expect(page.getByText(SESSION_LOST_MESSAGE)).toBeVisible();
    await page.getByRole('button', { name: 'Recharger la page' }).click();
    await page.waitForURL((url) => url.pathname === '/connexion');
  });

  /**
   * Input: a session still open whose read fails when the user returns to the
   * page (network cut); the network comes back, then the reload button is clicked.
   * Expected: the same message, then the keys page with its buttons enabled.
   */
  test('après une coupure réseau, recharger réactive les boutons', async ({
    auth,
    page,
  }) => {
    await auth.signIn();
    const loadRead = page.waitForResponse('**/api/auth/session');
    await openPage(page);
    await (await loadRead).finished();
    await page.route('**/api/auth/session', (route) => route.abort());

    await returnToTab(page);

    await expect(page.getByText(SESSION_LOST_MESSAGE)).toBeVisible();
    await page.unroute('**/api/auth/session');
    await page.getByRole('button', { name: 'Recharger la page' }).click();
    await expect(page.getByText(SESSION_LOST_MESSAGE)).toHaveCount(0);
    await expect(
      productionSection(page).getByRole('button', { name: 'Créer une clé' }),
    ).toBeEnabled();
  });

  test('sur un écran étroit, la clé créée passe à la ligne sans élargir la page', async ({
    auth,
    httpMocker,
    page,
  }) => {
    httpMocker.post(
      KEYS_PATH,
      { status: 201, body: NEW_KEY },
      { name: NEW_KEY.name },
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await auth.signIn();
    await openPage(page);

    await createKey({ page, name: NEW_KEY.name });

    const createdKey = page.getByTestId('created-api-key');
    await expect(createdKey).toHaveText(NEW_KEY.key);
    await expect(createdKey).toBeVisible();
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });

  test('une clé du bac à sable reste affichée si la liste ne répond plus', async ({
    auth,
    httpMocker,
    page,
  }, testInfo) => {
    // One session per browser: the mock server is shared by the projects
    const sessionId = `session_bac_a_sable_coupe_${testInfo.project.name}`;
    httpMocker.post(
      SANDBOX_KEYS_PATH,
      { status: 201, body: NEW_KEY },
      { name: NEW_KEY.name },
    );
    await setSandboxKeysFailure({ page, sessionId, fail: false });
    await auth.signIn({ sessionId });
    await openPage(page);
    await setSandboxKeysFailure({ page, sessionId, fail: true });

    const sandbox = sandboxSection(page);
    await sandbox
      .getByLabel('Nom de la nouvelle clé du bac à sable')
      .fill(NEW_KEY.name);
    await sandbox.getByRole('button', { name: 'Créer une clé' }).click();

    // The notice comes with the page's own refresh, after the creation
    await expect(
      sandbox.getByText('Le bac à sable ne répond pas.'),
    ).toBeVisible();
    await expect(sandbox.getByTestId('created-api-key')).toHaveText(
      NEW_KEY.key,
    );
  });

  test('un nom refusé par l’API est signalé sur le champ', async ({
    auth,
    httpMocker,
    page,
  }) => {
    httpMocker.post(KEYS_PATH, {
      status: 400,
      body: { name: ['Ce champ ne peut être vide.'] },
    });
    await auth.signIn();
    await openPage(page);

    await createKey({ page, name: '   ' });

    await expect(
      productionSection(page).getByText('Ce champ ne peut être vide.'),
    ).toBeVisible();
    await expect(page.getByTestId('created-api-key')).toHaveCount(0);
  });

  /**
   * Input: a key created, then a second creation with a name the API refuses
   * (400 on the field).
   * Expected: the field shows the refusal and the first key stays on screen,
   * its only display.
   */
  test('une clé créée reste affichée quand la création suivante est refusée', async ({
    auth,
    httpMocker,
    page,
  }) => {
    httpMocker.post(KEYS_PATH, { status: 201, body: NEW_KEY });
    // Registered after the mocker, so it runs first: the second creation fails
    let creations = 0;
    await page.route(
      (url) => url.pathname === '/api/rnb/auth/users/me/api_keys',
      (route) =>
        creations++ === 0
          ? route.fallback()
          : route.fulfill({
              status: 400,
              json: { name: ['Ce champ ne peut être vide.'] },
            }),
    );
    await auth.signIn();
    await openPage(page);
    await createKey({ page, name: NEW_KEY.name });
    await expect(page.getByTestId('created-api-key')).toHaveText(NEW_KEY.key);

    await createKey({ page, name: '   ' });

    await expect(
      productionSection(page).getByText('Ce champ ne peut être vide.'),
    ).toBeVisible();
    await expect(page.getByTestId('created-api-key')).toHaveText(NEW_KEY.key);
  });

  test('une panne à la création affiche un message générique', async ({
    auth,
    httpMocker,
    page,
  }) => {
    httpMocker.post(KEYS_PATH, { status: 500, body: {} });
    await auth.signIn();
    await openPage(page);

    await createKey({ page, name: NEW_KEY.name });

    await expect(
      productionSection(page).getByText(UNEXPECTED_ERROR_MESSAGE),
    ).toBeVisible();
  });

  test('une clé se supprime après confirmation', async ({
    auth,
    httpMocker,
    page,
  }) => {
    httpMocker.on('DELETE', '/auth/users/me/api_keys/2/?from=site', {
      status: 204,
    });
    await auth.signIn();
    await openPage(page);
    const deleted = page.waitForRequest(
      (request) =>
        request.method() === 'DELETE' &&
        request.url().includes('/api/rnb/auth/users/me/api_keys/2?'),
    );

    await productionSection(page)
      .getByRole('row', { name: /Script FME/ })
      .getByRole('button', { name: 'Supprimer' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Supprimer cette clé ?' });
    await expect(dialog).toContainText('La clé Script FME cessera');
    await dialog.getByRole('button', { name: 'Supprimer la clé' }).click();

    await deleted;
    await expect(dialog).toBeHidden();
  });

  for (const { sessionId, notice } of [
    {
      sessionId: 'session_bac_a_sable_en_panne',
      notice: 'Le bac à sable ne répond pas.',
    },
    {
      sessionId: 'session_sans_compte_bac_a_sable',
      notice: "Votre compte n'existe pas encore dans le bac à sable.",
    },
  ]) {
    test(`bac à sable indisponible : ${notice}`, async ({ auth, page }) => {
      await auth.signIn({ sessionId });

      await openPage(page);

      const sandbox = sandboxSection(page);
      await expect(sandbox.getByText(notice)).toBeVisible();
      await expect(
        sandbox.getByRole('button', { name: 'Créer une clé' }),
      ).toHaveCount(0);
      await expect(
        productionSection(page).getByRole('cell', { name: 'Script FME' }),
      ).toBeVisible();
    });
  }
});

test.describe('Vérification des clés après un changement de sécurité', () => {
  test.beforeEach(async ({ httpMocker }) => {
    await httpMocker.install();
  });

  test('après la double authentification, « Continuer » mène à la page demandée', async ({
    auth,
    page,
  }) => {
    await auth.signIn();

    await openPage(
      page,
      `${PAGE_PATH}?verification=double-authentification&redirect=/a-propos`,
    );

    await expect(page.getByText("Vérifiez vos clés d'API")).toBeVisible();
    await expect(
      page.getByText('La double authentification est activée.'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Continuer' })).toHaveAttribute(
      'href',
      '/a-propos',
    );
  });

  test('une redirection hors du site n’est pas proposée', async ({
    auth,
    page,
  }) => {
    await auth.signIn();

    await openPage(
      page,
      `${PAGE_PATH}?verification=double-authentification&redirect=https://evil.test/`,
    );

    await expect(page.getByText("Vérifiez vos clés d'API")).toBeVisible();
    await expect(page.getByRole('link', { name: 'Continuer' })).toHaveCount(0);
  });

  test('après un changement de mot de passe, la connexion mène à la vérification', async ({
    page,
  }) => {
    await page.goto('/auth/mdp-nouveau/MTI=/jeton-de-reinitialisation');
    await page.getByLabel('Nouveau mot de passe').fill('nouveau-mot-de-passe');
    await page
      .getByLabel('Confirmation du mot de passe')
      .fill('nouveau-mot-de-passe');
    await page
      .getByRole('button', { name: 'Enregistrer mon nouveau mot de passe' })
      .click();

    await page
      .getByRole('link', {
        name: "Connectez-vous pour vérifier vos clés d'API",
      })
      .click();
    await page.waitForURL(
      (url) =>
        url.pathname === '/connexion' &&
        url.searchParams.get('redirect') ===
          `${PAGE_PATH}?verification=mot-de-passe&compte=MTI%3D`,
    );
    const form = page.getByTestId('login-form');
    await form.getByLabel('Email').fill('sans-mfa@exemple.fr');
    await form.getByLabel('Mot de passe').fill('mot-de-passe');
    await page
      .getByRole('button', { name: 'Se connecter', exact: true })
      .click();

    await page.waitForURL(
      (url) =>
        url.pathname === PAGE_PATH &&
        url.searchParams.get('verification') === 'mot-de-passe',
    );
    await expect(
      page.getByText('Votre mot de passe a été changé.'),
    ).toBeVisible();
  });

  /**
   * Input: the review link of a password reset for the account 12 (`MTI`),
   * opened while the account 7 is signed in.
   * Expected: the keys of the account 7 are listed without the review notice.
   */
  test('après le changement de mot de passe d’un autre compte, aucune vérification n’est annoncée', async ({
    auth,
    page,
  }) => {
    await auth.signIn({ userId: '7' });

    await openPage(page, `${PAGE_PATH}?verification=mot-de-passe&compte=MTI`);

    await expect(
      productionSection(page).getByRole('cell', { name: 'Script FME' }),
    ).toBeVisible();
    await expect(page.getByText("Vérifiez vos clés d'API")).toHaveCount(0);
  });
});
