import { expect } from '@playwright/test';
import { test } from '@/tests/fixtures';
import {
  buildingSegur,
  buildingToSplit,
  buildingValidatedBy,
  makeValidator,
} from '@/tests/fixtures/data/buildings';
import { DEFAULT_USERNAME } from '@/tests/fixtures/utils/auth-mock';

const BUILDING_ID = 'PG46YY6YWCX8';
const GET_PATH = `/buildings/${BUILDING_ID}/?from=site&withPlots=1`;
const PATCH_PATH = `/buildings/${BUILDING_ID}/?from=site`;

test.describe('Validation depuis l’édition', () => {
  test.setTimeout(60000);

  test('formulaire verrouillé tant qu’une validation existe', async ({
    browserName,
    editionPage,
    httpMocker,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Pas de support de WebGL2 sur Firefox headless',
    );

    // Bâtiment validé par un autre utilisateur (verrouille le formulaire).
    httpMocker.get(GET_PATH, buildingValidatedBy([makeValidator()]));

    await editionPage.goToBuilding(BUILDING_ID);
    await expect(editionPage.panel).toBeVisible();

    // Verrouillé : données en lecture seule (pas de champ de formulaire).
    await expect(
      editionPage.panel.getByRole('heading', { name: 'Statut du bâtiment' }),
    ).toBeVisible();
    await expect(editionPage.statusSelect).toHaveCount(0);
    // Le bouton de déverrouillage est présent.
    await expect(editionPage.unlockButton).toBeVisible();

    // Cliquer fait apparaître le formulaire d'édition.
    await editionPage.clickUnlock();
    await expect(editionPage.statusSelect).toBeVisible();
  });

  test('scission verrouillée tant qu’une validation existe', async ({
    browserName,
    editionPage,
    httpMocker,
    mapController,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Pas de support de WebGL2 sur Firefox headless',
    );

    // Bâtiment à scinder, validé par un autre utilisateur.
    httpMocker.get(
      `/buildings/${buildingToSplit.rnb_id}/?from=site&withPlots=1`,
      { ...buildingToSplit, validated_by: [makeValidator()] },
    );

    await editionPage.goToBuilding(buildingToSplit.rnb_id);
    const map = mapController('mainMap');
    await map.fitMapToBounds([2.421027, 48.844011, 2.428424, 48.84669]);
    await editionPage.startSplit();

    // Verrouillé : on est sur l'étape propre à la scission, pas sur
    // le panneau d'édition (lui aussi en lecture seule).
    await expect(
      editionPage.panel.getByRole('heading', {
        name: 'Étape 1 - Sélection du bâtiment',
      }),
    ).toBeVisible();
    await expect(editionPage.unlockButton).toBeVisible();

    // Un trait tracé avant le déverrouillage ne doit pas être pris en compte.
    await editionPage.drawCutLine(map, [
      [2.424, 48.8449],
      [2.424, 48.8456],
    ]);

    await editionPage.clickUnlock();
    await expect(
      editionPage.panel.getByRole('heading', {
        name: 'Étape 2 - Découpe du bâtiment',
      }),
    ).toBeVisible();
    await expect(
      editionPage.panel.getByText('Aucun trait tracé'),
    ).toBeVisible();

    // Le bandeau prévient que la validation va être supprimée.
    await expect(
      editionPage.panel.getByText(
        /Scinder ce bâtiment aura pour effet de supprimer la validation faite par/,
      ),
    ).toContainText('ctemoin');

    // Après déverrouillage, le tracé fonctionne.
    await editionPage.drawCutLine(map, [
      [2.424, 48.8449],
      [2.424, 48.8456],
    ]);
    await expect(editionPage.panel.getByText(/1 trait tracé/)).toBeVisible();
  });

  test('scission annulée : sa réponse tardive ne lève pas le verrou du bâtiment suivant', async ({
    browserName,
    page,
    editionPage,
    httpMocker,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Pas de support de WebGL2 sur Firefox headless',
    );

    const cancelled = buildingToSplit;
    const validated = { ...buildingSegur, validated_by: [makeValidator()] };
    httpMocker.get(
      `/buildings/${validated.rnb_id}/?from=site&withPlots=1`,
      validated,
    );

    // Premier appel : sélection du bâtiment. Second : scission, retenue.
    let calls = 0;
    let releaseSplitResponse = () => {};
    const splitResponseReleased = new Promise<void>((resolve) => {
      releaseSplitResponse = resolve;
    });
    await page.route(
      (url) => url.pathname.endsWith(`/buildings/${cancelled.rnb_id}/`),
      async (route) => {
        calls += 1;
        if (calls === 2) await splitResponseReleased;
        await route.fulfill({ json: cancelled });
      },
    );

    await editionPage.goToBuilding(cancelled.rnb_id);
    await editionPage.startSplit();
    await expect(editionPage.panel).toContainText(
      'Chargement de la géométrie du bâtiment',
    );
    // Au clavier : le badge de développement de Next peut couvrir le bouton.
    await editionPage.panel
      .getByRole('button', { name: 'Annuler', exact: true })
      .press('Enter');

    const search = page.getByPlaceholder(
      'Chercher une adresse, un identifiant RNB',
    );
    await search.fill(validated.rnb_id);
    await search.press('Enter');
    await expect(editionPage.panel).toContainText(validated.rnb_id);
    await editionPage.startSplit();
    const lockedStep = editionPage.panel.getByRole('heading', {
      name: 'Étape 1 - Sélection du bâtiment',
    });
    await expect(lockedStep).toBeVisible();
    await expect(editionPage.unlockButton).toBeVisible();

    const lateResponse = page.waitForResponse((response) =>
      response.url().includes(`/buildings/${cancelled.rnb_id}/`),
    );
    releaseSplitResponse();
    await (await lateResponse).finished();
    // Laisse au store le temps de traiter la réponse.
    await page.waitForTimeout(500);

    await expect(lockedStep).toBeVisible();
    await expect(editionPage.unlockButton).toBeVisible();
  });

  test('valider un bâtiment depuis l’édition', async ({
    browserName,
    editionPage,
    httpMocker,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Pas de support de WebGL2 sur Firefox headless',
    );

    // Bâtiment non validé + PATCH is_valid:true attendu lors du clic.
    httpMocker.get(GET_PATH, buildingValidatedBy([]));
    httpMocker.patch(PATCH_PATH, { status: 204 }, { is_valid: true });

    await editionPage.goToBuilding(BUILDING_ID);
    await expect(editionPage.panel).toBeVisible();
    await expect(editionPage.validateButton).toBeVisible();

    await editionPage.clickValidate();
    await expect(
      editionPage.toaster.getByText(/validation enregistrée/i),
    ).toBeVisible();
  });

  test('retirer sa validation depuis l’édition', async ({
    browserName,
    editionPage,
    httpMocker,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Pas de support de WebGL2 sur Firefox headless',
    );

    // Bâtiment validé par l'utilisateur courant + PATCH is_valid:false au clic.
    httpMocker.get(
      GET_PATH,
      buildingValidatedBy([makeValidator({ username: DEFAULT_USERNAME })]),
    );
    httpMocker.patch(PATCH_PATH, { status: 204 }, { is_valid: false });

    await editionPage.goToBuilding(BUILDING_ID);
    await expect(editionPage.panel).toBeVisible();
    await expect(editionPage.removeValidationButton).toBeVisible();

    await editionPage.clickRemoveValidation();
    await expect(
      editionPage.toaster.getByText(/validation retirée/i),
    ).toBeVisible();
  });
});
