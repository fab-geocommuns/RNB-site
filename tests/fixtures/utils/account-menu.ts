import { expect, type Page } from '@playwright/test';

// The header holds two copies of the menu: a role matches the visible one only
export const accountMenu = (page: Page) =>
  page.getByRole('navigation', { name: 'Mon compte' });

/** Tries again: a click made before the DSFR script starts is lost. */
export const openAccountMenu = async (page: Page) => {
  const button = page.getByRole('button', { name: 'Mon compte', exact: true });
  await expect(async () => {
    if ((await button.getAttribute('aria-expanded')) !== 'true') {
      await button.click();
    }
    await expect(
      page.getByRole('button', { name: 'Se déconnecter' }),
    ).toBeVisible({ timeout: 1000 });
  }).toPass();
};
