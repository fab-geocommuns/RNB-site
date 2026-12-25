import { Page } from '@playwright/test';
import { test, expect } from '@/tests/fixtures';
import history from '@/tests/fixtures/data/history.json';

const HISTORY_URL = `/batiments/${history[0].rnb_id}/historique`;
// iPhone SE held horizontally
const LANDSCAPE_PHONE = { width: 667, height: 375 };

const announcement = (page: Page) =>
  page.locator('.fr-notice').filter({ hasText: '15 janvier 2027' });
const closeButton = (page: Page) =>
  announcement(page).getByRole('button', { name: 'Masquer le message' });

test.describe('Bandeau de la double authentification', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(
      browserName === 'firefox',
      'Pas de support de WebGL2 sur Firefox headless',
    );
  });

  test('fermé, il ne revient pas en changeant de page, mais au rechargement', async ({
    page,
  }) => {
    await page.goto('/');
    await closeButton(page).click();
    await expect(announcement(page)).toHaveCount(0);

    // /carte has another layout, which mounts the header again
    await page.evaluate(() =>
      document
        .querySelector<HTMLAnchorElement>('header a[href="/carte"]')
        ?.click(),
    );
    await page.waitForURL(/\/carte/);
    await expect(
      page.getByPlaceholder('Chercher une adresse, un identifiant RNB'),
    ).toBeVisible();
    await expect(announcement(page)).toHaveCount(0);

    await page.reload();
    await expect(announcement(page)).toBeVisible();
  });

  test('sur un écran bas, il laisse la place aux pages plein écran', async ({
    page,
  }) => {
    await page.setViewportSize(LANDSCAPE_PHONE);
    await page.goto('/carte');
    await expect(announcement(page)).toBeHidden();
    await page.goto(HISTORY_URL);
    await expect(announcement(page)).toBeHidden();
    await page.goto('/');
    await expect(announcement(page)).toBeVisible();
  });

  for (const viewport of [
    { width: 1440, height: 440 },
    { width: 390, height: 560 },
  ]) {
    test(`ouvert, il laisse atteindre le dernier événement de l'historique (${viewport.width}x${viewport.height})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(HISTORY_URL);
      await expect(announcement(page)).toBeVisible();
      const panelButton = page.locator('[class*="responsiveButton"]');
      if (await panelButton.isVisible()) await panelButton.click();

      const events = page.locator('[class*="timelineContent"]');
      // No hover(): it would scroll the clipped container, which a user cannot do
      const { x, y } = (await events.first().boundingBox())!;
      await page.mouse.move(x + 10, y + 10);
      await page.mouse.wheel(0, 5000);
      await expect(events.last()).toBeInViewport({ ratio: 1 });
    });
  }

  test("sur un écran très bas, le bouton de volet de l'historique reste visible", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 568, height: 260 });
    await page.goto(HISTORY_URL);
    await expect(page.locator('[class*="responsiveButton"]')).toBeInViewport({
      ratio: 1,
    });
  });
});
