// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/svelte';
import { handleSeparatorKeydown } from '../../src/ui/utils/keyboardWidgets.js';
import LobbyReplaysView from '../../src/ui/components/LobbyReplaysView.svelte';
import ProfileEditorModal from '../../src/ui/modals/ProfileEditorModal.svelte';
import ReplayAuthGate from '../../src/ui/modals/ReplayAuthGate.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { chatStore } from '../../src/ui/state/ChatStore.svelte.js';

describe('keyboardWidgets.handleSeparatorKeydown', () => {
  it('supports ArrowLeft, ArrowRight, Shift steps, Home, and End with clamping', () => {
    const onChange = vi.fn();
    const makeKeyEvent = (key: string, shiftKey = false) =>
      new KeyboardEvent('keydown', { key, shiftKey, cancelable: true });

    const leftEv = makeKeyEvent('ArrowLeft');
    expect(
      handleSeparatorKeydown(leftEv, {
        value: 420,
        min: 340,
        max: 640,
        invertHorizontal: true,
        onChange
      })
    ).toBe(true);
    expect(leftEv.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(436);

    const shiftLeftEv = makeKeyEvent('ArrowLeft', true);
    handleSeparatorKeydown(shiftLeftEv, {
      value: 420,
      min: 340,
      max: 640,
      invertHorizontal: true,
      onChange
    });
    expect(onChange).toHaveBeenLastCalledWith(468);

    const rightEv = makeKeyEvent('ArrowRight');
    handleSeparatorKeydown(rightEv, {
      value: 420,
      min: 340,
      max: 640,
      invertHorizontal: true,
      onChange
    });
    expect(onChange).toHaveBeenLastCalledWith(404);

    const homeEv = makeKeyEvent('Home');
    handleSeparatorKeydown(homeEv, {
      value: 420,
      min: 340,
      max: 640,
      invertHorizontal: true,
      onChange
    });
    expect(onChange).toHaveBeenLastCalledWith(340);

    const endEv = makeKeyEvent('End');
    handleSeparatorKeydown(endEv, {
      value: 420,
      min: 340,
      max: 640,
      invertHorizontal: true,
      onChange
    });
    expect(onChange).toHaveBeenLastCalledWith(640);

    const ignoredEv = makeKeyEvent('Tab');
    expect(
      handleSeparatorKeydown(ignoredEv, {
        value: 420,
        min: 340,
        max: 640,
        invertHorizontal: true,
        onChange
      })
    ).toBe(false);
    expect(ignoredEv.defaultPrevented).toBe(false);
  });
});

describe('AccessibleFileTrigger migrations', () => {
  beforeEach(() => {
    userProfile.isGuest = true;
    userProfile.isAuthenticated = false;
    userProfile.isVerified = false;
    userProfile.level = 1;
    userProfile.prestige = 0;
    userProfile.avatarUpdatedAt = null;
    userProfile.userReplays = [];
    userProfile.isLoadingReplays = false;
  });

  it('keeps both .webm file pickers in LobbyReplaysView focusable without display: none', () => {
    const { getByTestId } = render(LobbyReplaysView);

    const toolbarTrigger = getByTestId('btn-upload-webm');
    const emptyTrigger = getByTestId('btn-empty-open-webm');

    const toolbarInput = toolbarTrigger.querySelector('input[type="file"]') as HTMLInputElement;
    const emptyInput = emptyTrigger.querySelector('input[type="file"]') as HTMLInputElement;

    expect(toolbarInput).toBeTruthy();
    expect(emptyInput).toBeTruthy();
    expect(toolbarInput.getAttribute('accept')).toBe('video/webm,.webm');
    expect(toolbarInput.getAttribute('aria-label')).toBe('Abrir video .webm');
    expect(toolbarInput.classList.contains('accessible-file-input')).toBe(true);
    expect(toolbarInput.style.display).not.toBe('none');
    expect(emptyInput.classList.contains('accessible-file-input')).toBe(true);
    expect(emptyInput.style.display).not.toBe('none');
    expect(toolbarInput.disabled).toBe(false);
    expect(emptyInput.disabled).toBe(false);
  });

  it('disables native avatar file input in ProfileEditorModal when upload gate blocks upload', () => {
    const { container, unmount } = render(ProfileEditorModal);
    const blockedInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(blockedInput).toBeTruthy();
    expect(blockedInput.disabled).toBe(true);
    expect(blockedInput.closest('label')?.classList.contains('is-disabled')).toBe(true);
    unmount();

    userProfile.isGuest = false;
    userProfile.isAuthenticated = true;
    userProfile.isVerified = true;
    userProfile.level = 10;
    const allowedView = render(ProfileEditorModal);
    const allowedInput = allowedView.container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    expect(allowedInput).toBeTruthy();
    expect(allowedInput.disabled).toBe(false);
    expect(allowedInput.getAttribute('accept')).toBe('image/png,image/jpeg,image/webp');
    expect(allowedInput.style.display).not.toBe('none');
  });

  it('renders ReplayAuthGate .lxr picker without inline display:none and forwards onchange', async () => {
    const onLocalFilePicked = vi.fn();
    const { container } = render(ReplayAuthGate, {
      props: { mode: 'auth', onLocalFilePicked }
    });

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.getAttribute('accept')).toBe('.lxr,.json,.gz');
    expect(input.style.display).not.toBe('none');
    expect(input.classList.contains('accessible-file-input')).toBe(true);

    await fireEvent.change(input);
    expect(onLocalFilePicked).toHaveBeenCalledTimes(1);
  });
});

describe('Lobby desktop chat drawer keyboard separator', () => {
  beforeEach(() => {
    chatStore.resetForTests();
    gameUI.currentScreen = 'LOBBY';
    gameUI.activeLobbyTab = 'play';
    gameUI.hasCoarsePointer = false;
    chatStore.toggleMobileDrawer(true);
  });

  it('exposes ARIA value attributes and resizes drawer with Arrow, Shift+Arrow, Home, and End', async () => {
    const { container } = render(Lobby);
    const separator = container.querySelector('.chat-drawer-resize-handle') as HTMLElement;
    const drawer = container.querySelector('.chat-drawer') as HTMLElement;

    expect(separator).toBeTruthy();
    expect(separator.getAttribute('role')).toBe('separator');
    expect(separator.getAttribute('aria-orientation')).toBe('vertical');
    expect(separator.getAttribute('aria-valuemin')).toBe('340');
    expect(separator.getAttribute('aria-valuemax')).toBe('640');
    expect(separator.getAttribute('aria-valuenow')).toBe('420');
    expect(separator.getAttribute('aria-valuetext')).toBe('420px');
    expect(drawer.style.width).toBe('420px');

    await fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    expect(separator.getAttribute('aria-valuenow')).toBe('436');
    expect(separator.getAttribute('aria-valuetext')).toBe('436px');
    expect(drawer.style.width).toBe('436px');

    await fireEvent.keyDown(separator, { key: 'ArrowLeft', shiftKey: true });
    expect(separator.getAttribute('aria-valuenow')).toBe('484');
    expect(drawer.style.width).toBe('484px');

    await fireEvent.keyDown(separator, { key: 'ArrowRight' });
    expect(separator.getAttribute('aria-valuenow')).toBe('468');

    await fireEvent.keyDown(separator, { key: 'Home' });
    expect(separator.getAttribute('aria-valuenow')).toBe('340');
    expect(separator.getAttribute('aria-valuetext')).toBe('340px');

    await fireEvent.keyDown(separator, { key: 'End' });
    expect(separator.getAttribute('aria-valuenow')).toBe('640');
    expect(separator.getAttribute('aria-valuetext')).toBe('640px');
  });
});
