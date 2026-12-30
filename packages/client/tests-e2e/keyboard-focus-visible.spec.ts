import { test, expect, type Locator, type Page } from '@playwright/test';

interface FocusIndicatorState {
  matchedFocusVisible: boolean;
  hasVisibleOutline: boolean;
  hasVisibleBoxShadow: boolean;
  outlineStyle: string;
  outlineWidth: string;
  outlineColor: string;
  boxShadow: string;
  tagName: string;
  className: string;
}

const COMPOSITE_WRAPPERS = [
  '.prefixed-input-row',
  '.rule-select-box',
  '.number-input-wrap',
  '.extrap-stepper-group'
].join(', ');

async function inspectFocusIndicator(target: Locator): Promise<FocusIndicatorState> {
  return target.evaluate((el, compositeSelector) => {
    const isTransparent = (color: string): boolean => {
      const normalized = color.replace(/\s+/g, '').toLowerCase();
      return (
        normalized === 'transparent' ||
        normalized === 'rgba(0,0,0,0)' ||
        (normalized.startsWith('rgba(') && normalized.endsWith(',0)'))
      );
    };

    const hasOutline = (style: CSSStyleDeclaration): boolean => {
      const width = Number.parseFloat(style.outlineWidth || '0');
      return style.outlineStyle !== 'none' && width > 0 && !isTransparent(style.outlineColor);
    };

    const hasBoxShadow = (style: CSSStyleDeclaration): boolean =>
      Boolean(style.boxShadow && style.boxShadow !== 'none');

    const ownStyle = window.getComputedStyle(el);
    let effectiveEl: Element = el;
    let effectiveStyle = ownStyle;

    if (!hasOutline(ownStyle)) {
      const wrapper = el.closest(compositeSelector);
      if (wrapper) {
        const wrapperStyle = window.getComputedStyle(wrapper);
        if (hasOutline(wrapperStyle) || hasBoxShadow(wrapperStyle)) {
          effectiveEl = wrapper;
          effectiveStyle = wrapperStyle;
        }
      }
    }

    return {
      matchedFocusVisible: el.matches(':focus-visible'),
      hasVisibleOutline: hasOutline(effectiveStyle),
      hasVisibleBoxShadow: hasBoxShadow(effectiveStyle),
      outlineStyle: effectiveStyle.outlineStyle,
      outlineWidth: effectiveStyle.outlineWidth,
      outlineColor: effectiveStyle.outlineColor,
      boxShadow: effectiveStyle.boxShadow,
      tagName: effectiveEl.tagName.toLowerCase(),
      className: typeof effectiveEl.className === 'string' ? effectiveEl.className : ''
    };
  }, COMPOSITE_WRAPPERS);
}

async function dismissIntroIfPresent(page: Page): Promise<void> {
  const intro = page.locator('.intro-overlay');
  if (await intro.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await page.keyboard.press('Escape');
    await expect(intro).toBeHidden({ timeout: 5_000 });
    await page.waitForTimeout(350);
  }
}

async function focusViaKeyboard(page: Page, locator: Locator): Promise<FocusIndicatorState> {
  await locator.scrollIntoViewIfNeeded();
  // Trigger keyboard modality before moving focus so :focus-visible activates consistently
  await page.keyboard.press('Tab');
  await locator.focus();
  return inspectFocusIndicator(locator);
}

test.describe('Keyboard :focus-visible indicators and shared CSS tokens', () => {
  test('defines shared :root focus tokens and renders crisp rings on /play Gatekeeper without pointer clutter', async ({
    page
  }) => {
    await page.goto('/play');
    await dismissIntroIfPresent(page);
    await expect(page.locator('.gatekeeper-root')).toBeVisible({ timeout: 15_000 });

    const tokens = await page.evaluate(() => {
      const rootStyle = window.getComputedStyle(document.documentElement);
      return {
        color: rootStyle.getPropertyValue('--focus-ring-color').trim().toLowerCase(),
        guest: rootStyle.getPropertyValue('--focus-ring-guest').trim().toLowerCase(),
        inner: rootStyle.getPropertyValue('--focus-ring-inner').trim().toLowerCase(),
        width: rootStyle.getPropertyValue('--focus-ring-width').trim(),
        offset: rootStyle.getPropertyValue('--focus-ring-offset').trim()
      };
    });

    expect(tokens).toEqual({
      color: '#00e5ff',
      guest: '#ffd700',
      inner: '#050811',
      width: '2px',
      offset: '2px'
    });

    // Pointer click on a mode button should not leave a persistent :focus-visible ring
    const modeTabBtn = page.locator('.gatekeeper-root .mode-tab-btn').first();
    if (await modeTabBtn.isVisible().catch(() => false)) {
      await modeTabBtn.click();
      const afterClick = await inspectFocusIndicator(modeTabBtn);
      expect(afterClick.matchedFocusVisible).toBe(false);
    }

    // Keyboard focus on Gatekeeper prefixed guest nickname input frames .prefixed-input-row
    const guestInput = page.locator('.gatekeeper-root .prefixed-input').first();
    const guestFocus = await focusViaKeyboard(page, guestInput);
    expect(guestFocus.matchedFocusVisible).toBe(true);
    expect(guestFocus.hasVisibleOutline).toBe(true);
    expect(guestFocus.hasVisibleBoxShadow).toBe(true);
    if (process.env.CAPTURE_FOCUS_SCREENSHOTS === '1') {
      await page.screenshot({ path: '/tmp/focus-gatekeeper-guest-input.png' });
    }

    // Keyboard focus on avatar text input
    const avatarInput = page.locator('.gatekeeper-root .avatar-text-input').first();
    if (await avatarInput.isVisible().catch(() => false)) {
      const avatarFocus = await focusViaKeyboard(page, avatarInput);
      expect(avatarFocus.matchedFocusVisible).toBe(true);
      expect(avatarFocus.hasVisibleOutline).toBe(true);
      expect(avatarFocus.hasVisibleBoxShadow).toBe(true);
    }

    // Keyboard focus on primary guest CTA button
    const guestPlayBtn = page.locator('.guest-play-btn');
    const ctaFocus = await focusViaKeyboard(page, guestPlayBtn);
    expect(ctaFocus.matchedFocusVisible).toBe(true);
    expect(ctaFocus.hasVisibleOutline).toBe(true);
    expect(ctaFocus.hasVisibleBoxShadow).toBe(true);

    // Tabbing across Gatekeeper interactive controls never lands on a zero-indicator element
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      const active = page.locator(':focus');
      if ((await active.count()) > 0 && (await active.isVisible().catch(() => false))) {
        const state = await inspectFocusIndicator(active);
        expect(
          state.hasVisibleOutline || state.hasVisibleBoxShadow,
          `Expected visible focus indicator on <${state.tagName} class="${state.className}">`
        ).toBe(true);
      }
    }
  });

  test('maintains visible keyboard focus rings across Lobby, Room Creator, and Settings modal', async ({
    page
  }) => {
    await page.goto('/play');
    await dismissIntroIfPresent(page);
    await expect(page.locator('.gatekeeper-root')).toBeVisible({ timeout: 15_000 });

    await page.locator('.guest-play-btn').click();
    await expect(page.getByTestId('topbar-settings-btn')).toBeVisible({ timeout: 15_000 });

    // Lobby bottom dock tab: pointer click should not trigger :focus-visible, keyboard focus should
    const dockTab = page.locator('.dock-tab').first();
    if (await dockTab.isVisible().catch(() => false)) {
      await dockTab.click();
      const clickState = await inspectFocusIndicator(dockTab);
      expect(clickState.matchedFocusVisible).toBe(false);

      const kbState = await focusViaKeyboard(page, dockTab);
      expect(kbState.matchedFocusVisible).toBe(true);
      expect(kbState.hasVisibleOutline).toBe(true);
    }

    // Open Settings modal and check sliders, tooltips, and extrapolation number input
    await page.getByTestId('topbar-settings-btn').click();
    const settingsModal = page.getByRole('dialog');
    await expect(settingsModal).toBeVisible();

    const soundTab = settingsModal.getByRole('button', { name: /^(Audio|Sonido)/i }).first();
    await soundTab.click();
    const soundTabClickState = await inspectFocusIndicator(soundTab);
    expect(soundTabClickState.matchedFocusVisible).toBe(false);

    const slider = settingsModal.locator('.custom-slider').first();
    await expect(slider).toBeVisible();
    const sliderFocus = await focusViaKeyboard(page, slider);
    expect(sliderFocus.matchedFocusVisible).toBe(true);
    expect(sliderFocus.hasVisibleOutline).toBe(true);
    expect(sliderFocus.hasVisibleBoxShadow).toBe(true);
    if (process.env.CAPTURE_FOCUS_SCREENSHOTS === '1') {
      await page.screenshot({ path: '/tmp/focus-settings-slider.png' });
    }

    // Switch to Video tab to verify .info-tooltip-wrapper and .extrap-number-input
    await settingsModal
      .getByRole('button', { name: /^(Video|Video y gráficos)/i })
      .first()
      .click();

    const tooltip = settingsModal.locator('.info-tooltip-wrapper').first();
    if (await tooltip.isVisible().catch(() => false)) {
      const tooltipFocus = await focusViaKeyboard(page, tooltip);
      expect(tooltipFocus.matchedFocusVisible).toBe(true);
      expect(tooltipFocus.hasVisibleOutline).toBe(true);
    }

    const extrapInput = settingsModal.locator('.extrap-number-input').first();
    if (await extrapInput.isVisible().catch(() => false)) {
      if (await extrapInput.isDisabled().catch(() => false)) {
        const autoExtrapToggle = settingsModal
          .locator('input[type="checkbox"]')
          .filter({ has: page.locator('..') })
          .last();
        if (await autoExtrapToggle.isVisible().catch(() => false)) {
          await autoExtrapToggle.uncheck({ force: true }).catch(() => {});
        }
      }
      if (await extrapInput.isEnabled().catch(() => false)) {
        const extrapFocus = await focusViaKeyboard(page, extrapInput);
        expect(extrapFocus.matchedFocusVisible).toBe(true);
        expect(extrapFocus.hasVisibleOutline).toBe(true);
        expect(extrapFocus.hasVisibleBoxShadow).toBe(true);
      }
    }

    await page.keyboard.press('Escape');
    await expect(settingsModal).toBeHidden({ timeout: 5_000 });

    // Return to Play dock tab so the room list toolbar (.create-room-btn) is visible
    const playTab = page.getByRole('tab', { name: /^(Play|Jugar)/i }).first();
    if (await playTab.isVisible().catch(() => false)) {
      await playTab.click();
    }

    // Open Room Creator and verify .styled-input, .rule-select (.rule-select-box), and .launch-btn
    const createRoomBtn = page.locator('.create-room-btn').first();
    await expect(createRoomBtn).toBeVisible();
    await createRoomBtn.click();
    await expect(page.getByTestId('btn-launch-create-room')).toBeVisible({ timeout: 10_000 });

    const roomNameInput = page.locator('.styled-input').first();
    const roomNameFocus = await focusViaKeyboard(page, roomNameInput);
    expect(roomNameFocus.matchedFocusVisible).toBe(true);
    expect(roomNameFocus.hasVisibleOutline).toBe(true);
    expect(roomNameFocus.hasVisibleBoxShadow).toBe(true);

    // Open "Más ajustes de sala" modal to verify .rule-select (.rule-select-box)
    await page.getByTestId('btn-room-advanced-modal').click();
    const advModal = page.getByTestId('room-advanced-modal');
    await expect(advModal).toBeVisible();

    const ruleSelect = advModal.locator('.rule-select').first();
    const ruleSelectFocus = await focusViaKeyboard(page, ruleSelect);
    expect(ruleSelectFocus.matchedFocusVisible).toBe(true);
    expect(ruleSelectFocus.hasVisibleOutline).toBe(true);
    expect(ruleSelectFocus.hasVisibleBoxShadow).toBe(true);
    if (process.env.CAPTURE_FOCUS_SCREENSHOTS === '1') {
      await page.screenshot({ path: '/tmp/focus-room-creator-select.png' });
    }

    await page.keyboard.press('Escape');
    if (await advModal.isVisible().catch(() => false)) {
      await advModal.locator('button').first().click();
    }
    await expect(advModal).toBeHidden({ timeout: 5_000 });

    const launchBtn = page.getByTestId('btn-launch-create-room');
    const launchFocus = await focusViaKeyboard(page, launchBtn);
    expect(launchFocus.matchedFocusVisible).toBe(true);
    expect(launchFocus.hasVisibleOutline).toBe(true);
    expect(launchFocus.hasVisibleBoxShadow).toBe(true);
  });
});
