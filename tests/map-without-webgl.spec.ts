import { test, expect } from '@/tests/fixtures';
import { banFeatureSegur } from '@/tests/fixtures/data/buildings';
import { emptyReportStats } from '@/tests/fixtures/data/reports';

const disableWebGL = () => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    type: string,
    ...args: unknown[]
  ) {
    return type.includes('webgl')
      ? null
      : Reflect.apply(original, this, [type, ...args]);
  } as typeof original;
};

test.describe('Carte sans WebGL', () => {
  for (const route of ['/carte', '/edition']) {
    test(`${route} garde l'en-tête et la recherche, avec un message à la place de la carte`, async ({
      page,
      httpMocker,
      auth,
    }) => {
      await httpMocker.install();
      await httpMocker.banSearch([banFeatureSegur]);
      httpMocker.get('/reports/stats/?from=site', emptyReportStats);
      await auth.signIn();
      await page.addInitScript(disableWebGL);

      const pageErrors: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      const consoleErrors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });

      await page.goto(route);

      const banner = page.getByRole('banner');
      const alertTitle = page.getByRole('heading', {
        name: "La carte ne peut pas s'afficher",
      });
      await expect(alertTitle).toBeVisible();
      await expect(banner).toBeVisible();
      // toBeVisible also passes on a fully transparent element
      await expect(page.locator('[class*="mapUnavailable"]').first()).toHaveCSS(
        'opacity',
        '1',
      );
      await expect(page.getByText('Calques', { exact: true })).toHaveCount(0);
      expect(consoleErrors.join('\n')).toContain('Map creation failed:');

      const search = page.getByPlaceholder(
        'Chercher une adresse, un identifiant RNB',
      );
      await search.fill('73 Av. de Paris');
      await page
        .locator('[class*="autocomplete_suggestions"] > div')
        .first()
        .click();

      await expect(search).toHaveValue(banFeatureSegur.properties.label);
      await expect(banner).toBeVisible();
      await expect(alertTitle).toBeVisible();
      expect(pageErrors).toEqual([]);
    });
  }
});
