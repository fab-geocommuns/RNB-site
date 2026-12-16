import { BrowserContext, Page } from '@playwright/test';
import { test, expect } from '@/tests/fixtures';

// The back revokes the API token kept in the next-auth JWT (MFA confirmation,
// password reset…): the session ends and the user is sent to the login page.

const hasSessionCookie = async (context: BrowserContext) =>
  (await context.cookies()).some(
    (cookie) => cookie.name === 'next-auth.session-token',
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

test.describe('Session dont le token a été révoqué', () => {
  test.beforeEach(async ({ httpMocker }) => {
    await httpMocker.install();
  });

  test('un appel serveur en 401 renvoie vers la connexion', async ({
    auth,
    context,
    page,
  }) => {
    await auth.signIn({ accessToken: 'jeton-revoque' });

    await page.goto('/mon-compte/notifications');

    await expectBackOnLogin(page, '/mon-compte/notifications');
    expect(await hasSessionCookie(context)).toBe(false);
  });

  test('un appel navigateur en 401 renvoie vers la connexion', async ({
    auth,
    context,
    httpMocker,
    page,
  }) => {
    httpMocker.on('PUT', '/notifications/preferences/?from=site', {
      status: 401,
      body: { detail: 'Token invalide.' },
    });
    await auth.signIn();

    await page.goto('/mon-compte/notifications?onglet=1');
    await page.waitForLoadState('networkidle');
    const label =
      'Recevoir un email quand un de mes signalements est traité, refusé ou commenté';
    await expect(page.getByRole('checkbox', { name: label })).toBeEnabled();
    await page.getByText(label).click();

    await expectBackOnLogin(page, '/mon-compte/notifications?onglet=1');
    expect(await hasSessionCookie(context)).toBe(false);
  });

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

  test("n'accepte pas de redirection hors du site", async ({ context }) => {
    const response = await context.request.get(
      '/api/auth/session-expiree?redirect=//evil.test/',
      { maxRedirects: 0 },
    );

    expect(new URL(response.headers().location).pathname).toBe('/connexion');
    expect(response.headers().location).toContain('redirect=%2F&');
  });
});
