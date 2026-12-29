import { test, expect } from '@playwright/test';

test.describe('Landing, Legal, Delete Account, and /play Routing', () => {
  test('renders landing page at / and navigates to /play via hero CTA', async ({ page }) => {
    await page.goto('/');

    // Landing page hero & primary play CTA should be visible
    await expect(page.locator('a[href="/play"]').first()).toBeVisible();
    await expect(page.locator('body')).toContainText(/LegacyX/i);

    // Navigate to /play through the landing CTA
    await page.locator('a[href="/play"]').first().click();
    await expect(page).toHaveURL(/\/play/);

    // Dismiss intro overlay if shown on initial /play boot
    await page.keyboard.press('Escape');
    await expect(page.locator('.gatekeeper-root')).toBeVisible({ timeout: 15_000 });
  });

  test('renders /legal, /legal/privacy, and /legal/terms routes cleanly', async ({ page }) => {
    await page.goto('/legal/privacy');
    await expect(page.locator('body')).toContainText(/Privacidad|Privacy/i);

    await page.goto('/legal/terms');
    await expect(page.locator('body')).toContainText(/Términos|Terms|Condiciones/i);

    await page.goto('/legal');
    await expect(page.locator('body')).toContainText(/Privacidad|Términos|Legal/i);
  });

  test('renders /delete-account with the Google login CTA', async ({ page }) => {
    await page.goto('/delete-account');
    await expect(page.getByTestId('delete-google-login-btn')).toBeVisible({ timeout: 10_000 });
  });
});
