// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accessibleDialog } from '../../src/ui/actions/accessibleDialog.js';
import ProfileEditorModal from '../../src/ui/modals/ProfileEditorModal.svelte';
import SocialDrawer from '../../src/ui/components/SocialDrawer.svelte';
import InboxDrawer from '../../src/ui/components/InboxDrawer.svelte';
import LobbyTopBar from '../../src/ui/components/LobbyTopBar.svelte';
import ClubView from '../../src/ui/components/ClubView.svelte';
import PlayerCardPopover from '../../src/ui/components/PlayerCardPopover.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { presenceStore } from '../../src/ui/state/PresenceStore.svelte.js';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';
import { playerCardStore } from '../../src/ui/state/playerCardStore.svelte.js';

describe('accessibleDialog Svelte 5 Action', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('moves focus to initialFocus selector, first focusable descendant, or container with tabindex="-1"', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Open';
    document.body.appendChild(trigger);
    trigger.focus();

    // 1. initialFocus selector
    const dialog1 = document.createElement('div');
    const btn1 = document.createElement('button');
    const input1 = document.createElement('input');
    input1.className = 'preferred-input';
    dialog1.append(btn1, input1);
    document.body.appendChild(dialog1);

    const action1 = accessibleDialog(dialog1, {
      modal: true,
      initialFocus: '.preferred-input',
      onClose: vi.fn()
    });
    expect(dialog1.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(input1);
    action1.destroy();
    expect(document.activeElement).toBe(trigger);

    // 2. First visible focusable descendant (skipping disabled & hidden)
    const dialog2 = document.createElement('div');
    const disabledBtn = document.createElement('button');
    disabledBtn.disabled = true;
    const hiddenBtn = document.createElement('button');
    hiddenBtn.style.display = 'none';
    const visibleBtn = document.createElement('button');
    dialog2.append(disabledBtn, hiddenBtn, visibleBtn);
    document.body.appendChild(dialog2);

    const action2 = accessibleDialog(dialog2, {
      modal: true,
      onClose: vi.fn()
    });
    expect(document.activeElement).toBe(visibleBtn);
    action2.destroy();
    expect(document.activeElement).toBe(trigger);

    // 3. Fallback to container itself when no focusables exist
    const dialog3 = document.createElement('div');
    dialog3.textContent = 'Empty dialog';
    document.body.appendChild(dialog3);

    const action3 = accessibleDialog(dialog3, {
      modal: true,
      onClose: vi.fn()
    });
    expect(dialog3.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(dialog3);
    action3.destroy();
    expect(document.activeElement).toBe(trigger);
  });

  it('traps Tab and Shift+Tab inside modal dialogs and wraps cleanly', () => {
    const dialog = document.createElement('div');
    const first = document.createElement('button');
    first.textContent = 'First';
    const middle = document.createElement('input');
    const last = document.createElement('button');
    last.textContent = 'Last';
    dialog.append(first, middle, last);
    document.body.appendChild(dialog);

    const action = accessibleDialog(dialog, { modal: true, onClose: vi.fn() });
    expect(document.activeElement).toBe(first);

    // Shift+Tab on first wraps to last
    const shiftTabEvt = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true
    });
    window.dispatchEvent(shiftTabEvt);
    expect(shiftTabEvt.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);

    // Tab on last wraps to first
    const tabEvt = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true
    });
    window.dispatchEvent(tabEvt);
    expect(tabEvt.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    action.destroy();
  });

  it('does not trap Tab when modal is false, but still dismisses on Escape and restores focus', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    const popover = document.createElement('div');
    const item = document.createElement('button');
    popover.appendChild(item);
    document.body.appendChild(popover);

    const onClose = vi.fn();
    const action = accessibleDialog(popover, { modal: false, onClose });
    expect(document.activeElement).toBe(item);

    const tabEvt = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true
    });
    window.dispatchEvent(tabEvt);
    expect(tabEvt.defaultPrevented).toBe(false);

    const escEvt = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true
    });
    window.dispatchEvent(escEvt);
    expect(escEvt.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);

    action.destroy();
    expect(document.activeElement).toBe(trigger);
  });

  it('handles nested LIFO Escape stacking and restores focus step-by-step', () => {
    const outerTrigger = document.createElement('button');
    document.body.appendChild(outerTrigger);
    outerTrigger.focus();

    const outerDialog = document.createElement('div');
    const innerTrigger = document.createElement('button');
    outerDialog.appendChild(innerTrigger);
    document.body.appendChild(outerDialog);

    const onCloseOuter = vi.fn();
    const outerAction = accessibleDialog(outerDialog, {
      modal: true,
      onClose: onCloseOuter
    });
    expect(document.activeElement).toBe(innerTrigger);

    const innerDialog = document.createElement('div');
    const innerBtn = document.createElement('button');
    innerDialog.appendChild(innerBtn);
    document.body.appendChild(innerDialog);

    const onCloseInner = vi.fn();
    const innerAction = accessibleDialog(innerDialog, {
      modal: true,
      onClose: onCloseInner
    });
    expect(document.activeElement).toBe(innerBtn);

    // First Escape closes only the topmost (inner) dialog
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    expect(onCloseInner).toHaveBeenCalledTimes(1);
    expect(onCloseOuter).not.toHaveBeenCalled();

    innerAction.destroy();
    expect(document.activeElement).toBe(innerTrigger);

    // Second Escape closes the outer dialog
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    expect(onCloseOuter).toHaveBeenCalledTimes(1);

    outerAction.destroy();
    expect(document.activeElement).toBe(outerTrigger);
  });

  it('invokes custom onKeyDown hook only on topmost dialog and respects restoreFocus: false', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    const onKeyDown = vi.fn();
    const dialog = document.createElement('div');
    const btn = document.createElement('button');
    dialog.appendChild(btn);
    document.body.appendChild(dialog);

    const action = accessibleDialog(dialog, {
      modal: true,
      restoreFocus: false,
      onClose: vi.fn(),
      onKeyDown
    });

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(onKeyDown).toHaveBeenCalledTimes(1);

    action.destroy();
    expect(document.activeElement).not.toBe(trigger);
  });
});

describe('Overlay Component Accessibility Integration', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    chatStore.resetForTests();
    playerCardStore.close();
    presenceStore.openDrawer(false);
    gameUI.openInboxDrawer(false);
    gameUI.closeProfileEditor();
    gameUI.clearModalStack();
    gameUI.pendingPasswordRoom = null;
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.isVerified = true;
    userProfile.id = 'acc-a11y-1';
    userProfile.username = 'A11yTester';
    userProfile.level = 10;
    userProfile.coins = 5000;
  });

  afterEach(() => {
    playerCardStore.close();
    presenceStore.openDrawer(false);
    gameUI.openInboxDrawer(false);
    gameUI.closeProfileEditor();
    gameUI.clearModalStack();
    gameUI.pendingPasswordRoom = null;
    vi.restoreAllMocks();
  });

  it('ProfileEditorModal places dialog semantics on .profile-editor-modal, keeps file input focusable via .sr-only, and dismisses on Escape', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    gameUI.openProfileEditor();
    const { container, unmount } = render(ProfileEditorModal);

    const modal = container.querySelector('.profile-editor-modal') as HTMLElement | null;
    expect(modal).not.toBeNull();
    expect(modal?.getAttribute('role')).toBe('dialog');
    expect(modal?.getAttribute('aria-modal')).toBe('true');

    const backdrop = container.querySelector('.profile-editor-backdrop') as HTMLElement | null;
    expect(backdrop?.getAttribute('role')).toBe('presentation');

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();
    expect(fileInput?.classList.contains('sr-only')).toBe(true);
    expect(fileInput?.disabled).toBe(false);
    fileInput?.focus();
    expect(document.activeElement).toBe(fileInput);

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(gameUI.isProfileEditorOpen).toBe(false);

    unmount();
    expect(document.activeElement).toBe(trigger);
  });

  it('SocialDrawer exposes dialog semantics, Spanish close label, and dismisses on Escape with focus restoration', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    presenceStore.openDrawer(true);
    const { container, unmount } = render(SocialDrawer);

    const drawer = container.querySelector('.social-drawer') as HTMLElement | null;
    expect(drawer).not.toBeNull();
    expect(drawer?.getAttribute('role')).toBe('dialog');
    expect(drawer?.getAttribute('aria-modal')).toBe('true');

    const closeBtn = container.querySelector('.sd-close') as HTMLButtonElement | null;
    expect(closeBtn?.getAttribute('aria-label')?.trim().length).toBeGreaterThan(0);
    expect(drawer?.contains(document.activeElement)).toBe(true);

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(presenceStore.isDrawerOpen).toBe(false);

    unmount();
    expect(document.activeElement).toBe(trigger);
  });

  it('LobbyTopBar exposes aria-haspopup="dialog" and updates aria-expanded for InboxDrawer', async () => {
    const { getByTestId, unmount } = render(LobbyTopBar, {
      props: { onGoCreateAccount: vi.fn() }
    });
    const inboxBtn = getByTestId('topbar-inbox-btn');
    expect(inboxBtn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(inboxBtn.getAttribute('aria-expanded')).toBe('false');
    expect(inboxBtn.getAttribute('aria-controls')).toBe('inbox-drawer-dialog');

    inboxBtn.focus();
    await fireEvent.click(inboxBtn);
    expect(gameUI.isInboxDrawerOpen).toBe(true);
    expect(inboxBtn.getAttribute('aria-expanded')).toBe('true');

    const { container: drawerContainer, unmount: unmountDrawer } = render(InboxDrawer, {
      props: { onGoCreateAccount: vi.fn() }
    });
    const drawer = drawerContainer.querySelector('#inbox-drawer-dialog') as HTMLElement | null;
    expect(drawer?.getAttribute('role')).toBe('dialog');
    expect(drawer?.getAttribute('aria-modal')).toBe('true');
    expect(drawer?.contains(document.activeElement)).toBe(true);

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(gameUI.isInboxDrawerOpen).toBe(false);

    unmountDrawer();
    expect(document.activeElement).toBe(inboxBtn);
    unmount();
  });

  it('ClubView Create Club modal focuses its first input and closes on Escape', async () => {
    const { container, unmount } = render(ClubView);

    const openBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /Fundar|Crear/i.test(b.textContent || '')
    );
    expect(openBtn).toBeDefined();
    openBtn!.focus();
    await fireEvent.click(openBtn!);

    const modal = container.querySelector('.create-club-modal') as HTMLElement | null;
    expect(modal).not.toBeNull();
    expect(modal?.getAttribute('role')).toBe('dialog');
    expect(modal?.getAttribute('aria-modal')).toBe('true');

    const firstInput = modal?.querySelector('input');
    expect(document.activeElement).toBe(firstInput);

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('.create-club-modal')).toBeNull();
    expect(document.activeElement).toBe(openBtn);

    unmount();
  });

  it('PlayerCardPopover uses non-modal accessibleDialog, moves focus inside, and closes on Escape', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    await playerCardStore.open(
      { accountId: null, playerId: 5, nickname: 'inv_FocusCheck', isGuest: true },
      { x: 150, y: 150 }
    );

    const { container, unmount } = render(PlayerCardPopover);
    const popover = container.querySelector('.player-card-popover') as HTMLElement | null;
    expect(popover).not.toBeNull();
    expect(popover?.getAttribute('role')).toBe('dialog');
    expect(popover?.contains(document.activeElement)).toBe(true);

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(playerCardStore.visible).toBe(false);

    unmount();
    expect(document.activeElement).toBe(trigger);
  });

  it('Lobby chat drawer and password modal expose dialog semantics, focus management, and Escape dismissal', async () => {
    gameUI.currentScreen = 'LOBBY';
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    chatStore.toggleMobileDrawer(true);
    const { container, unmount } = render(Lobby);

    const chatDrawer = container.querySelector('.chat-drawer') as HTMLElement | null;
    expect(chatDrawer).not.toBeNull();
    expect(chatDrawer?.getAttribute('role')).toBe('dialog');
    expect(chatDrawer?.getAttribute('aria-modal')).toBe('true');
    const chatCloseBtn = chatDrawer?.querySelector('button[aria-label="Cerrar chat"]');
    expect(chatCloseBtn).not.toBeNull();

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(chatStore.isMobileLobbyDrawerOpen).toBe(false);

    // Password modal
    gameUI.pendingPasswordRoom = {
      id: 'room-priv-1',
      name: 'Sala Secreta',
      playersCount: 2,
      maxPlayers: 6,
      ping: 25,
      stadium: 'mediano',
      isPrivate: true,
      roomType: 'casual',
      countryCode: 'ES'
    };
    gameUI.openModal('PASSWORD_PROMPT');
    await Promise.resolve();

    const pwdModal = container.querySelector('.password-modal-card') as HTMLElement | null;
    expect(pwdModal).not.toBeNull();
    expect(pwdModal?.getAttribute('role')).toBe('dialog');
    expect(pwdModal?.getAttribute('aria-modal')).toBe('true');
    expect(pwdModal?.getAttribute('aria-labelledby')).toBe('password-modal-title');
    const pwdInput = pwdModal?.querySelector('.modal-password-input');
    expect(document.activeElement).toBe(pwdInput);

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(gameUI.activeModal).not.toBe('PASSWORD_PROMPT');

    unmount();
  });
});
