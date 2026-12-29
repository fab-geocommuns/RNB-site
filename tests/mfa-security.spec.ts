import { randomUUID } from 'node:crypto';
import { Page } from '@playwright/test';
import { test, expect } from '@/tests/fixtures';
import { MOCK_HOST, MOCK_PORT } from '@/tests/config';
import {
  accountMenu,
  openAccountMenu,
} from '@/tests/fixtures/utils/account-menu';
import { readSessionJwt } from '@/tests/fixtures/utils/auth-mock';
import { HttpMocker } from '@/tests/fixtures/utils/http-mock';

// Session ids understood by the `/auth/mfa/status/` stub of tests/mock-server
const MFA_USER = { username: 'mfa', sessionId: 'jeton-mfa' };
const USER_WITHOUT_APP = {
  username: 'sans-application',
  // The account of the `code-enrolement` login code of the mock server
  userId: '7',
  sessionId: 'jeton-sans-application',
};

const PAGE_PATH = '/mon-compte/securite';
const PASSWORD = 'mot-de-passe';
const BACKUP_CODES = Array.from({ length: 10 }, (_, i) => `code${i}abc`);
const MFA_SETUP = {
  otpauth_uri:
    'otpauth://totp/RNB%3Amfa?secret=JBSWY3DPEHPK3PXP&algorithm=SHA1&digits=6&period=30&issuer=RNB',
  secret: 'JBSWY3DPEHPK3PXP',
  qr_code_svg:
    '<?xml version="1.0" encoding="utf-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="21" height="21"><path d="M0 0h21v21H0z"/></svg>',
};

const INVALID_CODE_MESSAGE =
  'Code incorrect ou expiré. Patientez quelques secondes avant de réessayer.';
const THROTTLED_MESSAGE = 'Trop de tentatives. Réessayez dans une minute.';
const QR_CODE_ALT =
  "QR code à scanner avec votre application d'authentification";
const REPLACEMENT_INTRO =
  "Scannez ce QR code avec votre nouvelle application. Votre application actuelle reste active jusqu'à la confirmation.";
const ALREADY_CONFIGURED_DETAIL =
  "Une application d'authentification est déjà configurée. Contactez le support pour la réinitialiser.";
const SETUP_NOT_STARTED_DETAIL =
  "Commencez par configurer l'application d'authentification.";
const BACKUP_CODE_SPENT_HINT =
  'Un code de secours saisi ici ne servira plus, même si vous annulez ensuite.';

const getSession = async (page: Page) =>
  (await page.request.get('/api/auth/session')).json();

// The session id stays in the JWT, out of `/api/auth/session`
const sessionIdOf = async (page: Page) =>
  (await readSessionJwt(page.context()))?.sessionId;

const passwordField = (page: Page) =>
  page.getByLabel('Mot de passe', { exact: true });
const codeField = (page: Page) => page.getByLabel('Code à 6 chiffres');

// Browser-side POST requests to an API path, counted as they leave the page
const countPosts = ({ page, path }: { page: Page; path: string }) => {
  const counter = { count: 0 };
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname.endsWith(path)
    ) {
      counter.count += 1;
    }
  });
  return counter;
};

// What GET /auth/mfa/status/ answers for this session, as if changed by another one
const setMfaStatus = async ({
  page,
  sessionId,
  configured,
}: {
  page: Page;
  sessionId: string;
  configured: boolean;
}) => {
  const response = await page.request.post(
    `http://${MOCK_HOST}:${MOCK_PORT}/__mfa-status`,
    {
      data: { sessionId, configured },
    },
  );
  expect(response.ok()).toBe(true);
};

const openSecurityPage = async (page: Page) => {
  await page.goto(PAGE_PATH);
  await expect(
    page.getByRole('heading', { name: 'Sécurité', exact: true }),
  ).toBeVisible();
};

const fillProof = async ({ page, otp }: { page: Page; otp?: string }) => {
  await passwordField(page).fill(PASSWORD);
  if (otp !== undefined) await codeField(page).fill(otp);
};

test.describe('Sécurité dans Mon compte', () => {
  test.beforeEach(async ({ httpMocker }) => {
    await httpMocker.install();
  });

  test('le lien Sécurité mène à la page', async ({ page, auth }) => {
    await auth.signIn(MFA_USER);
    await page.goto('/mon-compte/notifications');

    await openAccountMenu(page);
    await accountMenu(page)
      .getByRole('link', { name: 'Sécurité', exact: true })
      .click();

    await page.waitForURL((url) => url.pathname === PAGE_PATH);
    await expect(
      page.getByRole('heading', { name: 'Sécurité', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: "Changer d'application" }),
    ).toBeVisible();
  });

  test("changer d'application avec le code actuel", async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(MFA_USER);
    const credentials = { username: MFA_USER.username, password: PASSWORD };
    httpMocker.post(
      '/auth/mfa/replace/setup/?from=site',
      { body: MFA_SETUP },
      { ...credentials, otp: '123456' },
    );
    httpMocker.post(
      '/auth/mfa/replace/confirm/?from=site',
      { body: { backup_codes: BACKUP_CODES } },
      { ...credentials, otp: '654321' },
    );
    const setupCalls = countPosts({ page, path: '/auth/mfa/replace/setup/' });

    await openSecurityPage(page);
    await page.getByRole('button', { name: "Changer d'application" }).click();
    await expect(page.getByText(BACKUP_CODE_SPENT_HINT)).toBeVisible();
    await fillProof({ page, otp: '123456' });
    // A second click while the proof is pending sends nothing
    await page.getByRole('button', { name: 'Vérifier' }).dblclick();

    await expect(page.getByAltText(QR_CODE_ALT)).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Configurer la nouvelle application' }),
    ).toBeFocused();
    await expect(page.getByText(REPLACEMENT_INTRO)).toBeVisible();
    await expect(page.getByText(MFA_SETUP.secret)).toBeVisible();
    expect(setupCalls.count).toBe(1);
    await expect(
      page.getByRole('button', { name: 'Continuer sans activer' }),
    ).toHaveCount(0);

    await codeField(page).fill('654321');
    await page.getByRole('button', { name: 'Confirmer' }).click();

    await expect(page.getByTestId('backup-codes')).toHaveText(
      BACKUP_CODES.join('\n'),
    );
    await expect(
      page.getByRole('heading', { name: 'Codes de secours', exact: true }),
    ).toBeFocused();
    // A replacement keeps the session
    expect(await sessionIdOf(page)).toBe(MFA_USER.sessionId);

    await page.getByRole('button', { name: 'Terminer' }).click();
    await expect(
      page.getByRole('button', { name: "Changer d'application" }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(PAGE_PATH);
  });

  test('le mot de passe vérifié sert à la confirmation, même retapé pendant la vérification', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(MFA_USER);
    const credentials = { username: MFA_USER.username, password: PASSWORD };
    httpMocker.post(
      '/auth/mfa/replace/setup/?from=site',
      { body: MFA_SETUP },
      { ...credentials, otp: '123456' },
    );
    // Answers only to the password checked at the proof step
    httpMocker.post(
      '/auth/mfa/replace/confirm/?from=site',
      { body: { backup_codes: BACKUP_CODES } },
      { ...credentials, otp: '654321' },
    );
    // Holds the proof answer while the user keeps typing
    let releaseSetup = () => {};
    const setupHeld = new Promise<void>((held) =>
      page.route('**/auth/mfa/replace/setup/**', async (route) => {
        await new Promise<void>((release) => {
          releaseSetup = release;
          held();
        });
        await route.fallback();
      }),
    );

    await openSecurityPage(page);
    await page.getByRole('button', { name: "Changer d'application" }).click();
    await fillProof({ page, otp: '123456' });
    await passwordField(page).press('Enter');
    await setupHeld;
    await page.keyboard.type('-modifie');
    releaseSetup();

    await codeField(page).fill('654321');
    await page.getByRole('button', { name: 'Confirmer' }).click();

    await expect(page.getByTestId('backup-codes')).toHaveText(
      BACKUP_CODES.join('\n'),
    );
  });

  test('régénérer les codes de secours', async ({ page, auth, httpMocker }) => {
    await auth.signIn(MFA_USER);
    httpMocker.post(
      '/auth/mfa/backup_codes/?from=site',
      { body: { backup_codes: BACKUP_CODES } },
      { username: MFA_USER.username, password: PASSWORD, otp: 'k3m7qz2a' },
    );

    await openSecurityPage(page);
    await page.getByRole('button', { name: 'Régénérer les codes' }).click();
    // The new codes come with the same answer: nothing to finish afterwards
    await expect(page.getByText(BACKUP_CODE_SPENT_HINT)).toHaveCount(0);
    await fillProof({ page, otp: 'k3m7qz2a' });
    await page.getByRole('button', { name: 'Vérifier' }).click();

    await expect(page.getByTestId('backup-codes')).toHaveText(
      BACKUP_CODES.join('\n'),
    );
    await expect(
      page.getByRole('heading', { name: 'Codes de secours', exact: true }),
    ).toBeFocused();
    await expect(
      page.getByRole('button', { name: 'Copier les codes' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Terminer' }).click();
    await expect(
      page.getByRole('button', { name: 'Régénérer les codes' }),
    ).toBeVisible();
    await expect(page.getByTestId('backup-codes')).toHaveCount(0);
  });

  test("code actuel faux au changement d'application", async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(MFA_USER);
    httpMocker.post('/auth/mfa/replace/setup/?from=site', {
      status: 401,
      body: {
        error: 'mfa_invalid',
        detail:
          "Code d'authentification invalide ou expiré. Patientez quelques secondes avant de réessayer.",
      },
    });
    const confirmCalls = countPosts({
      page,
      path: '/auth/mfa/replace/confirm/',
    });

    await openSecurityPage(page);
    await page.getByRole('button', { name: "Changer d'application" }).click();
    await fillProof({ page, otp: '000000' });
    await page.getByRole('button', { name: 'Vérifier' }).click();

    await expect(page.getByText(INVALID_CODE_MESSAGE)).toBeVisible();
    await expect(codeField(page)).toHaveValue('');
    await expect(page.getByAltText(QR_CODE_ALT)).toHaveCount(0);
    await expect(page.getByTestId('backup-codes')).toHaveCount(0);
    expect(confirmCalls.count).toBe(0);
  });

  test('trop de tentatives à la régénération', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(MFA_USER);
    httpMocker.post('/auth/mfa/backup_codes/?from=site', {
      status: 429,
      body: { detail: 'Requête limitée.' },
    });

    await openSecurityPage(page);
    await page.getByRole('button', { name: 'Régénérer les codes' }).click();
    await fillProof({ page, otp: '123456' });
    await page.getByRole('button', { name: 'Vérifier' }).click();

    await expect(page.getByText(THROTTLED_MESSAGE)).toBeVisible();
    await expect(page.getByTestId('backup-codes')).toHaveCount(0);
    await expect(codeField(page)).toBeVisible();
  });

  test('activation : application activée entre-temps, la page affiche le bon état', async ({
    page,
    auth,
    httpMocker,
  }) => {
    const user = {
      username: 'active-ailleurs',
      sessionId: 'jeton-active-ailleurs',
    };
    await setMfaStatus({
      page,
      sessionId: user.sessionId,
      configured: false,
    });
    await auth.signIn(user);
    httpMocker.post('/auth/mfa/setup/?from=site', {
      status: 409,
      body: {
        error: 'mfa_already_configured',
        detail: ALREADY_CONFIGURED_DETAIL,
      },
    });

    await openSecurityPage(page);
    await page
      .getByRole('button', { name: 'Activer la double authentification' })
      .click();
    await setMfaStatus({
      page,
      sessionId: user.sessionId,
      configured: true,
    });
    await fillProof({ page });
    await page.getByRole('button', { name: 'Vérifier' }).click();

    await expect(
      page.getByRole('button', { name: "Changer d'application" }),
    ).toBeVisible();
    await expect(page.getByText(ALREADY_CONFIGURED_DETAIL)).toHaveCount(0);
  });

  test('régénération : application supprimée entre-temps, la page affiche le bon état', async ({
    page,
    auth,
    httpMocker,
  }) => {
    const user = {
      username: 'supprimee-ailleurs',
      sessionId: 'jeton-supprimee-ailleurs',
    };
    await setMfaStatus({
      page,
      sessionId: user.sessionId,
      configured: true,
    });
    await auth.signIn(user);
    httpMocker.post('/auth/mfa/backup_codes/?from=site', {
      status: 400,
      body: {
        error: 'mfa_setup_not_started',
        detail: SETUP_NOT_STARTED_DETAIL,
      },
    });

    await openSecurityPage(page);
    await page.getByRole('button', { name: 'Régénérer les codes' }).click();
    await setMfaStatus({
      page,
      sessionId: user.sessionId,
      configured: false,
    });
    await fillProof({ page, otp: '123456' });
    await page.getByRole('button', { name: 'Vérifier' }).click();

    await expect(
      page.getByRole('button', { name: 'Activer la double authentification' }),
    ).toBeVisible();
    await expect(page.getByText(SETUP_NOT_STARTED_DETAIL)).toHaveCount(0);
  });

  test('activation sur la page sans application', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(USER_WITHOUT_APP);
    const credentials = {
      username: USER_WITHOUT_APP.username,
      password: PASSWORD,
    };
    httpMocker.post(
      '/auth/mfa/setup/?from=site',
      { body: MFA_SETUP },
      credentials,
    );
    httpMocker.post(
      '/auth/mfa/confirm/?from=site',
      {
        body: { login_code: 'code-enrolement', backup_codes: BACKUP_CODES },
      },
      { ...credentials, otp: '654321' },
    );
    const setupCalls = countPosts({ page, path: '/auth/mfa/setup/' });

    await openSecurityPage(page);
    await page
      .getByRole('button', { name: 'Activer la double authentification' })
      .click();
    await expect(codeField(page)).toHaveCount(0);
    await fillProof({ page });
    await page.getByRole('button', { name: 'Vérifier' }).click();

    await expect(page.getByAltText(QR_CODE_ALT)).toBeVisible();
    expect(setupCalls.count).toBe(1);
    await expect(
      page.getByRole('button', { name: 'Continuer sans activer' }),
    ).toHaveCount(0);

    await codeField(page).fill('654321');
    await page.getByRole('button', { name: 'Activer', exact: true }).click();
    await expect(page.getByTestId('backup-codes')).toHaveText(
      BACKUP_CODES.join('\n'),
    );

    // The sessions are closed and the API keys kept: the user reviews them,
    // then goes back to the Sécurité page
    await page.getByRole('button', { name: 'Continuer' }).click();
    await page.waitForURL(
      (url) =>
        url.pathname === '/mon-compte/cles-api' &&
        url.searchParams.get('verification') === 'double-authentification' &&
        url.searchParams.get('redirect') === PAGE_PATH,
    );
    await expect(page.getByText("Vérifiez vos clés d'API")).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Script FME' })).toBeVisible();
    expect(setupCalls.count).toBe(1);
    // A new session is opened with the login code of the confirmation
    expect(await sessionIdOf(page)).toBe('jeton-enrole');

    // `next dev` can take more than 5 s to render the page, so assertions
    // start once the client navigation reached it
    await page.getByRole('link', { name: 'Continuer' }).click();
    await page.waitForURL((url) => url.pathname === PAGE_PATH);
    await expect(
      page.getByRole('button', { name: "Changer d'application" }),
    ).toBeVisible();
  });

  test('activation : mot de passe faux, message sur le champ', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(USER_WITHOUT_APP);
    httpMocker.post('/auth/mfa/setup/?from=site', {
      status: 400,
      body: {
        non_field_errors: [
          "Impossible de se connecter avec les informations d'identification fournies.",
        ],
      },
    });

    await openSecurityPage(page);
    await page
      .getByRole('button', { name: 'Activer la double authentification' })
      .click();
    await fillProof({ page });
    await page.getByRole('button', { name: 'Vérifier' }).click();

    await expect(page.getByText('Mot de passe incorrect.')).toBeVisible();
    await expect(page.getByAltText(QR_CODE_ALT)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(PAGE_PATH);
    expect(await sessionIdOf(page)).toBe(USER_WITHOUT_APP.sessionId);
  });

  test('ProConnect sans mot de passe : le lien Sécurité mène au message d’information', async ({
    page,
    auth,
  }) => {
    await auth.signIn({
      authProvider: 'proconnect',
      sessionId: 'jeton-proconnect',
    });

    await page.goto('/mon-compte/notifications');
    await openAccountMenu(page);
    await accountMenu(page)
      .getByRole('link', { name: 'Sécurité', exact: true })
      .click();

    await page.waitForURL((url) => url.pathname === PAGE_PATH);
    await expect(
      page.getByText(
        'La double authentification de votre compte est gérée par ProConnect.',
      ),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Activer la double authentification' }),
    ).toHaveCount(0);
  });

  test('visiteur anonyme redirigé vers la connexion', async ({ page }) => {
    await page.goto(PAGE_PATH);

    await page.waitForURL(
      (url) =>
        url.pathname === '/connexion' &&
        url.searchParams.get('redirect') === PAGE_PATH,
    );
  });

  test('application en attente disparue : Recommencer ramène au formulaire, Annuler à la vue d’ensemble', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(MFA_USER);
    httpMocker.post('/auth/mfa/replace/setup/?from=site', { body: MFA_SETUP });
    // Admin reset, or a replacement finished in another tab
    httpMocker.post('/auth/mfa/replace/confirm/?from=site', {
      status: 400,
      body: {
        error: 'mfa_setup_not_started',
        detail: "Commencez par configurer l'application d'authentification.",
      },
    });

    await openSecurityPage(page);
    await page.getByRole('button', { name: "Changer d'application" }).click();
    await fillProof({ page, otp: '123456' });
    await page.getByRole('button', { name: 'Vérifier' }).click();
    await codeField(page).fill('654321');
    await page.getByRole('button', { name: 'Confirmer' }).click();

    await expect(
      page.getByText('Cette opération ne peut plus aboutir. Recommencez.'),
    ).toBeVisible();
    await expect(page.getByAltText(QR_CODE_ALT)).toHaveCount(0);
    await expect(page.getByText(REPLACEMENT_INTRO)).toHaveCount(0);

    await page.getByRole('button', { name: 'Recommencer' }).click();
    await expect(
      page.getByRole('heading', { name: "Changer d'application" }),
    ).toBeFocused();
    await expect(passwordField(page)).toHaveValue('');
    await expect(codeField(page)).toHaveValue('');

    // A new pending app, abandoned with « Annuler »: back to the overview, nothing confirmed
    const confirmCalls = countPosts({
      page,
      path: '/auth/mfa/replace/confirm/',
    });
    await fillProof({ page, otp: '234567' });
    await page.getByRole('button', { name: 'Vérifier' }).click();
    await expect(page.getByAltText(QR_CODE_ALT)).toBeVisible();
    await page.getByRole('button', { name: 'Annuler' }).click();

    await expect(
      page.getByRole('button', { name: "Changer d'application" }),
    ).toBeVisible();
    await expect(page.getByAltText(QR_CODE_ALT)).toHaveCount(0);
    expect(confirmCalls.count).toBe(0);
  });

  test('« Annuler » au formulaire de preuve revient à la vue d’ensemble sans rien envoyer', async ({
    page,
    auth,
  }) => {
    await auth.signIn(MFA_USER);
    const setupCalls = countPosts({ page, path: '/auth/mfa/replace/setup/' });

    await openSecurityPage(page);
    await page.getByRole('button', { name: "Changer d'application" }).click();
    await fillProof({ page, otp: '123456' });
    await page.getByRole('button', { name: 'Annuler' }).click();

    await expect(
      page.getByRole('button', { name: "Changer d'application" }),
    ).toBeVisible();
    await expect(passwordField(page)).toHaveCount(0);
    expect(setupCalls.count).toBe(0);

    // Reopened, the form is empty
    await page.getByRole('button', { name: "Changer d'application" }).click();
    await expect(passwordField(page)).toHaveValue('');
    await expect(codeField(page)).toHaveValue('');
  });

  test('preuve refusée, erreur du serveur : message dans l’alerte, formulaire conservé', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(MFA_USER);
    httpMocker.post('/auth/mfa/backup_codes/?from=site', {
      status: 500,
      body: {},
    });

    await openSecurityPage(page);
    await page.getByRole('button', { name: 'Régénérer les codes' }).click();
    await fillProof({ page, otp: '123456' });
    await page.getByRole('button', { name: 'Vérifier' }).click();

    await expect(
      page.getByText('Une erreur est survenue. Merci de réessayer plus tard.'),
    ).toBeVisible();
    await expect(page.getByText('Mot de passe incorrect.')).toHaveCount(0);
    await expect(page.getByText(INVALID_CODE_MESSAGE)).toHaveCount(0);
    await expect(page.getByTestId('backup-codes')).toHaveCount(0);
    await expect(passwordField(page)).toHaveValue(PASSWORD);
  });

  test('mot de passe refusé à la confirmation du changement : Recommencer, sans déconnexion', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(MFA_USER);
    httpMocker.post('/auth/mfa/replace/setup/?from=site', { body: MFA_SETUP });
    // Password changed from another session between the two steps
    httpMocker.post('/auth/mfa/replace/confirm/?from=site', {
      status: 400,
      body: {
        non_field_errors: [
          "Impossible de se connecter avec les informations d'identification fournies.",
        ],
      },
    });

    await openSecurityPage(page);
    await page.getByRole('button', { name: "Changer d'application" }).click();
    await fillProof({ page, otp: '123456' });
    await page.getByRole('button', { name: 'Vérifier' }).click();
    await codeField(page).fill('654321');
    await page.getByRole('button', { name: 'Confirmer' }).click();

    await expect(
      page.getByText('Cette opération ne peut plus aboutir. Recommencez.'),
    ).toBeVisible();
    await expect(page.getByAltText(QR_CODE_ALT)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Se reconnecter' }),
    ).toHaveCount(0);
    expect(await sessionIdOf(page)).toBe(MFA_USER.sessionId);

    await page.getByRole('button', { name: 'Recommencer' }).click();
    await expect(
      page.getByRole('heading', { name: "Changer d'application" }),
    ).toBeFocused();
    await expect(passwordField(page)).toHaveValue('');
  });

  // Activation up to the backup codes
  const activateApp = async ({
    page,
    httpMocker,
    loginCode,
  }: {
    page: Page;
    httpMocker: HttpMocker;
    loginCode: string;
  }) => {
    httpMocker.post('/auth/mfa/setup/?from=site', { body: MFA_SETUP });
    httpMocker.post('/auth/mfa/confirm/?from=site', {
      body: { login_code: loginCode, backup_codes: BACKUP_CODES },
    });

    await openSecurityPage(page);
    await page
      .getByRole('button', { name: 'Activer la double authentification' })
      .click();
    await fillProof({ page });
    await page.getByRole('button', { name: 'Vérifier' }).click();
    await codeField(page).fill('654321');
    await page.getByRole('button', { name: 'Activer', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Continuer' })).toBeVisible();
  };

  // "Continuer" opens the session again with `loginCode`
  const activate = async (params: Parameters<typeof activateApp>[0]) => {
    await activateApp(params);
    await params.page.getByRole('button', { name: 'Continuer' }).click();
  };

  // Refused by the exchange stub: the sign-in fails
  const activateWithoutSession = (params: {
    page: Page;
    httpMocker: HttpMocker;
  }) => activate({ ...params, loginCode: 'code-inconnu' });

  /**
   * Input: a ProConnect session of an account that also has a password, the
   * activation from Sécurité, then "Continuer".
   * Expected: the same buttons as a password session, and a new session that is
   * still a ProConnect one, so that the sign-out goes through ProConnect.
   */
  test('ProConnect avec mot de passe : activation sans se reconnecter, la session reste ProConnect', async ({
    page,
    auth,
    httpMocker,
  }) => {
    const notice = page.getByText(
      'Ces réglages concernent la connexion avec votre email et votre mot de passe.',
    );
    await auth.signIn({ ...USER_WITHOUT_APP, authProvider: 'proconnect' });
    await openSecurityPage(page);
    await expect(notice).toBeVisible();

    await activate({ page, httpMocker, loginCode: 'code-enrolement' });

    await page.waitForURL((url) => url.pathname === '/mon-compte/cles-api');
    expect(await sessionIdOf(page)).toBe('jeton-enrole');
    expect((await getSession(page)).authProvider).toBe('proconnect');

    await page.getByRole('link', { name: 'Continuer' }).click();
    await page.waitForURL((url) => url.pathname === PAGE_PATH);
    await expect(notice).toBeVisible();
    await expect(
      page.getByRole('button', { name: "Changer d'application" }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Régénérer les codes' }),
    ).toBeVisible();
  });

  /**
   * Input: the activation from a ProConnect session, then a sign-out from the
   * backup codes, before "Continuer". The API has closed the session at the
   * confirmation.
   * Expected: the browser still goes to ProConnect. A local sign-out would
   * leave the ProConnect session open for the next person on the computer.
   */
  test('ProConnect : la déconnexion depuis les codes de secours passe par ProConnect', async ({
    page,
    auth,
    httpMocker,
  }) => {
    const sessionId = `session_${randomUUID()}`;
    await setMfaStatus({ page, sessionId, configured: false });
    await page.route('https://proconnect.example/**', (route) =>
      route.fulfill({ status: 200, body: 'ProConnect' }),
    );
    await auth.signIn({
      ...USER_WITHOUT_APP,
      sessionId,
      authProvider: 'proconnect',
    });
    await activateApp({ page, httpMocker, loginCode: 'code-enrolement' });
    const closing = await page.request.post(
      `http://${MOCK_HOST}:${MOCK_PORT}/__close-session`,
      { data: { sessionId } },
    );
    expect(closing.ok()).toBe(true);

    await openAccountMenu(page);
    await page.getByRole('button', { name: 'Se déconnecter' }).click();

    await page.waitForURL(
      (url) =>
        url.host === 'proconnect.example' &&
        url.searchParams.get('id_token_hint') === 'jeton-id',
    );
    expect(await getSession(page)).toEqual({});
  });

  /**
   * Input: the activation from a ProConnect session that does not open again
   * after "Continuer".
   * Expected: the message asks to log in again, without the code that ProConnect
   * does not ask for.
   */
  test('ProConnect : si la session ne se rouvre pas, le message ne demande pas de code', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn({ ...USER_WITHOUT_APP, authProvider: 'proconnect' });
    await activateWithoutSession({ page, httpMocker });

    await expect(
      page.getByText(
        'Votre application est configurée, mais la connexion a échoué. Reconnectez-vous.',
        { exact: true },
      ),
    ).toBeVisible();
  });

  /**
   * Input: the activation from a ProConnect session, confirmed meanwhile in
   * another tab (409 on the confirmation).
   * Expected: same as above, the message does not mention the code.
   */
  test('ProConnect : application confirmée dans un autre onglet, le message ne demande pas de code', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn({ ...USER_WITHOUT_APP, authProvider: 'proconnect' });
    httpMocker.post('/auth/mfa/setup/?from=site', { body: MFA_SETUP });
    httpMocker.post('/auth/mfa/confirm/?from=site', {
      status: 409,
      body: {
        error: 'mfa_already_configured',
        detail: ALREADY_CONFIGURED_DETAIL,
      },
    });

    await openSecurityPage(page);
    await page
      .getByRole('button', { name: 'Activer la double authentification' })
      .click();
    await fillProof({ page });
    await page.getByRole('button', { name: 'Vérifier' }).click();
    await codeField(page).fill('654321');
    await page.getByRole('button', { name: 'Activer', exact: true }).click();

    await expect(
      page.getByText(
        "Une application d'authentification est déjà configurée. Reconnectez-vous.",
        { exact: true },
      ),
    ).toBeVisible();
  });

  // The account 7 (`Nw` in base64) of USER_WITHOUT_APP
  const KEYS_REVIEW_AFTER_ACTIVATION = `/mon-compte/cles-api?verification=double-authentification&redirect=${encodeURIComponent(PAGE_PATH)}&compte=Nw`;

  test('activation : si la session ne se rouvre pas, les codes restent affichés et « Se reconnecter » mène à la vérification des clés', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(USER_WITHOUT_APP);
    await activateWithoutSession({ page, httpMocker });

    await expect(
      page.getByText(
        'Votre application est configurée, mais la connexion a échoué.',
        { exact: false },
      ),
    ).toBeVisible();
    await expect(page.getByTestId('backup-codes')).toHaveText(
      BACKUP_CODES.join('\n'),
    );

    await page.getByRole('button', { name: 'Se reconnecter' }).click();
    // The activation kept the API keys: the new login leads to their review
    await page.waitForURL(
      (url) =>
        url.pathname === '/connexion' &&
        url.searchParams.get('redirect') === KEYS_REVIEW_AFTER_ACTIVATION,
    );
    expect(await getSession(page)).toEqual({});
  });

  /**
   * Input: the activation of the account 7 from Sécurité, the session that
   * does not open again, "Se reconnecter", then a login with the account 12.
   * Expected: the keys of the account 12 are listed without the review notice
   * of the activation.
   */
  test('activation : la reconnexion avec un autre compte n’annonce pas la vérification des clés', async ({
    page,
    auth,
    httpMocker,
  }) => {
    await auth.signIn(USER_WITHOUT_APP);
    await activateWithoutSession({ page, httpMocker });
    await page.getByRole('button', { name: 'Se reconnecter' }).click();
    await page.waitForURL((url) => url.pathname === '/connexion');
    const keysReview = new URL(page.url()).searchParams.get('redirect');
    expect(keysReview).toBe(KEYS_REVIEW_AFTER_ACTIVATION);

    await auth.signIn({ userId: '12' });
    await page.goto(keysReview!);

    await expect(
      page.getByRole('heading', { name: "Mes clés d'API" }),
    ).toBeVisible();
    await expect(page.getByText("Vérifiez vos clés d'API")).toHaveCount(0);
  });

  // Session closed elsewhere (password change, 2FA activated in another browser…)
  test('session refusée par l’API : fin de session et retour à la connexion', async ({
    page,
    auth,
  }) => {
    await auth.signIn({ username: 'mfa', sessionId: 'session_fermee' });

    await page.goto(PAGE_PATH);

    await page.waitForURL(
      (url) =>
        url.pathname === '/connexion' &&
        url.searchParams.get('redirect') === PAGE_PATH &&
        url.searchParams.get('session') === 'expiree',
    );
    expect(await getSession(page)).toEqual({});
  });

  for (const { failure, user } of [
    {
      failure: 'réponse sans état',
      user: { username: 'mfa', sessionId: 'jeton-etat-illisible' },
    },
    {
      failure: 'session ProConnect, réponse sans has_password',
      user: {
        authProvider: 'proconnect',
        sessionId: 'jeton-mot-de-passe-inconnu',
      },
    },
    {
      failure: 'session sans nom d’utilisateur',
      user: { username: '', sessionId: MFA_USER.sessionId },
    },
  ]) {
    test(`page d’erreur du site : ${failure}`, async ({ page, auth }) => {
      await auth.signIn(user);

      await page.goto(PAGE_PATH);

      await expect(
        page.getByRole('heading', { name: 'Erreur inattendue' }),
      ).toBeVisible();
      await expect(passwordField(page)).toHaveCount(0);
    });
  }
});
