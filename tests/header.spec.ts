import { test, expect } from '@/tests/fixtures';
import { emptyReportStats } from '@/tests/fixtures/data/reports';

// As the map writes it in the URL
const COORDS = '46.82094,2.85258,12.00';

const ZOOMED_COORDS = '46.82094,2.85258,13.00';

const isAt =
  (path: string, coords = COORDS) =>
  (url: URL) =>
    url.pathname === path && url.searchParams.get('coords') === coords;

test.describe("Boutons d'édition de l'en-tête", () => {
  test.setTimeout(60000);

  test.beforeEach(async ({ httpMocker, auth }) => {
    await httpMocker.install();
    httpMocker.get('/reports/stats/?from=site', emptyReportStats);
    await auth.signIn();
  });

  test("la carte mène à l'édition au même endroit", async ({ page }) => {
    await page.goto(`/carte?coords=${COORDS}`);

    await page
      .getByRole('link', { name: 'Éditer le RNB', exact: true })
      .click();
    await page.waitForURL(isAt('/edition'));
  });

  test("le guide s'ouvre à côté de l'édition", async ({ page, context }) => {
    // Never reaches the online documentation
    await context.route('**/guide', (route) =>
      route.fulfill({ contentType: 'text/html', body: 'Guide' }),
    );
    await page.goto(`/edition?coords=${COORDS}`);

    const guidePage = context.waitForEvent('page');
    await page
      .getByRole('banner')
      .getByRole('link', { name: "Guide d'édition" })
      .click();
    await expect(await guidePage).toHaveURL('/guide');
    expect(isAt('/edition')(new URL(page.url()))).toBe(true);
  });

  test("quitter l'édition ramène là où la carte a été déplacée", async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Pas de support de WebGL2 sur Firefox headless',
    );
    await page.goto(`/edition?coords=${COORDS}`);

    await page.locator('.maplibregl-ctrl-zoom-in').click();
    await page.waitForURL(isAt('/edition', ZOOMED_COORDS));

    await page
      .getByRole('banner')
      .getByRole('link', { name: "Quitter l'édition" })
      .click();
    await page.waitForURL(isAt('/carte', ZOOMED_COORDS));
  });
});
