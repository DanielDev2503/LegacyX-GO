import {
  MatchPhase,
  type PlayerInput,
  INPUT_FLAG_UP,
  INPUT_FLAG_DOWN,
  INPUT_FLAG_LEFT,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_KICK,
  INPUT_FLAG_TURBO,
  INPUT_FLAG_DASH,
  INPUT_FLAG_MAGNUS_LEFT,
  INPUT_FLAG_MAGNUS_RIGHT,
  INPUT_FLAG_TYPING,
  INPUT_FLAG_MOUSE_AIM,
  INPUT_FLAG_MOUSE_ACTIVE
} from '@legacyx/core';
import { gameUI } from '../../ui/state/gameUI.svelte.js';
import { soundFX } from '../../audio/SoundFX.js';
import { gameApp } from '../../net/GameApp.js';
import { chatStore } from '../../ui/state/ChatStore.svelte.js';
import {
  computeMouseMovementVector,
  findActiveGamepad,
  mouseButtonToCode,
  pollGamepadInput
} from '../InputManager.js';
import { mobileTouchController } from '../MobileTouchController.js';
import { isMovablePhase, type PlaySessionContext } from './playSessionContext.js';

export interface PlayInputController {
  computeLocalPlayerInput: (consumeDash: boolean) => PlayerInput;
  releaseAndFlushHeldInputs: () => void;
  destroy: () => void;
}

const EMPTY_GAMEPAD_RESULT = {
  connected: false,
  hasActivity: false,
  mask: 0,
  stickActive: false,
  aimAngle: null as number | null,
  aimThrottle: 0,
  dashRisingEdge: false,
  menuRisingEdge: false,
  pauseRisingEdge: false,
  focusBall: false
};

const INTERACTIVE_HUD_ROLES = new Set(['button', 'tab', 'slider']);

function isInteractiveHudControl(el: Element | null): el is HTMLElement {
  if (!el) return false;
  if (el.tagName === 'BUTTON' || el.tagName === 'SELECT' || el.tagName === 'A') {
    return true;
  }
  const role = el.getAttribute('role');
  return role !== null && INTERACTIVE_HUD_ROLES.has(role);
}

export function createPlayInputController(ctx: PlaySessionContext): PlayInputController {
  const keyState = new Map<string, boolean>();
  let dashTriggered = false;
  let mouseClientX = window.innerWidth / 2;
  let mouseClientY = window.innerHeight / 2;
  let hasMousePosition = false;

  const prevGamepadButtons = new Set<string>();
  const scratchPadPrev = new Set<string>();
  const scratchLocalInput: PlayerInput = {
    inputMask: 0,
    aimAngle: null,
    aimThrottle: 0
  };

  const onPointerDown = () => {
    soundFX.ensureContext();
  };

  const onCanvasContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  const onMouseMove = (e: MouseEvent) => {
    mouseClientX = e.clientX;
    mouseClientY = e.clientY;
    hasMousePosition = true;
  };

  function getLocalPlayerWorldPos(): { x: number; y: number } | null {
    const localId = gameUI.localPlayerId;
    if (localId <= 0) return null;
    if (gameUI.isHost && ctx.engine) {
      const p = ctx.engine.players.get(localId);
      if (p) return { x: p.pos.x, y: p.pos.y };
    } else {
      const simDisc = ctx.sharedSimSync?.simWorld.players.get(localId);
      if (simDisc) return { x: simDisc.pos.x, y: simDisc.pos.y };
      const snapDisc = ctx.currSnapshot?.discs?.find((d) => d.id === localId);
      if (snapDisc) return { x: snapDisc.x, y: snapDisc.y };
    }
    return null;
  }

  function hasConnectedGamepadFast(): boolean {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return false;
    }
    try {
      return Boolean(findActiveGamepad(navigator.getGamepads(), gameUI.settings.gamepadDeadzone));
    } catch {
      return false;
    }
  }

  function computeLocalPlayerInput(consumeDash: boolean): PlayerInput {
    let mask = 0;
    const isInputActive =
      gameUI.currentScreen === 'IN_GAME' &&
      gameUI.activeModal === 'NONE' &&
      !gameUI.isHudEditorOpen;
    const activeEl = document.activeElement;
    const isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');

    let padRes = EMPTY_GAMEPAD_RESULT;
    if (hasConnectedGamepadFast()) {
      let padPrev = prevGamepadButtons;
      if (!consumeDash) {
        scratchPadPrev.clear();
        prevGamepadButtons.forEach((b) => scratchPadPrev.add(b));
        padPrev = scratchPadPrev;
      }
      padRes = pollGamepadInput(
        gameUI.settings.gamepadBinds,
        gameUI.settings.gamepadDeadzone,
        padPrev
      );
    } else if (prevGamepadButtons.size > 0) {
      prevGamepadButtons.clear();
    }
    if (gameUI.isGamepadActive !== padRes.connected) {
      gameUI.isGamepadActive = padRes.connected;
    }
    if (!padRes.connected) {
      if (gameUI.touchControlsHiddenByGamepad) {
        gameUI.touchControlsHiddenByGamepad = false;
      }
      if (gameUI.touchRestoreOverride) {
        gameUI.touchRestoreOverride = false;
      }
    } else if (padRes.hasActivity) {
      gameUI.touchControlsHiddenByGamepad = true;
      gameUI.touchRestoreOverride = false;
    }

    if (consumeDash && !isTyping && gameUI.currentScreen === 'IN_GAME' && !gameUI.isHudEditorOpen) {
      if (padRes.menuRisingEdge) {
        const m = gameUI.activeModal as string;
        if (m === 'NONE') {
          soundFX.playUIClick();
          gameUI.openOverlay('TEAM_MANAGEMENT');
        } else if (m === 'TEAM_MANAGEMENT' || m === 'teamSelect' || m === 'TEAM_SELECT') {
          soundFX.playUIClick();
          gameUI.closeOverlay();
        }
      } else if (padRes.pauseRisingEdge && isInputActive) {
        soundFX.playUIClick();
        gameUI.onTogglePause?.();
      }
    }

    if (!isInputActive || isTyping) {
      keyState.clear();
      dashTriggered = false;
      gameUI.isFocusingBall = false;
      ctx.renderer.focusBallOnly = false;
      if (mobileTouchController.hasActiveInput() || mobileTouchController.isEmoteMenuOpen) {
        mobileTouchController.resetAll();
      }
      scratchLocalInput.inputMask =
        isTyping && chatStore.activeInGameChannel === 'room' ? INPUT_FLAG_TYPING : 0;
      scratchLocalInput.aimAngle = null;
      scratchLocalInput.aimThrottle = 0;
      return scratchLocalInput;
    }

    const currentPhase =
      gameUI.isHost && ctx.engine
        ? ctx.engine.fsm.state
        : (ctx.currSnapshot?.phase ?? gameUI.matchPhase);
    if (currentPhase === MatchPhase.GOAL_REPLAY) {
      dashTriggered = false;
      gameUI.isFocusingBall = false;
      ctx.renderer.focusBallOnly = false;
      scratchLocalInput.inputMask = 0;
      scratchLocalInput.aimAngle = null;
      scratchLocalInput.aimThrottle = 0;
      return scratchLocalInput;
    }

    const focusHeld =
      gameUI.keybinds.focusBall.some((k) => keyState.get(k)) ||
      padRes.focusBall ||
      (gameUI.isMobileLayout && mobileTouchController.isHoldingMinimap);
    gameUI.isFocusingBall = focusHeld;
    ctx.renderer.focusBallOnly = focusHeld;

    if (gameUI.keybinds.kick.some((k) => keyState.get(k))) mask |= INPUT_FLAG_KICK;
    if (gameUI.keybinds.turbo.some((k) => keyState.get(k))) mask |= INPUT_FLAG_TURBO;

    if (dashTriggered || (consumeDash && padRes.dashRisingEdge)) {
      mask |= INPUT_FLAG_DASH;
      if (consumeDash) {
        dashTriggered = false;
      }
    }

    if (gameUI.keybinds.curveLeft.some((k) => keyState.get(k))) {
      mask |= INPUT_FLAG_MAGNUS_LEFT;
    }
    if (gameUI.keybinds.curveRight.some((k) => keyState.get(k))) {
      mask |= INPUT_FLAG_MAGNUS_RIGHT;
    }

    mask |= padRes.mask & ~INPUT_FLAG_MOUSE_AIM;

    if (gameUI.isMobileLayout) {
      const touchPkt = mobileTouchController.sampleInput(consumeDash);
      mask |= touchPkt.inputMask ?? 0;
      if (touchPkt.aimAngle !== null && (touchPkt.aimThrottle ?? 0) > 0) {
        scratchLocalInput.inputMask = mask;
        scratchLocalInput.aimAngle = touchPkt.aimAngle;
        scratchLocalInput.aimThrottle = touchPkt.aimThrottle ?? 0;
        return scratchLocalInput;
      }
    }

    if (padRes.stickActive && padRes.aimAngle !== null) {
      scratchLocalInput.inputMask = mask | INPUT_FLAG_MOUSE_AIM;
      scratchLocalInput.aimAngle = padRes.aimAngle;
      scratchLocalInput.aimThrottle = padRes.aimThrottle;
      return scratchLocalInput;
    }

    if (!gameUI.isMobileLayout && gameUI.settings.movementMode === 'mouse') {
      const localPos = getLocalPlayerWorldPos();
      if (hasMousePosition && localPos) {
        const mouseWorld = ctx.renderer.clientToWorld(mouseClientX, mouseClientY);
        const vec = computeMouseMovementVector(localPos.x, localPos.y, mouseWorld.x, mouseWorld.y);
        if (vec.active) {
          mask |= INPUT_FLAG_MOUSE_AIM | INPUT_FLAG_MOUSE_ACTIVE;
          scratchLocalInput.inputMask = mask;
          scratchLocalInput.aimAngle = vec.angle;
          scratchLocalInput.aimThrottle = vec.throttle;
          return scratchLocalInput;
        }
      }
      scratchLocalInput.inputMask = mask;
      scratchLocalInput.aimAngle = null;
      scratchLocalInput.aimThrottle = 0;
      return scratchLocalInput;
    }

    if (gameUI.keybinds.up.some((k) => keyState.get(k))) mask |= INPUT_FLAG_UP;
    if (gameUI.keybinds.down.some((k) => keyState.get(k))) mask |= INPUT_FLAG_DOWN;
    if (gameUI.keybinds.left.some((k) => keyState.get(k))) mask |= INPUT_FLAG_LEFT;
    if (gameUI.keybinds.right.some((k) => keyState.get(k))) mask |= INPUT_FLAG_RIGHT;

    scratchLocalInput.inputMask = mask;
    scratchLocalInput.aimAngle = null;
    scratchLocalInput.aimThrottle = 0;
    return scratchLocalInput;
  }

  function dispatchImmediateInputChange(criticalFlag: number = 0): void {
    if (gameUI.isHost || !gameApp.networkClient) return;
    if (
      gameUI.currentScreen !== 'IN_GAME' ||
      gameUI.activeModal !== 'NONE' ||
      gameUI.isHudEditorOpen
    ) {
      return;
    }
    const phase = ctx.sharedSimSync
      ? ctx.sharedSimSync.simWorld.fsm.state
      : (ctx.currSnapshot?.phase ?? gameUI.matchPhase);
    if (!isMovablePhase(phase)) return;
    const pkt = computeLocalPlayerInput(false);
    const nextMask = (pkt.inputMask ?? 0) | criticalFlag;
    if (criticalFlag === 0 && nextMask === ctx.lastSentInputMask) return;
    ctx.clientTick = (ctx.clientTick + 1) >>> 0;
    ctx.lastSentInputMask = nextMask;
    gameApp.networkClient.sendInputImmediate(
      nextMask,
      ctx.clientTick,
      pkt.aimAngle,
      pkt.aimThrottle
    );
  }

  function hasAnyHeldInput(): boolean {
    if (dashTriggered || gameUI.isFocusingBall) return true;
    if (gameUI.isMobileLayout && mobileTouchController.hasActiveInput()) return true;
    for (const pressed of keyState.values()) {
      if (pressed) return true;
    }
    return false;
  }

  function releaseAndFlushHeldInputs(): void {
    const hadHeld = hasAnyHeldInput();
    keyState.clear();
    dashTriggered = false;
    gameUI.isFocusingBall = false;
    ctx.renderer.focusBallOnly = false;
    if (mobileTouchController.hasActiveInput() || mobileTouchController.isEmoteMenuOpen) {
      mobileTouchController.resetAll();
    }
    const activeTag = typeof document !== 'undefined' ? document.activeElement?.tagName : '';
    if (
      (hadHeld || activeTag === 'INPUT' || activeTag === 'TEXTAREA') &&
      !gameUI.isHost &&
      gameApp.networkClient
    ) {
      ctx.clientTick = (ctx.clientTick + 1) >>> 0;
      ctx.lastSentInputMask = 0;
      gameApp.networkClient.sendInputImmediate(0, ctx.clientTick, null, 0);
    }
  }

  const onMouseDown = (e: MouseEvent) => {
    soundFX.ensureContext();
    mouseClientX = e.clientX;
    mouseClientY = e.clientY;
    hasMousePosition = true;

    if (e.target !== ctx.canvasEl) return;
    if (
      gameUI.currentScreen !== 'IN_GAME' ||
      gameUI.activeModal !== 'NONE' ||
      gameUI.isHudEditorOpen
    ) {
      return;
    }

    const activeEl = document.activeElement;
    const isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
    if (isTyping) return;

    const code = mouseButtonToCode(e.button);
    if (!code) return;

    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
    }

    const wasPressed = Boolean(keyState.get(code));
    let criticalFlag = 0;
    if (!wasPressed && gameUI.keybinds.dash.includes(code)) {
      dashTriggered = true;
      criticalFlag |= INPUT_FLAG_DASH;
    }
    if (!wasPressed && gameUI.keybinds.kick.includes(code)) {
      criticalFlag |= INPUT_FLAG_KICK;
    }

    keyState.set(code, true);
    if (!wasPressed) {
      dispatchImmediateInputChange(criticalFlag);
    }
  };

  const onMouseUp = (e: MouseEvent) => {
    const code = mouseButtonToCode(e.button);
    if (!code) return;
    if (keyState.get(code)) {
      keyState.set(code, false);
      dispatchImmediateInputChange(0);
    }
  };

  function skipGoalReplayIfAllowed(): boolean {
    const currentPhase =
      gameUI.isHost && ctx.engine
        ? ctx.engine.fsm.state
        : (ctx.currSnapshot?.phase ?? gameUI.matchPhase);
    if (currentPhase !== MatchPhase.GOAL_REPLAY) return false;
    const activeFieldPlayers = gameUI.rosterPlayers.filter(
      (p) => p.team === 'red' || p.team === 'blue'
    ).length;
    const isScorer =
      gameUI.localPlayerId > 0 &&
      gameUI.activeGoalScorerId !== null &&
      gameUI.localPlayerId === gameUI.activeGoalScorerId;
    const isSoloOrPractice = gameUI.isPracticeMode || activeFieldPlayers <= 1;
    if (!isScorer && !isSoloOrPractice) return false;

    if (gameUI.isHost && ctx.engine) {
      if (!gameApp.skipGoalReplay(ctx.engine)) {
        ctx.engine.skipGoalReplay(gameUI.localPlayerId);
      }
      gameApp.syncMatchPhase(ctx.engine.fsm.state);
      gameUI.handleMatchPhaseTransition(ctx.engine.fsm.state);
    } else {
      gameApp.skipGoalReplay();
    }
    return true;
  }

  gameUI.onSkipGoalReplay = () => {
    skipGoalReplayIfAllowed();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    soundFX.ensureContext();

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      return;
    }

    if (e.code === 'Escape') {
      if (e.defaultPrevented || gameUI.isSecondaryOverlayOpen) return;
      const activeEl = document.activeElement;
      if (
        gameUI.currentScreen === 'IN_GAME' &&
        gameUI.activeModal === 'NONE' &&
        isInteractiveHudControl(activeEl)
      ) {
        activeEl.blur();
        ctx.canvasEl?.focus?.();
        e.preventDefault();
        return;
      }
      if (gameUI.currentScreen === 'IN_GAME') {
        gameUI.toggleRoomMenu();
      } else if (gameUI.activeModal !== 'NONE') {
        gameUI.closeOverlay();
      }
      e.preventDefault();
      return;
    }

    const activeEl = document.activeElement;
    const isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
    if (isTyping || isInteractiveHudControl(activeEl)) {
      return;
    }

    if (
      !e.repeat &&
      (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') &&
      gameUI.currentScreen === 'IN_GAME' &&
      gameUI.activeModal === 'NONE'
    ) {
      const currentPhase =
        gameUI.isHost && ctx.engine
          ? ctx.engine.fsm.state
          : (ctx.currSnapshot?.phase ?? gameUI.matchPhase);
      if (currentPhase === MatchPhase.GOAL_REPLAY) {
        if (skipGoalReplayIfAllowed()) {
          e.preventDefault();
        }
        return;
      }
    }

    if (
      !e.repeat &&
      gameUI.currentScreen === 'IN_GAME' &&
      (gameUI.isHost || gameUI.isAdmin) &&
      gameUI.keybinds.pause.includes(e.code)
    ) {
      e.preventDefault();
      gameUI.togglePause();
      return;
    }

    if (e.key === '#') {
      if (!gameUI.isHost) return;
      if (gameUI.activeModal === 'PHYSICS_MODIFIERS' || gameUI.activeModal === 'MODIFIERS') {
        gameUI.closeOverlay();
      } else {
        gameUI.openOverlay('PHYSICS_MODIFIERS');
      }
      e.preventDefault();
      return;
    }

    if (
      gameUI.currentScreen === 'IN_GAME' &&
      gameUI.activeModal === 'NONE' &&
      gameUI.keybinds.focusBall.includes(e.code)
    ) {
      if (e.code === 'Tab' && e.shiftKey) {
        return;
      }
      e.preventDefault();
    }

    const wasPressed = Boolean(keyState.get(e.code));
    let criticalFlag = 0;
    if (!e.repeat && !wasPressed && gameUI.keybinds.dash.includes(e.code)) {
      dashTriggered = true;
      criticalFlag |= INPUT_FLAG_DASH;
    }
    if (!e.repeat && !wasPressed && gameUI.keybinds.kick.includes(e.code)) {
      criticalFlag |= INPUT_FLAG_KICK;
    }

    keyState.set(e.code, true);
    if (!e.repeat && !wasPressed) {
      dispatchImmediateInputChange(criticalFlag);
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (keyState.get(e.code)) {
      keyState.set(e.code, false);
      dispatchImmediateInputChange(0);
    }
  };

  const onWindowBlur = () => {
    releaseAndFlushHeldInputs();
  };

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      releaseAndFlushHeldInputs();
    }
  };

  const onFocusIn = (e: FocusEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        isInteractiveHudControl(target))
    ) {
      releaseAndFlushHeldInputs();
    }
  };

  ctx.canvasEl.addEventListener('contextmenu', onCanvasContextMenu);
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focusin', onFocusIn);

  return {
    computeLocalPlayerInput,
    releaseAndFlushHeldInputs,
    destroy: () => {
      gameUI.onSkipGoalReplay = null;
      gameUI.isFocusingBall = false;
      ctx.canvasEl.removeEventListener('contextmenu', onCanvasContextMenu);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focusin', onFocusIn);
    }
  };
}
