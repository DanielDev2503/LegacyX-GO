import { test, expect } from '@playwright/test';

test.describe('Room Creation Flow', () => {
  test('opens Room Creator from Lobby, edits room name, toggles advanced settings modal, and returns to Lobby', async ({
    page
  }) => {
    await page.goto('/play');

    // Dismiss intro overlay if shown and wait past its 280ms ghost-click guard
    const intro = page.locator('.intro-overlay');
    if (await intro.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await page.keyboard.press('Escape');
      await expect(intro).toBeHidden({ timeout: 5_000 });
      await page.waitForTimeout(350);
    }

    await expect(page.locator('.gatekeeper-root')).toBeVisible({ timeout: 15_000 });
    await page.locator('.guest-play-btn').click();
    await expect(page.getByTestId('topbar-settings-btn')).toBeVisible({ timeout: 15_000 });

    // Open Room Creator from the Lobby toolbar
    const createRoomBtn = page.locator('.create-room-btn').first();
    await expect(createRoomBtn).toBeVisible();
    await createRoomBtn.click();

    // Verify Room Creator controls are rendered
    const launchBtn = page.getByTestId('btn-launch-create-room');
    await expect(launchBtn).toBeVisible({ timeout: 10_000 });

    // Edit room name input
    const nameInput = page.locator('input[maxlength="50"]').first();
    await expect(nameInput).toBeVisible();
    await nameInput.fill('Sala E2E Playwright');
    await expect(nameInput).toHaveValue('Sala E2E Playwright');

    // Open and close "Más ajustes de sala" modal
    await page.getByTestId('btn-room-advanced-modal').click();
    const advModal = page.getByTestId('room-advanced-modal');
    await expect(advModal).toBeVisible();
    await expect(advModal).toContainText('Más ajustes de sala');

    // Close advanced modal via Escape or close button
    await page.keyboard.press('Escape');
    if (await advModal.isVisible().catch(() => false)) {
      await advModal.locator('button').first().click();
    }
    await expect(advModal).toBeHidden();

    // Return to Lobby via the Volver button
    await page.locator('button[title="Volver"]').first().click();
    await expect(page.getByTestId('topbar-settings-btn')).toBeVisible({ timeout: 10_000 });
  });
});
