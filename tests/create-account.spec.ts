import { Page } from '@playwright/test';
import { test, expect } from '@/tests/fixtures';
import {
  FakeGeoCaptchaMode,
  installFakeGeoCaptcha,
} from '@/tests/fixtures/utils/geocaptcha-mock';

const CREATE_ACCOUNT_PATH = '/auth/users/?from=site';

const submitButton = (page: Page) =>
  page.getByRole('button', { name: 'Créer un compte' });

const fillAndSubmit = async (page: Page) => {
  await page.goto('/inscription');
  // Avant l'hydratation, le clic soumettrait le formulaire en natif
  await page.waitForLoadState('networkidle');
  const form = page.locator('form', { has: submitButton(page) });
  await form.locator('input[name="email"]').fill('nouveau@exemple.fr');
  await form.locator('input[name="username"]').fill('nouveau');
  await form.locator('input[name="lastName"]').fill('Dupont');
  await form.locator('input[name="firstName"]').fill('Camille');
  await form.locator('input[name="password"]').fill('motdepasse-solide');
  await form.locator('input[name="confirmPassword"]').fill('motdepasse-solide');
  await submitButton(page).click();
};

// HttpMocker only answers an unmocked call with a 599: counting the requests
// proves none was sent.
const recordAccountCreations = (page: Page) => {
  const bodies: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/auth/users/')) {
      bodies.push(request.postDataJSON());
    }
  });
  return bodies;
};

test.describe('Création de compte', () => {
  test.beforeEach(async ({ httpMocker }) => {
    await httpMocker.install();
  });

  test('confirme la création et demande de valider l’email', async ({
    page,
    httpMocker,
  }) => {
    await installFakeGeoCaptcha({ page, mode: FakeGeoCaptchaMode.SOLVE });
    httpMocker.post(
      CREATE_ACCOUNT_PATH,
      { status: 201, body: {} },
      {
        email: 'nouveau@exemple.fr',
        username: 'nouveau',
        password: 'motdepasse-solide',
        last_name: 'Dupont',
        first_name: 'Camille',
        captcha_solution: 'fake-token-1',
      },
    );

    await fillAndSubmit(page);

    await expect(page.getByText('Votre compte a été créé')).toBeVisible();
  });

  test("affiche l'erreur renvoyée par l'API sous le champ concerné", async ({
    page,
    httpMocker,
  }) => {
    await installFakeGeoCaptcha({ page, mode: FakeGeoCaptchaMode.SOLVE });
    httpMocker.post(CREATE_ACCOUNT_PATH, {
      status: 400,
      body: { email: ['Un compte existe déjà avec cette adresse email.'] },
    });

    await fillAndSubmit(page);

    await expect(
      page.getByText('Un compte existe déjà avec cette adresse email.'),
    ).toBeVisible();
    await expect(page.getByText('Votre compte a été créé')).toHaveCount(0);
  });

  test("affiche un message quand l'erreur porte sur un champ absent du formulaire, puis renvoie un nouveau jeton", async ({
    page,
    httpMocker,
  }) => {
    const geoCaptcha = await installFakeGeoCaptcha({
      page,
      mode: FakeGeoCaptchaMode.SOLVE,
    });
    const creations = recordAccountCreations(page);
    httpMocker.post(CREATE_ACCOUNT_PATH, {
      status: 400,
      body: { captcha_solution: ['Captcha invalide.'] },
    });

    await fillAndSubmit(page);

    await expect(
      page.getByText('captcha_solution : Captcha invalide.'),
    ).toBeVisible();

    await submitButton(page).click();

    await expect.poll(() => creations.length).toBe(2);
    expect(creations[1]).toMatchObject({ captcha_solution: 'fake-token-2' });
    expect(geoCaptcha.libRequests()).toBe(1);
  });

  test("n'envoie rien quand la fenêtre anti-robot est fermée", async ({
    page,
  }) => {
    await installFakeGeoCaptcha({ page, mode: FakeGeoCaptchaMode.CANCEL });
    const creations = recordAccountCreations(page);

    await fillAndSubmit(page);

    await page.waitForFunction(
      () => (window as any).__fakeGeoCaptchaLaunches === 1,
    );
    await expect(submitButton(page)).toBeEnabled();
    expect(creations).toHaveLength(0);
  });

  test("affiche un message et n'envoie rien quand l'anti-robot ne se charge pas", async ({
    page,
  }) => {
    await installFakeGeoCaptcha({ page, mode: FakeGeoCaptchaMode.FAIL });
    const creations = recordAccountCreations(page);

    await fillAndSubmit(page);

    await expect(
      page.getByText(
        "La vérification anti-robot n'a pas pu être chargée. Merci de réessayer plus tard.",
      ),
    ).toBeVisible();
    await expect(submitButton(page)).toBeEnabled();
    expect(creations).toHaveLength(0);
  });
});
