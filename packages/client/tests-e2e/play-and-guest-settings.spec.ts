import { test, expect, type Page } from '@playwright/test';

async function bootPlayAsGuest(page: Page, nickname = 'PlaywrightGuest'): Promise<void> {
  await page.goto('/play');

  // Dismiss intro video overlay if present and wait past its 280ms ghost-click guard
  const intro = page.locator('.intro-overlay');
  if (await intro.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await page.keyboard.press('Escape');
    await expect(intro).toBeHidden({ timeout: 5_000 });
    await page.waitForTimeout(350);
  }

  await expect(page.locator('.gatekeeper-root')).toBeVisible({ timeout: 15_000 });

  const guestInput = page.locator('#guest-name-input');
  if (await guestInput.isVisible().catch(() => false)) {
    await guestInput.fill(nickname);
  }

  const enterBtn = page.locator('.guest-play-btn');
  await expect(enterBtn).toBeEnabled();
  await enterBtn.click();

  await expect(page.getByTestId('topbar-settings-btn')).toBeVisible({ timeout: 15_000 });
}

test.describe('/play Boot & Guest Settings Locks', () => {
  test('enters Lobby as guest and enforces guest lock banners on restricted Settings tabs', async ({
    page
  }) => {
    await bootPlayAsGuest(page, 'GuestTester');

    // Open Settings modal from the Lobby top bar
    await page.getByTestId('topbar-settings-btn').click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    // Open tabs accessible to guests: Controles, Sonido, Video y gráficos
    for (const openTab of [/^Controles/i, /^Sonido/i, /^Video y gráficos/i]) {
      await modal.getByRole('button', { name: openTab }).first().click();
      await expect(modal).not.toContainText('Exclusivo para cuentas registradas');
    }

    // Guest-locked tabs must display the lock banner and login/register CTA
    for (const lockedTab of [
      /^Personalización visual/i,
      /^Equipaciones/i,
      /^Avatar y emotes/i,
      /^Cuenta/i
    ]) {
      await modal.getByRole('button', { name: lockedTab }).first().click();
      await expect(modal).toContainText('Exclusivo para cuentas registradas');
      await expect(modal).toContainText('Iniciar sesión / Crear cuenta');
    }
  });
});
