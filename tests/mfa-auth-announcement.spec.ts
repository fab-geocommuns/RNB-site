import { test, expect } from '@/tests/fixtures';

const ANNOUNCEMENT = /15 janvier 2027/;

test.describe('Annonce de la double authentification', () => {
  for (const path of ['/connexion', '/inscription']) {
    test(`${path} : un seul message, sans le bandeau`, async ({ page }) => {
      await page.goto(path);
      await expect(
        page.getByRole('main').getByRole('heading', { name: ANNOUNCEMENT }),
      ).toBeVisible();
      await expect(page.getByText(ANNOUNCEMENT)).toHaveCount(1);
    });
  }

  test('le bandeau revient en quittant la connexion', async ({ page }) => {
    await page.goto('/connexion');
    await page.getByRole('link', { name: 'Accueil', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/');
    await expect(page.locator('.fr-notice')).toContainText(ANNOUNCEMENT);
  });
});
