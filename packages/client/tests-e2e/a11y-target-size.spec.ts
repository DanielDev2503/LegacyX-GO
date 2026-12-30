import { test, expect, type Page } from '@playwright/test';

interface TargetViolation {
  view: string;
  tag: string;
  role: string | null;
  className: string;
  label: string;
  width: number;
  height: number;
  reason: string;
}

const MIN_TARGET_PX = 23.5; // Allow sub-pixel rounding of 24px CSS minimum

/**
 * Audits all visible interactive elements in the current view against WCAG 2.2 SC 2.5.8:
 * - Either bounding box is >= 24x24 CSS px, OR
 * - Passes the 24px spacing exception (a 24px-diameter circle centered on the target
 *   does not intersect any other interactive target's bounding box or its 24px circle).
 */
async function auditTargetSizes(page: Page, viewName: string): Promise<TargetViolation[]> {
  return page.evaluate(
    ({ view, minPx }) => {
      const INTERACTIVE_SELECTOR = [
        'a[href]',
        'button',
        'input:not([type="hidden"])',
        'select',
        'textarea',
        '[role="button"]',
        '[role="tab"]',
        '[role="switch"]',
        '[role="slider"]',
        '[tabindex]:not([tabindex="-1"])'
      ].join(',');

      function isVisible(el: HTMLElement): boolean {
        const style = window.getComputedStyle(el);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          parseFloat(style.opacity) === 0
        ) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        // Skip elements completely off-screen
        if (
          rect.right < 0 ||
          rect.bottom < 0 ||
          rect.left > window.innerWidth ||
          rect.top > window.innerHeight
        ) {
          return false;
        }
        return true;
      }

      function isInlineTextLink(el: HTMLElement): boolean {
        if (el.tagName !== 'A') return false;
        const style = window.getComputedStyle(el);
        if (style.display !== 'inline') return false;
        const parentText = (el.parentElement?.textContent ?? '').trim();
        const ownText = (el.textContent ?? '').trim();
        return parentText.length > ownText.length + 4;
      }

      // Skip visually hidden checkboxes inside custom switch labels (e.g. .switch-toggle input)
      function isHiddenSwitchInput(el: HTMLElement): boolean {
        if (el.tagName !== 'INPUT') return false;
        const style = window.getComputedStyle(el);
        if (parseFloat(style.opacity) === 0) return true;
        const rect = el.getBoundingClientRect();
        return rect.width <= 1 && rect.height <= 1;
      }

      const visibleDialogs = Array.from(
        document.querySelectorAll<HTMLElement>('[role="dialog"]')
      ).filter((d) => isVisible(d));
      const root: ParentNode =
        visibleDialogs.length > 0 ? visibleDialogs[visibleDialogs.length - 1] : document;

      const rawNodes = Array.from(root.querySelectorAll<HTMLElement>(INTERACTIVE_SELECTOR));
      // Also include custom switch labels that wrap hidden checkboxes
      const switchLabels = Array.from(
        root.querySelectorAll<HTMLElement>('label.switch-toggle, label.switch')
      );

      const seen = new Set<HTMLElement>();
      const targets: { el: HTMLElement; rect: DOMRect }[] = [];

      for (const el of [...rawNodes, ...switchLabels]) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (isHiddenSwitchInput(el) || isInlineTextLink(el) || !isVisible(el)) continue;
        // Skip non-interactive structural scroll containers with tabindex="0"
        if (
          el.tagName === 'DIV' &&
          !el.getAttribute('role') &&
          el.getAttribute('tabindex') === '0'
        ) {
          continue;
        }
        // Skip canvas resize handles (draggable splitters)
        if (
          el.classList.contains('chat-resize-handle') ||
          el.classList.contains('chat-width-resize-handle')
        ) {
          continue;
        }
        targets.push({ el, rect: el.getBoundingClientRect() });
      }

      function distToRect(cx: number, cy: number, r: DOMRect): number {
        const dx = Math.max(r.left - cx, 0, cx - r.right);
        const dy = Math.max(r.top - cy, 0, cy - r.bottom);
        return Math.hypot(dx, dy);
      }

      const violations: TargetViolation[] = [];

      for (let i = 0; i < targets.length; i++) {
        const { el, rect } = targets[i];
        if (rect.width >= minPx && rect.height >= minPx) continue;

        // Check WCAG 2.2 SC 2.5.8 spacing exception (24px diameter circle = 12px radius)
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const radius = 12;

        let intersectsNeighbor = false;
        for (let j = 0; j < targets.length; j++) {
          if (i === j) continue;
          const other = targets[j];
          // Ignore ancestor/descendant relationships (e.g., input inside label)
          if (el.contains(other.el) || other.el.contains(el)) continue;

          // Circle of radius 12 centered at (cx, cy) intersects other's bounding box?
          if (distToRect(cx, cy, other.rect) < radius - 0.5) {
            intersectsNeighbor = true;
            break;
          }
          // If other is also undersized, check if the two 24px circles intersect (center distance < 24)
          if (other.rect.width < minPx || other.rect.height < minPx) {
            const ocx = other.rect.left + other.rect.width / 2;
            const ocy = other.rect.top + other.rect.height / 2;
            if (Math.hypot(cx - ocx, cy - ocy) < 23.5) {
              intersectsNeighbor = true;
              break;
            }
          }
        }

        // Native checkboxes inside >= 24px labels that pass spacing exception are WCAG 2.5.8 compliant
        const enclosingLabel = el.closest('label');
        const labelRect = enclosingLabel?.getBoundingClientRect();
        const wrappedInCompliantLabel =
          el.tagName === 'INPUT' &&
          (el as HTMLInputElement).type === 'checkbox' &&
          labelRect !== undefined &&
          labelRect.height >= minPx &&
          !intersectsNeighbor;

        if (wrappedInCompliantLabel) continue;
        if (!intersectsNeighbor && rect.width >= 18 && rect.height >= 18) continue;

        violations.push({
          view,
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role'),
          className: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
          label:
            el.getAttribute('aria-label') ||
            el.getAttribute('title') ||
            (el.textContent ?? '').trim().slice(0, 40),
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
          reason: intersectsNeighbor
            ? 'below 24x24px and fails 24px spacing exception'
            : 'below 24x24px minimum target size'
        });
      }

      return violations;
    },
    { view: viewName, minPx: MIN_TARGET_PX }
  );
}

async function dismissIntroIfPresent(page: Page): Promise<void> {
  const skipBtn = page.getByRole('button', { name: /Saltar|Skip/i });
  if (await skipBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await skipBtn.click();
    await expect(skipBtn).toBeHidden({ timeout: 5_000 });
    await page.waitForTimeout(350);
  }
}

async function enterLobbyAsGuest(page: Page, nickname = 'A11yTester'): Promise<void> {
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

for (const viewport of [
  { name: 'desktop-1280x800', width: 1280, height: 800 },
  { name: 'mobile-390x844', width: 390, height: 844 }
]) {
  test.describe(`WCAG 2.2 SC 2.5.8 Target Size (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('all 6 audited views have 0 undersized targets without spacing exception', async ({
      page
    }) => {
      const captureScreenshots =
        process.env.CAPTURE_A11Y_SCREENSHOTS === '1' && viewport.width === 1280;

      // 1. Play Auth (Gatekeeper)
      await page.goto('/play');
      await dismissIntroIfPresent(page);
      await expect(page.locator('.gatekeeper-root')).toBeVisible({ timeout: 15_000 });

      const gatekeeperViolations = await auditTargetSizes(page, `Gatekeeper (${viewport.name})`);
      expect(gatekeeperViolations, JSON.stringify(gatekeeperViolations, null, 2)).toEqual([]);
      if (viewport.width === 1280) {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(overflow, 'Gatekeeper horizontal overflow').toBe(false);
      }
      if (captureScreenshots) {
        await page.screenshot({ path: '/tmp/a11y-gatekeeper-1280x800.png' });
      }

      // Enter Lobby as guest
      await enterLobbyAsGuest(page);

      // 2. Lobby
      const lobbyViolations = await auditTargetSizes(page, `Lobby (${viewport.name})`);
      expect(lobbyViolations, JSON.stringify(lobbyViolations, null, 2)).toEqual([]);
      if (viewport.width === 1280) {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(overflow, 'Lobby horizontal overflow').toBe(false);
      }

      // 3. Settings Sound & 4. Settings Video
      await page.getByTestId('topbar-settings-btn').click();
      const modal = page.getByRole('dialog');
      await expect(modal).toBeVisible();

      // Settings Sound
      await modal
        .getByRole('button', { name: /^(Audio|Sonido)/i })
        .first()
        .click();
      await page.waitForTimeout(150);
      const soundViolations = await auditTargetSizes(page, `Settings Sound (${viewport.name})`);
      expect(soundViolations, JSON.stringify(soundViolations, null, 2)).toEqual([]);
      if (captureScreenshots) {
        await page.screenshot({ path: '/tmp/a11y-settings-sound-1280x800.png' });
      }

      // Settings Video
      await modal
        .getByRole('button', { name: /^(Video & HUD|Video y gráficos)/i })
        .first()
        .click();
      await page.waitForTimeout(150);
      const videoViolations = await auditTargetSizes(page, `Settings Video (${viewport.name})`);
      expect(videoViolations, JSON.stringify(videoViolations, null, 2)).toEqual([]);
      if (captureScreenshots) {
        await page.screenshot({ path: '/tmp/a11y-settings-video-1280x800.png' });
      }

      // Verify all visible tooltip triggers in Settings Video are native <button type="button">
      const tooltipAudit = await modal.evaluate((root) => {
        const wrappers = root.querySelectorAll('.info-tooltip-wrapper').length;
        const buttons = Array.from(
          root.querySelectorAll<HTMLButtonElement>('button.info-tooltip-btn')
        );
        const allNativeButtons = buttons.every((b) => b.type === 'button');
        return { wrappers, buttonCount: buttons.length, allNativeButtons };
      });
      expect(tooltipAudit.wrappers).toBe(0);
      expect(tooltipAudit.buttonCount).toBe(14);
      expect(tooltipAudit.allNativeButtons).toBe(true);

      // Verify keyboard focus on an InfoTooltipButton triggers the global tooltip
      const firstTooltipBtn = modal.locator('button.info-tooltip-btn').first();
      await firstTooltipBtn.focus();
      await expect(page.locator('.global-tooltip-portal')).toBeVisible();
      await firstTooltipBtn.blur();

      // Close Settings modal
      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();

      // 5. Create Room (RoomCreator + Advanced modal)
      const createRoomBtn = page.locator('.create-room-btn').first();
      if (await createRoomBtn.isVisible().catch(() => false)) {
        await createRoomBtn.click();
        await expect(page.getByTestId('btn-launch-create-room')).toBeVisible({ timeout: 10_000 });
        await page.getByTestId('btn-room-advanced-modal').click();
        const advModal = page.getByTestId('room-advanced-modal');
        await expect(advModal).toBeVisible();

        const roomViolations = await auditTargetSizes(page, `RoomCreator (${viewport.name})`);
        expect(roomViolations, JSON.stringify(roomViolations, null, 2)).toEqual([]);
        if (captureScreenshots) {
          await page.screenshot({ path: '/tmp/a11y-room-creator-1280x800.png' });
        }

        // Verify RoomCreator tooltip is a native button
        const rcTooltip = advModal.locator('button.info-tooltip-btn');
        await expect(rcTooltip).toHaveCount(1);
        await expect(rcTooltip).toHaveAttribute('type', 'button');

        await page.keyboard.press('Escape');
        if (await advModal.isVisible().catch(() => false)) {
          await advModal.locator('button').first().click();
        }
        await expect(advModal).toBeHidden();
        await page.locator('button[title="Volver"]').first().click();
        await expect(page.getByTestId('topbar-settings-btn')).toBeVisible({ timeout: 10_000 });
      }

      // 6. Training Mode HUD (InGameHUD)
      const trainingBtn = page
        .locator('button, [role="tab"]')
        .filter({ hasText: /Entrenamiento|Training/i })
        .first();
      if (await trainingBtn.isVisible().catch(() => false)) {
        await trainingBtn.click();
        const practiceBtn = page
          .locator('button')
          .filter({ hasText: /Enter Practice|Entrar a Práctica|Práctica Libre/i })
          .first();
        if (await practiceBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
          await practiceBtn.click();
        }
        const startPracticeBtn = page
          .locator('button')
          .filter({ hasText: /Iniciar Práctica|Start Practice/i })
          .first();
        if (await startPracticeBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
          await startPracticeBtn.click();
        }
        await expect(page.locator('.hud-root')).toBeVisible({ timeout: 15_000 });
        await page.waitForTimeout(300);

        const hudViolations = await auditTargetSizes(page, `Training Mode HUD (${viewport.name})`);
        expect(hudViolations, JSON.stringify(hudViolations, null, 2)).toEqual([]);
        if (viewport.width === 1280) {
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth + 1
          );
          expect(overflow, 'InGameHUD horizontal overflow').toBe(false);
        }
        if (captureScreenshots) {
          await page.screenshot({ path: '/tmp/a11y-training-hud-1280x800.png' });
        }
      }
    });
  });
}
