import type { Locator, Page } from '@playwright/test';
import { test, expect } from '@/tests/fixtures';
import { emptyReportStats } from '@/tests/fixtures/data/reports';
import {
  accountMenu,
  openAccountMenu,
} from '@/tests/fixtures/utils/account-menu';
import { DEFAULT_USERNAME } from '@/tests/fixtures/utils/auth-mock';

const NOTIFICATIONS_PATH = '/mon-compte/notifications';

const ACCOUNT_LINKS = [
  { name: "Mes clés d'API", href: '/mon-compte/cles-api' },
  { name: 'Sécurité', href: '/mon-compte/securite' },
  { name: 'Notifications', href: NOTIFICATIONS_PATH },
  { name: 'Mes trophées', href: '/mon-compte/mes-trophees' },
];

const sideMenu = (page: Page) =>
  page.getByRole('navigation', { name: 'Pages du compte' });
const signOutButton = (page: Page) =>
  page.getByRole('button', { name: 'Se déconnecter' });

const expectAccountLinks = async (menu: Locator) => {
  await expect(menu.getByRole('link')).toHaveText(
    ACCOUNT_LINKS.map(({ name }) => name),
  );
  for (const { name, href } of ACCOUNT_LINKS) {
    await expect(menu.getByRole('link', { name, exact: true })).toHaveAttribute(
      'href',
      href,
    );
  }
};

const openNotifications = async (page: Page) => {
  await accountMenu(page).getByRole('link', { name: 'Notifications' }).click();
  await page.waitForURL((url) => url.pathname === NOTIFICATIONS_PATH);
  await expect(
    page.getByRole('heading', { name: 'Notifications' }),
  ).toBeVisible();
};

test.describe("Menu du compte dans l'en-tête", () => {
  test.setTimeout(60000);

  test.beforeEach(async ({ httpMocker, auth }) => {
    await httpMocker.install();
    await auth.signIn();
  });

  test('mène aux pages du compte et marque la page courante', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(accountMenu(page)).toBeVisible();
    await expect(signOutButton(page)).toBeHidden();

    await openAccountMenu(page);
    await expect(accountMenu(page).getByText(DEFAULT_USERNAME)).toBeVisible();
    await expectAccountLinks(accountMenu(page));

    await page.keyboard.press('Escape');
    await expect(signOutButton(page)).toBeHidden();

    await openAccountMenu(page);
    await openNotifications(page);
    await expect(signOutButton(page)).toBeHidden();

    await openAccountMenu(page);
    await expect(accountMenu(page).locator('[aria-current="page"]')).toHaveText(
      ['Notifications'],
    );
  });

  test('laisse les pages du compte à un clic sur grand écran', async ({
    page,
  }) => {
    await page.goto('/mon-compte/cles-api');
    await expectAccountLinks(sideMenu(page));
    await expect(sideMenu(page).getByText('Se déconnecter')).toHaveCount(0);

    await sideMenu(page).getByRole('link', { name: 'Notifications' }).click();
    await page.waitForURL((url) => url.pathname === NOTIFICATIONS_PATH);
    await expect(sideMenu(page).locator('[aria-current="page"]')).toHaveText([
      'Notifications',
    ]);
  });

  test('se déplie dans le menu burger sur téléphone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/mon-compte/cles-api');
    await expect(
      page.getByRole('heading', { name: "Mes clés d'API" }),
    ).toBeVisible();
    await expect(sideMenu(page)).toBeHidden();

    const burgerMenu = page.locator('.fr-header__menu');
    // A click made before the DSFR script starts is lost
    await expect(async () => {
      await page
        .getByRole('button', { name: 'Menu', exact: true })
        .click({ timeout: 1000 });
      await expect(burgerMenu).toBeVisible({ timeout: 1000 });
    }).toPass();
    await openAccountMenu(page);
    await openNotifications(page);

    await expect(burgerMenu).toBeHidden();
    const horizontalOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(horizontalOverflow).toBeLessThanOrEqual(0);
  });

  test("s'ouvre par-dessus la carte d'édition, logo entier à 1024 px", async ({
    page,
    httpMocker,
    browserName,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Pas de support de WebGL2 sur Firefox headless',
    );
    httpMocker.get('/reports/stats/?from=site', emptyReportStats);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/edition');

    const rightEdge = (selector: string) =>
      page
        .locator(selector)
        .evaluate((element) => element.getBoundingClientRect().right);
    expect(await rightEdge('.fr-header__operator img')).toBeLessThanOrEqual(
      await rightEdge('.fr-header__brand-top'),
    );

    await openAccountMenu(page);
    await openNotifications(page);
  });
});
