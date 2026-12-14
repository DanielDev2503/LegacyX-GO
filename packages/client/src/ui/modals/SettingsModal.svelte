<script lang="ts">
  import { onMount } from 'svelte';
  import {
    gameUI,
    formatKeybindCode,
    type BallSkinType,
    type PatternType,
    type ScoreboardDesignType,
    type MobileControlsMode,
    type MobileJoystickMode,
    type MobileJoystickAnchor,
    type MobileTurboMode,
    type GamepadBindConfig
  } from '../state/gameUI.svelte.js';
  import { userProfile, validateAccountUsername } from '../state/userProfile.svelte.js';
  import { mouseButtonToCode } from '../../controllers/InputManager.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { musicPlayer } from '../../audio/MusicPlayer.svelte.js';
  import { EMOJI_CATALOG } from '../utils/constants.js';
  import { tooltip } from '../actions/tooltip.js';
  import { drawBallDesign, type BallSkin } from '../../renderer/ballDesigns.js';
  import { renderPitchPreviewCanvas, type PitchDesignId } from '../../renderer/pitchDesigns.js';
  import { VFXRegistry, renderPreviewCanvasStep } from '../../renderer/VFXRegistry.js';
  import {
    PITCH_CATALOG,
    TURBO_CATALOG,
    MAGNUS_CATALOG,
    EXPLOSION_CATALOG,
    getRarityMeta
  } from '../config/cosmeticsCatalog.js';
  import MatchScoreboard from '../components/MatchScoreboard.svelte';
  import KitPatternBadge from '../components/KitPatternBadge.svelte';
  import EmojiPickerPopover from '../components/EmojiPickerPopover.svelte';
  import SocialLinksSection from '../components/SocialLinksSection.svelte';
  import { LEGAL_DOCUMENTS, LEGAL_OPERATOR, getLegalHref } from '../../legal/legalContent.js';
  import {
    KIT_PATTERN_CATALOG,
    KIT_COLOR_PALETTE,
    getKitPatternCss
  } from '../utils/kitPatterns.js';

  type SettingsTab = 'controls' | 'audio' | 'video' | 'visual' | 'kits' | 'avatar' | 'account' | 'social' | 'legal';
  let activeTab = $state<SettingsTab>(
    (gameUI.activeSettingsTab as string) === 'club'
      ? 'avatar'
      : ((['controls', 'audio', 'video', 'visual', 'kits', 'avatar', 'account', 'social', 'legal'] as const).includes(
            gameUI.activeSettingsTab as SettingsTab
          )
          ? (gameUI.activeSettingsTab as SettingsTab)
          : 'controls')
  );

  const BALL_TEXTURE_OPTIONS: readonly { id: Exclude<BallSkinType, 'solid'>; label: string; era?: string }[] = [
    { id: 'classic', label: 'Clásico' },
    { id: 'retro', label: 'Retro' },
    { id: 'neon', label: 'Neón' },
    { id: 'cyber', label: 'Cyber' },
    { id: 'gold', label: 'Oro' },
    { id: 'champions', label: 'Champions Starball', era: 'UCL' },
    { id: 'wc2006', label: 'Teamgeist', era: '2006' },
    { id: 'wc2010', label: 'Jabulani', era: '2010' },
    { id: 'wc2014', label: 'Brazuca', era: '2014' },
    { id: 'wc2018', label: 'Telstar 18', era: '2018' },
    { id: 'wc2022', label: 'Al Rihla', era: '2022' },
    { id: 'wc2026', label: 'Trionda', era: '2026' }
  ];

  const SCOREBOARD_DESIGN_OPTIONS: readonly { id: ScoreboardDesignType; label: string; era: string }[] = [
    { id: 'original', label: 'Original LegacyX', era: 'Clásico' },
    { id: 'champions', label: 'Champions League', era: 'UCL' },
    { id: 'wc2006', label: 'Alemania 2006', era: 'WC 2006' },
    { id: 'wc2010', label: 'Sudáfrica 2010', era: 'WC 2010' },
    { id: 'wc2014', label: 'Brasil 2014', era: 'WC 2014' },
    { id: 'wc2018', label: 'Rusia 2018', era: 'WC 2018' },
    { id: 'wc2022', label: 'Catar 2022', era: 'WC 2022' },
    { id: 'wc2026', label: 'Norteamérica 2026', era: 'WC 2026' }
  ];

  const FPS_CAP_OPTIONS: readonly { value: 0 | 30 | 60 | 120 | 144 | 240; label: string }[] = [
    { value: 30, label: '30' },
    { value: 60, label: '60' },
    { value: 120, label: '120' },
    { value: 144, label: '144' },
    { value: 240, label: '240' },
    { value: 0, label: 'Ilimitado' }
  ];

  function setFpsCap(cap: 0 | 30 | 60 | 120 | 144 | 240) {
    soundFX.playUIClick();
    gameUI.settings.fpsCap = cap;
    gameUI.saveSettings();
  }

  // Keybinding remapping state & controls sub-section tab
  let rebindingAction = $state<string | null>(null);

  // Audio accordions state
  let showChatAccordion = $state(false);
  let showSfxAccordion = $state(false);
  let showEnvAccordion = $state(false);

  // Kits preview state
  let activeKitTab = $state<'local' | 'visitor'>('local');
  let currentKit = $derived(activeKitTab === 'local' ? gameUI.settings.localKit : gameUI.settings.visitorKit);

  // Unificación de Identidad (Nombre y Siglas aplicables universalmente)
  let unifiedTeamName = $state(gameUI.settings.localKit.name || 'RED');
  let unifiedTeamTag = $state(gameUI.settings.localKit.tag || 'RED');

  function handleTeamNameChange() {
    gameUI.settings.localKit.name = unifiedTeamName;
    gameUI.settings.visitorKit.name = unifiedTeamName;
    gameUI.saveSettings();
  }

  function handleTeamTagChange(e: Event) {
    const val = (e.currentTarget as HTMLInputElement).value.toUpperCase();
    unifiedTeamTag = val;
    gameUI.settings.localKit.tag = val;
    gameUI.settings.visitorKit.tag = val;
    gameUI.saveSettings();
  }

  // Contorno Negro (Checkbox: #000000 vs none)
  let hasOutline = $derived(
    Boolean(
      currentKit.outline === true ||
      currentKit.hasOutline === true ||
      (currentKit.outlineColor !== 'none' && currentKit.outlineColor !== '' && currentKit.outlineColor !== undefined && currentKit.outline !== false && currentKit.hasOutline !== false)
    )
  );

  function handleOutlineToggle(e: Event) {
    const target = e.target as HTMLInputElement;
    currentKit.outline = target.checked;
    currentKit.hasOutline = target.checked;
    currentKit.outlineColor = target.checked ? '#000000' : 'none';
    gameUI.saveSettings();
  }

  // Avatar state
  let initialsInput = $state(gameUI.avatarMode === 'letters' ? gameUI.avatarValue : '10');
  let selectedEmoji = $state(gameUI.avatarMode === 'emoji' ? gameUI.avatarValue : '⚽');
  let avatarFormat = $state<'letters' | 'emoji'>(gameUI.avatarMode);

  // New trigger draft inputs
  let newTriggerWord = $state('');
  let newTriggerEmoji = $state<string>(EMOJI_CATALOG[0] || '⚽');

  const EMOJI_PALETTE = EMOJI_CATALOG;

  type KitColorChannel = 'primaryColor' | 'secondaryColor' | 'tertiaryColor';
  let activeKitColorChannel = $state<KitColorChannel>('primaryColor');
  let activeChannelHex = $derived(
    activeKitColorChannel === 'primaryColor'
      ? currentKit.primaryColor
      : activeKitColorChannel === 'secondaryColor'
        ? currentKit.secondaryColor
        : currentKit.tertiaryColor || '#ffffff'
  );

  function selectKitPaletteColor(hex: string) {
    soundFX.playUIClick();
    currentKit[activeKitColorChannel] = hex;
    gameUI.saveSettings();
  }

  function selectBallPaletteColor(hex: string) {
    soundFX.playUIClick();
    gameUI.settings.ballCustomColor = hex;
    gameUI.saveSettings();
  }

  function getPaletteColorName(hex?: string): string {
    const norm = (hex || '').toLowerCase();
    return KIT_COLOR_PALETTE.find((c) => c.hex.toLowerCase() === norm)?.name || hex || 'Personalizado';
  }

  function switchTab(tab: SettingsTab) {
    soundFX.playUIClick();
    activeTab = tab;
    gameUI.activeSettingsTab = tab as any;
  }

  function handleClose() {
    soundFX.playUIClick();
    gameUI.closeOverlay();
  }

  function handleBackdropClick(e: MouseEvent) {
    if (e.target === e.currentTarget && !rebindingAction) {
      handleClose();
    }
  }

  function startRebind(action: string) {
    soundFX.playUIClick();
    rebindingAction = action;
  }

  function setMovementMode(mode: 'keyboard' | 'mouse') {
    soundFX.playUIClick();
    gameUI.settings.movementMode = mode;
    if (mode === 'mouse') {
      gameUI.remapKey('kick', 'Mouse0');
    } else {
      gameUI.remapKey('kick', 'Space');
    }
    gameUI.saveSettings();
  }

  // Gamepad / Controller remapping state & live detector
  let rebindingGamepadAction = $state<keyof GamepadBindConfig | null>(null);
  let connectedGamepadName = $state<string | null>(null);
  let gamepadPrevPressed = new Set<number>();

  const GAMEPAD_BIND_ITEMS: readonly { action: keyof GamepadBindConfig; label: string; hint: string }[] = [
    { action: 'kick', label: 'Patear / Disparar', hint: 'Chute principal o disparo con curva' },
    { action: 'dash', label: 'Dash Explosivo', hint: 'Acelerón instantáneo en la dirección actual' },
    { action: 'turbo', label: 'Turbo / Sprint', hint: 'Mantener para aumentar velocidad' },
    { action: 'curveLeft', label: 'Efecto Izq (Curva)', hint: 'Giro antihorario / efecto Magnus' },
    { action: 'curveRight', label: 'Efecto Der (Curva)', hint: 'Giro horario / efecto Magnus' },
    { action: 'focusBall', label: 'Enfocar Balón', hint: 'Centrar cámara momentáneamente en el balón' },
    { action: 'pause', label: 'Pausar Partido', hint: 'Solicitar o alternar pausa (admin)' },
    { action: 'menu', label: 'Menú / Alineación', hint: 'Abrir o cerrar panel de equipos' }
  ];

  function startGamepadRebind(action: keyof GamepadBindConfig) {
    soundFX.playUIClick();
    rebindingAction = null;
    rebindingGamepadAction = rebindingGamepadAction === action ? null : action;
    gamepadPrevPressed.clear();
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      for (const pad of pads) {
        if (!pad || !pad.connected) continue;
        pad.buttons.forEach((btn, idx) => {
          if (btn?.pressed) gamepadPrevPressed.add(idx);
        });
      }
    }
  }

  function handleResetGamepad() {
    soundFX.playUIClick();
    rebindingGamepadAction = null;
    gameUI.resetGamepadBinds();
  }

  onMount(() => {
    void musicPlayer.refreshTracks();

    const pollPad = () => {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
      const pads = navigator.getGamepads();
      let activePad: Gamepad | null = null;
      for (const p of pads) {
        if (p && p.connected) {
          activePad = p;
          break;
        }
      }
      connectedGamepadName = activePad ? activePad.id : null;

      if (rebindingGamepadAction && activePad) {
        for (let i = 0; i < activePad.buttons.length; i++) {
          const pressed = Boolean(activePad.buttons[i]?.pressed || (activePad.buttons[i]?.value ?? 0) > 0.65);
          if (pressed && !gamepadPrevPressed.has(i)) {
            soundFX.playUIClick();
            gameUI.remapGamepadButton(rebindingGamepadAction, `Gamepad${i}`);
            rebindingGamepadAction = null;
            gamepadPrevPressed.add(i);
            break;
          }
          if (!pressed) {
            gamepadPrevPressed.delete(i);
          }
        }
      }
    };

    pollPad();
    const timer = window.setInterval(pollPad, 90);
    window.addEventListener('gamepadconnected', pollPad);
    window.addEventListener('gamepaddisconnected', pollPad);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('gamepadconnected', pollPad);
      window.removeEventListener('gamepaddisconnected', pollPad);
    };
  });

  function handleKeyDown(e: KeyboardEvent) {
    if (rebindingGamepadAction) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        rebindingGamepadAction = null;
      }
      return;
    }

    if (rebindingAction) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        rebindingAction = null;
        return;
      }
      gameUI.remapKey(rebindingAction as any, e.code);
      rebindingAction = null;
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      handleClose();
      e.stopPropagation();
    }
  }

  function handleWindowMouseDown(e: MouseEvent) {
    if (!rebindingAction) return;
    const code = mouseButtonToCode(e.button);
    if (!code) return;
    e.preventDefault();
    e.stopPropagation();
    gameUI.remapKey(rebindingAction as any, code);
    rebindingAction = null;
  }

  function handleWindowContextMenu(e: MouseEvent) {
    if (rebindingAction) {
      e.preventDefault();
    }
  }

  function getKeyLabel(codes: string[] | undefined): string {
    if (!codes || codes.length === 0) return 'Sin asignar';
    return formatKeybindCode(codes[0]!) || 'Sin asignar';
  }

  function handleResetControls() {
    soundFX.playUIClick();
    gameUI.resetKeybinds();
  }

  // Mobile Touch Controls & HUD Customization Helpers
  let mobileHudScaleValue = $derived(
    Math.max(0.7, Math.min(1.4, Math.round((Number(gameUI.settings.mobileHudScale) || 1.0) * 20) / 20))
  );
  let mobileHudScalePercent = $derived(Math.round(mobileHudScaleValue * 100));

  let mobileHudOpacityPercent = $derived(
    Math.max(
      20,
      Math.min(
        100,
        Math.round(
          (((Number(gameUI.settings.mobileHudOpacity) || 0.78) <= 1.5
            ? (Number(gameUI.settings.mobileHudOpacity) || 0.78) * 100
            : Number(gameUI.settings.mobileHudOpacity)) /
            5)
        ) * 5
      )
    )
  );

  function setMobileControlsEnabled(mode: MobileControlsMode) {
    soundFX.playUIClick();
    gameUI.settings.mobileControlsEnabled = mode;
    gameUI.saveSettings({ mobileControlsEnabled: mode });
  }

  function setMobileJoystickMode(mode: MobileJoystickMode) {
    soundFX.playUIClick();
    gameUI.settings.mobileJoystickMode = mode;
    gameUI.saveSettings({ mobileJoystickMode: mode });
  }

  function setMobileJoystickAnchor(anchor: MobileJoystickAnchor) {
    soundFX.playUIClick();
    gameUI.settings.mobileJoystickAnchor = anchor;
    gameUI.saveSettings({ mobileJoystickAnchor: anchor });
  }

  function setMobileTurboMode(mode: MobileTurboMode) {
    soundFX.playUIClick();
    gameUI.settings.mobileTurboMode = mode;
    gameUI.saveSettings({ mobileTurboMode: mode });
  }

  function setMobileHudScale(rawScale: number) {
    const clamped = Math.max(0.7, Math.min(1.4, Math.round(rawScale * 20) / 20));
    gameUI.settings.mobileHudScale = clamped;
    gameUI.saveSettings({ mobileHudScale: clamped });
  }

  function setMobileHudOpacityPercent(rawPercent: number) {
    const clampedPct = Math.max(20, Math.min(100, Math.round(rawPercent / 5) * 5));
    const normalized = Math.round(clampedPct) / 100;
    gameUI.settings.mobileHudOpacity = normalized;
    gameUI.saveSettings({ mobileHudOpacity: normalized });
  }

  function handleMobileHapticsToggle(e: Event) {
    soundFX.playUIClick();
    const checked = (e.currentTarget as HTMLInputElement).checked;
    gameUI.settings.mobileHapticsEnabled = checked;
    gameUI.saveSettings({ mobileHapticsEnabled: checked });
  }

  function handleOpenMobileHudEditor() {
    soundFX.playUIClick();
    if (gameUI.currentScreen !== 'IN_GAME') {
      gameUI.enterPracticeMode();
    } else {
      gameUI.closeOverlay();
    }
    gameUI.isHudEditorOpen = true;
    (gameUI as unknown as { isEditingMobileHud?: boolean }).isEditingMobileHud = true;
  }

  function handleResetMobileCustomLayout() {
    soundFX.playUIClick();
    gameUI.settings.mobileCustomLayout = {};
    const uiAny = gameUI as unknown as {
      resetMobileCustomLayout?: () => void;
      resetMobileHudLayout?: () => void;
    };
    if (typeof uiAny.resetMobileCustomLayout === 'function') {
      uiAny.resetMobileCustomLayout();
    }
    if (typeof uiAny.resetMobileHudLayout === 'function') {
      uiAny.resetMobileHudLayout();
    } else {
      gameUI.saveSettings({ mobileCustomLayout: {} });
    }
  }

  function handleResetGraphics() {
    soundFX.playUIClick();
    gameUI.resetGraphicsSettings();
  }

  // Avatar updates sync to gameUI
  function setAvatarMode(mode: 'letters' | 'emoji') {
    soundFX.playUIClick();
    avatarFormat = mode;
    gameUI.avatarMode = mode;
    if (mode === 'letters') {
      const clean = initialsInput.trim().toUpperCase().slice(0, 2) || (gameUI.nickname ? gameUI.nickname.trim().slice(0, 2).toUpperCase() : '10');
      gameUI.avatarValue = clean;
      gameUI.saveProfile(gameUI.nickname, clean);
    } else {
      gameUI.avatarValue = selectedEmoji;
      gameUI.saveProfile(gameUI.nickname, selectedEmoji);
    }
  }

  function handleInitialsChange(val: string) {
    initialsInput = val.trim().toUpperCase().slice(0, 2);
    if (avatarFormat === 'letters') {
      const clean = initialsInput || (gameUI.nickname ? gameUI.nickname.trim().slice(0, 2).toUpperCase() : '10');
      gameUI.avatarValue = clean;
      gameUI.saveProfile(gameUI.nickname, clean);
    }
  }

  function handleEmojiSelect(emoji: string) {
    soundFX.playUIClick();
    selectedEmoji = emoji;
    if (avatarFormat === 'emoji') {
      gameUI.avatarValue = emoji;
      gameUI.saveProfile(gameUI.nickname, emoji);
    }
  }

  // Emote Triggers Table Helpers
  function addEmoteTrigger() {
    const word = newTriggerWord.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const emoji = newTriggerEmoji.trim() || '⚽';
    if (!word) return;

    soundFX.playUIClick();
    const existingIndex = gameUI.settings.emoteTriggers.findIndex((t) => t.trigger === word);
    if (existingIndex >= 0) {
      gameUI.settings.emoteTriggers[existingIndex]!.emoji = emoji;
    } else {
      gameUI.settings.emoteTriggers = [...gameUI.settings.emoteTriggers, { trigger: word, emoji }];
    }
    newTriggerWord = '';
    gameUI.saveSettings();
  }

  function removeEmoteTrigger(index: number) {
    soundFX.playUIClick();
    gameUI.settings.emoteTriggers = gameUI.settings.emoteTriggers.filter((_, i) => i !== index);
    gameUI.saveSettings();
  }

  function ballPreview(canvas: HTMLCanvasElement, opts: { skin: BallSkin; customColor?: string }) {
    const render = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawBallDesign(ctx, {
        x: canvas.width / 2,
        y: canvas.height / 2,
        radius: canvas.width * 0.42,
        skin: opts.skin,
        customColor: opts.customColor || gameUI.settings.ballCustomColor,
        rotX: 0.42,
        rotY: 0.30
      });
    };
    render();
    return {
      update(nextOpts: { skin: BallSkin; customColor?: string }) {
        opts = nextOpts;
        render();
      }
    };
  }

  let pitchNotice = $state<string | null>(null);

  function pitchPreview(canvas: HTMLCanvasElement, opts: { design: PitchDesignId; theme: 'dark' | 'light' }) {
    const render = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderPitchPreviewCanvas(ctx, canvas.width, canvas.height, opts.design, 0.4, opts.theme, '3v3');
    };
    render();
    return {
      update(nextOpts: { design: PitchDesignId; theme: 'dark' | 'light' }) {
        opts = nextOpts;
        render();
      }
    };
  }

  async function handleSelectPitch(pitchId: string) {
    soundFX.playUIClick();
    pitchNotice = null;
    const item = PITCH_CATALOG.find((p) => p.id === pitchId);
    if (!item) return;
    const owned = item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id);
    if (!owned) {
      if (gameUI.currentScreen === 'IN_GAME') {
        pitchNotice = `Adquiere "${item.name}" en la Tienda Legacy del Lobby (◈ ${item.priceCoins}).`;
        return;
      }
      gameUI.pendingShopCategory = 'pitch';
      gameUI.activeLobbyTab = 'shop';
      handleClose();
      return;
    }
    gameUI.saveSettings({ pitchDesign: item.id as PitchDesignId });
    const res = await userProfile.equipCosmetic(item.id);
    if (!res.ok) {
      pitchNotice = res.error || 'No se pudo equipar la cancha en tu perfil.';
    }
  }

  const settingsPreviewVfx = new VFXRegistry();
  let vfxNotice = $state<string | null>(null);

  function vfxPreview(
    canvas: HTMLCanvasElement,
    opts: { category: 'turbo' | 'magnus' | 'goal_explosion'; id: string }
  ) {
    const drawSnapshot = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      settingsPreviewVfx.reset();
      if (opts.category === 'goal_explosion') {
        settingsPreviewVfx.emitGoalExplosion(canvas.width / 2, canvas.height / 2, opts.id, 1, 1);
      } else if (opts.category === 'magnus') {
        settingsPreviewVfx.emitMagnus(canvas.width * 0.5, canvas.height * 0.42, 220, -85, 1, opts.id, 1, 1);
      } else {
        settingsPreviewVfx.emitTurbo(canvas.width * 0.68, canvas.height * 0.5, 250, 0, opts.id, 1, 1, 16);
      }
      for (let i = 0; i < 6; i++) {
        renderPreviewCanvasStep(
          settingsPreviewVfx,
          ctx,
          canvas.width,
          canvas.height,
          opts.category,
          opts.id,
          0.35 + i * 0.04,
          0.025
        );
      }
    };
    drawSnapshot();
    return {
      update(nextOpts: { category: 'turbo' | 'magnus' | 'goal_explosion'; id: string }) {
        opts = nextOpts;
        drawSnapshot();
      }
    };
  }

  async function handleSelectVfx(
    category: 'turbo' | 'magnus' | 'goal_explosion',
    itemId: string
  ) {
    soundFX.playUIClick();
    vfxNotice = null;
    const pool =
      category === 'turbo'
        ? TURBO_CATALOG
        : category === 'magnus'
          ? MAGNUS_CATALOG
          : EXPLOSION_CATALOG;
    const item = pool.find((x) => x.id === itemId);
    if (!item) return;
    const owned = item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id);
    if (!owned) {
      if (gameUI.currentScreen === 'IN_GAME') {
        vfxNotice = `Adquiere "${item.name}" en la Tienda Legacy del Lobby (◈ ${item.priceCoins}).`;
        return;
      }
      gameUI.pendingShopCategory = category;
      gameUI.activeLobbyTab = 'shop';
      handleClose();
      return;
    }
    const res = await userProfile.equipCosmetic(item.id);
    if (!res.ok) {
      vfxNotice = res.error || 'No se pudo equipar este efecto en tu perfil.';
    }
  }

  function handleLogoutFromSettings() {
    soundFX.playUIClick();
    handleClose();
    userProfile.logout();
  }

  let newUsernameInput = $state(userProfile.username || gameUI.nickname || '');
  let isSavingName = $state(false);
  let nameChangeError = $state<string | null>(null);
  let nameChangeSuccess = $state<string | null>(null);

  function goToAuthFromSettings() {
    soundFX.playUIClick();
    userProfile.gatekeeperTab = 'login';
    gameUI.closeOverlay();
    gameUI.navigateTo('GATEKEEPER');
  }

  async function handleNameChange() {
    nameChangeError = null;
    nameChangeSuccess = null;
    const clean = newUsernameInput.trim();
    if (!clean) return;
    const validation = validateAccountUsername(clean);
    if (!validation.valid) {
      nameChangeError = validation.error ?? 'Nombre inválido (3 a 15 caracteres).';
      return;
    }
    if (!confirm(`¿Estás seguro de que deseas fijar tu nombre oficial como "${clean}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    isSavingName = true;
    try {
      await userProfile.changeUsernameOnce(clean);
      soundFX.playUIClick();
      nameChangeSuccess = '¡Nombre de usuario actualizado con éxito!';
    } catch (err: unknown) {
      nameChangeError = err instanceof Error ? err.message : 'Error al cambiar nombre.';
    } finally {
      isSavingName = false;
    }
  }

  let deleteConfirmText = $state('');
  let isDeletingAccount = $state(false);
  let deleteAccountError = $state<string | null>(null);

  async function handleDeleteOwnAccount() {
    if (deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR' || isDeletingAccount) return;
    isDeletingAccount = true;
    deleteAccountError = null;
    try {
      const res = await userProfile.deleteAccount();
      if (!res.ok) {
        deleteAccountError = res.error || 'No se pudo eliminar la cuenta.';
        return;
      }
      soundFX.playUIClick();
      deleteConfirmText = '';
      gameUI.closeModal();
      gameUI.navigateTo('GATEKEEPER');
    } catch (err: unknown) {
      deleteAccountError = err instanceof Error ? err.message : 'Error al eliminar la cuenta.';
    } finally {
      isDeletingAccount = false;
    }
  }
</script>

<svelte:window
  onkeydown={handleKeyDown}
  onmousedown={handleWindowMouseDown}
  oncontextmenu={handleWindowContextMenu}
/>

{#snippet lockBadge()}
  <span class="tab-lock-icon" aria-label="Solo cuentas registradas" title="Exclusivo para cuentas registradas">
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
      <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
    </svg>
  </span>
{/snippet}

{#snippet guestLockCard(sectionLabel: string, description: string)}
  <div class="account-guest-card guest-lock-card" data-guest-locked-section={sectionLabel}>
    <div class="guest-lock-header">
      <span class="guest-lock-badge">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
          <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
        </svg>
        Exclusivo para cuentas registradas
      </span>
    </div>
    <div class="account-guest-copy">
      <h4 class="card-title">{sectionLabel} bloqueado en Modo Invitado</h4>
      <p>
        Actualmente juegas como <code>{gameUI.nickname || 'inv_'}</code>. {description}
      </p>
    </div>
    <button type="button" class="cyber-btn cyber-btn-auth" onclick={goToAuthFromSettings}>
      <svg class="cyber-btn-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z"></path>
        <circle cx="12" cy="10" r="2.2"></circle>
        <path d="M8.8 15.2a4.2 4.2 0 0 1 6.4 0"></path>
      </svg>
      <span>Iniciar sesión / Crear cuenta</span>
    </button>
  </div>
{/snippet}

<div
  class="modal-backdrop"
  role="presentation"
  onclick={handleBackdropClick}
>
  <div class="settings-modal-card" role="dialog" aria-modal="true" aria-labelledby="settings-dialog-title">
    <!-- Panel Izquierdo: Botón Volver integrado + Encabezado y Pestañas -->
    <aside class="tabs-sidebar">
      <div class="sidebar-back-row">
        <button
          type="button"
          class="header-back-btn"
          data-testid="settings-back-btn"
          onclick={handleClose}
          title="Volver"
        >
          <svg class="back-arrow-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          <span>Volver</span>
        </button>
      </div>

      <div class="sidebar-header">
        <span class="settings-icon-box" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#00e5ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </span>
        <div>
          <h2 id="settings-dialog-title" class="main-header">Ajustes generales</h2>
          <span class="sub-header">CONFIGURACIÓN</span>
        </div>
      </div>

      <nav class="nav-tabs" aria-label="Pestañas de ajustes">
        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'controls'}
          onclick={() => switchTab('controls')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="6" width="20" height="12" rx="4" />
              <line x1="6" y1="12" x2="10" y2="12" />
              <line x1="8" y1="10" x2="8" y2="14" />
              <circle cx="15.5" cy="11" r="1" fill="currentColor" />
              <circle cx="18" cy="13" r="1" fill="currentColor" />
            </svg>
          </span>
          <span class="tab-label">Controles</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'audio'}
          onclick={() => switchTab('audio')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          </span>
          <span class="tab-label">Sonido</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'video'}
          onclick={() => switchTab('video')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <line x1="8" y1="21" x2="16" y2="21" />
              <line x1="12" y1="17" x2="12" y2="21" />
            </svg>
          </span>
          <span class="tab-label">Video y gráficos</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'visual'}
          class:locked={!userProfile.isAuthenticated}
          onclick={() => switchTab('visual')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 3v18" />
              <path d="M3 12h18" />
            </svg>
          </span>
          <span class="tab-label">Personalización visual</span>
          {#if !userProfile.isAuthenticated}
            {@render lockBadge()}
          {/if}
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'kits'}
          class:locked={!userProfile.isAuthenticated}
          onclick={() => switchTab('kits')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z" />
            </svg>
          </span>
          <span class="tab-label">Equipaciones</span>
          {#if !userProfile.isAuthenticated}
            {@render lockBadge()}
          {/if}
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'avatar'}
          class:locked={!userProfile.isAuthenticated}
          onclick={() => switchTab('avatar')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M8.5 14.5s1.5 2 3.5 2 3.5-2 3.5-2" />
              <line x1="9" y1="9.5" x2="9.01" y2="9.5" />
              <line x1="15" y1="9.5" x2="15.01" y2="9.5" />
            </svg>
          </span>
          <span class="tab-label">Avatar y emotes</span>
          {#if !userProfile.isAuthenticated}
            {@render lockBadge()}
          {/if}
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'account'}
          class:locked={!userProfile.isAuthenticated}
          onclick={() => switchTab('account')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </span>
          <span class="tab-label">Cuenta</span>
          {#if !userProfile.isAuthenticated}
            {@render lockBadge()}
          {/if}
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'social'}
          onclick={() => switchTab('social')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
          </span>
          <span class="tab-label">Comunidad y Redes</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          class:active={activeTab === 'legal'}
          onclick={() => switchTab('legal')}
        >
          <span class="tab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </span>
          <span class="tab-label">Legal y Privacidad</span>
        </button>
      </nav>
    </aside>

    <!-- Panel Derecho: Scroll independiente para la sección activa -->
    <div class="tab-content" role="region" aria-label="Contenido de la sección seleccionada">
      <!-- ======================================================== -->
      <!-- SECCIÓN 1: CONTROLES                                     -->
      <!-- ======================================================== -->
      {#if activeTab === 'controls'}
        <div class="tab-pane">
          <div class="section-header-row">
            <h3 class="section-heading">Configuración de Controles</h3>
            {#if rebindingAction}
              <span class="pulse-rebinding">Presiona una tecla o click del ratón (Esc para cancelar)...</span>
            {/if}
          </div>

          {#if gameUI.lastKeybindSwapNotice}
            <div class="swap-notice-pill">{gameUI.lastKeybindSwapNotice}</div>
          {/if}

          <div class="controls-subtabs" role="tablist" aria-label="Subsecciones de Controles">
            <button
              type="button"
              role="tab"
              data-testid="controls-subtab-keyboard"
              aria-selected={gameUI.activeControlsSubTab === 'keyboard'}
              class="controls-subtab-btn"
              class:active={gameUI.activeControlsSubTab === 'keyboard'}
              onclick={() => {
                soundFX.playUIClick();
                gameUI.activeControlsSubTab = 'keyboard';
              }}
            >
              Teclado y Mouse
            </button>
            <button
              type="button"
              role="tab"
              data-testid="controls-subtab-gamepad"
              aria-selected={gameUI.activeControlsSubTab === 'gamepad'}
              class="controls-subtab-btn"
              class:active={gameUI.activeControlsSubTab === 'gamepad'}
              onclick={() => {
                soundFX.playUIClick();
                gameUI.activeControlsSubTab = 'gamepad';
              }}
            >
              Mando / Control
            </button>
            <button
              type="button"
              role="tab"
              data-testid="controls-subtab-touch"
              aria-selected={gameUI.activeControlsSubTab === 'touch'}
              class="controls-subtab-btn"
              class:active={gameUI.activeControlsSubTab === 'touch'}
              onclick={() => {
                soundFX.playUIClick();
                gameUI.activeControlsSubTab = 'touch';
              }}
            >
              Control Táctil
            </button>
          </div>

          <div class="controls-scroll-area">
            {#if gameUI.activeControlsSubTab === 'keyboard'}
            <!-- Selector de Modo de Movimiento (Teclado vs Ratón 360°) -->
            <div class="controls-card movement-mode-card">
              <div class="movement-mode-header">
                <div>
                  <h4 class="card-title">Modo de Movimiento</h4>
                  <small class="bind-hint">
                    {#if gameUI.settings.movementMode === 'mouse'}
                      Dirección continua 360° hacia el puntero con zona muerta central (6 px). Puedes asignar acciones a Click Izquierdo, Central o Derecho.
                    {:else}
                      Desplazamiento direccional clásico mediante teclado (WASD o Flechas).
                    {/if}
                  </small>
                </div>
                <div class="segmented-pills">
                  <button
                    type="button"
                    class="seg-pill"
                    class:active={gameUI.settings.movementMode === 'keyboard'}
                    onclick={() => setMovementMode('keyboard')}
                  >
                    Teclado
                  </button>
                  <button
                    type="button"
                    class="seg-pill"
                    class:active={gameUI.settings.movementMode === 'mouse'}
                    onclick={() => setMovementMode('mouse')}
                  >
                    Ratón (Seguir Puntero)
                  </button>
                </div>
              </div>
            </div>

            <!-- Desplazamiento y Movimiento -->
            <div class="controls-card" class:dimmed-controls={gameUI.settings.movementMode === 'mouse'}>
              <h4 class="card-title">
                Desplazamiento y Movimiento
                {#if gameUI.settings.movementMode === 'mouse'}
                  <span class="card-mode-tag">CONTROLADO POR PUNTERO 360°</span>
                {/if}
              </h4>
              <div class="grid-2col">
                <div class="bind-row">
                  <span class="bind-name">Arriba</span>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'up'}
                    onmousedown={(e) => { if (rebindingAction !== 'up') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'up') startRebind('up'); }}
                  >
                    {rebindingAction === 'up' ? '...' : getKeyLabel(gameUI.keybinds.up)}
                  </button>
                </div>
                <div class="bind-row">
                  <span class="bind-name">Abajo</span>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'down'}
                    onmousedown={(e) => { if (rebindingAction !== 'down') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'down') startRebind('down'); }}
                  >
                    {rebindingAction === 'down' ? '...' : getKeyLabel(gameUI.keybinds.down)}
                  </button>
                </div>
                <div class="bind-row">
                  <span class="bind-name">Izquierda</span>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'left'}
                    onmousedown={(e) => { if (rebindingAction !== 'left') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'left') startRebind('left'); }}
                  >
                    {rebindingAction === 'left' ? '...' : getKeyLabel(gameUI.keybinds.left)}
                  </button>
                </div>
                <div class="bind-row">
                  <span class="bind-name">Derecha</span>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'right'}
                    onmousedown={(e) => { if (rebindingAction !== 'right') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'right') startRebind('right'); }}
                  >
                    {rebindingAction === 'right' ? '...' : getKeyLabel(gameUI.keybinds.right)}
                  </button>
                </div>
              </div>
            </div>

            <!-- Acciones Principales y Disparo -->
            <div class="controls-card">
              <h4 class="card-title">Acciones Principales y Disparo</h4>
              <div class="grid-2col">
                <div class="bind-row">
                  <div>
                    <span class="bind-name">Patear / Remate</span>
                    <small class="bind-hint">Contacto balístico o pase (admite Click)</small>
                  </div>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'kick'}
                    onmousedown={(e) => { if (rebindingAction !== 'kick') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'kick') startRebind('kick'); }}
                  >
                    {rebindingAction === 'kick' ? '...' : getKeyLabel(gameUI.keybinds.kick)}
                  </button>
                </div>

                <div class="bind-row">
                  <div>
                    <span class="bind-name">Turbo / Sprint</span>
                    <small class="bind-hint">Velocidad extra constante</small>
                  </div>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'turbo'}
                    onmousedown={(e) => { if (rebindingAction !== 'turbo') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'turbo') startRebind('turbo'); }}
                  >
                    {rebindingAction === 'turbo' ? '...' : getKeyLabel(gameUI.keybinds.turbo)}
                  </button>
                </div>

                <div class="bind-row">
                  <div>
                    <span class="bind-name">Dash (Impulso)</span>
                    <small class="bind-hint">Impulso explosivo con Estela</small>
                  </div>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'dash'}
                    onmousedown={(e) => { if (rebindingAction !== 'dash') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'dash') startRebind('dash'); }}
                  >
                    {rebindingAction === 'dash' ? '...' : getKeyLabel(gameUI.keybinds.dash)}
                  </button>
                </div>

                <div class="bind-row">
                  <div>
                    <span class="bind-name">Enfocar Balón (Mantener)</span>
                    <small class="bind-hint">Centra la cámara en el balón</small>
                  </div>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'focusBall'}
                    onmousedown={(e) => { if (rebindingAction !== 'focusBall') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'focusBall') startRebind('focusBall'); }}
                  >
                    {rebindingAction === 'focusBall' ? '...' : getKeyLabel(gameUI.keybinds.focusBall)}
                  </button>
                </div>

                <div class="bind-row">
                  <div>
                    <span class="bind-name">Curva Magnus Izquierda</span>
                    <small class="bind-hint">Efecto con giro antihorario</small>
                  </div>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'curveLeft'}
                    onmousedown={(e) => { if (rebindingAction !== 'curveLeft') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'curveLeft') startRebind('curveLeft'); }}
                  >
                    {rebindingAction === 'curveLeft' ? '...' : getKeyLabel(gameUI.keybinds.curveLeft)}
                  </button>
                </div>

                <div class="bind-row">
                  <div>
                    <span class="bind-name">Curva Magnus Derecha</span>
                    <small class="bind-hint">Efecto con giro horario</small>
                  </div>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'curveRight'}
                    onmousedown={(e) => { if (rebindingAction !== 'curveRight') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'curveRight') startRebind('curveRight'); }}
                  >
                    {rebindingAction === 'curveRight' ? '...' : getKeyLabel(gameUI.keybinds.curveRight)}
                  </button>
                </div>
              </div>
            </div>

            <!-- Subsección: Interacción con la interfaz -->
            <div class="controls-card">
              <h4 class="card-title">Interacción con la interfaz</h4>
              <div class="grid-2col">
                <div class="bind-row">
                  <div>
                    <span class="bind-name">Pausar partida</span>
                    <small class="bind-hint">Congelar o reanudar el juego</small>
                  </div>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'pause'}
                    onmousedown={(e) => { if (rebindingAction !== 'pause') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'pause') startRebind('pause'); }}
                  >
                    {rebindingAction === 'pause' ? '...' : getKeyLabel(gameUI.keybinds.pause)}
                  </button>
                </div>

                <div class="bind-row">
                  <div>
                    <span class="bind-name">Abrir menú / Cancelar</span>
                    <small class="bind-hint">Cerrar modales o pausar</small>
                  </div>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'menu'}
                    onmousedown={(e) => { if (rebindingAction !== 'menu') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'menu') startRebind('menu'); }}
                  >
                    {rebindingAction === 'menu' ? '...' : getKeyLabel(gameUI.keybinds.menu)}
                  </button>
                </div>

                <div class="bind-row">
                  <div>
                    <span class="bind-name">Interactuar con el chat</span>
                    <small class="bind-hint">Abrir o enviar mensajes</small>
                  </div>
                  <button
                    type="button"
                    class="key-badge"
                    class:rebinding={rebindingAction === 'chat'}
                    onmousedown={(e) => { if (rebindingAction !== 'chat') e.stopPropagation(); }}
                    onclick={() => { if (rebindingAction !== 'chat') startRebind('chat'); }}
                  >
                    {rebindingAction === 'chat' ? '...' : getKeyLabel(gameUI.keybinds.chat)}
                  </button>
                </div>
              </div>
            </div>
            {:else if gameUI.activeControlsSubTab === 'gamepad'}
            <!-- Subsección: Mando / Controlador (Gamepad Plug & Play) -->
            <div class="controls-card gamepad-controls-card" data-testid="gamepad-controls-section">
              <div class="gamepad-header-row">
                <div>
                  <h4 class="card-title">Mando / Control (Xbox, PlayStation, Genérico)</h4>
                  <small class="bind-hint">
                    Compatible con Stick Izquierdo 360° y Cruceta D-Pad de forma simultánea con teclado y ratón.
                  </small>
                </div>
                <span class="gamepad-status-pill" class:connected={Boolean(connectedGamepadName)}>
                  {connectedGamepadName ? `Conectado: ${connectedGamepadName.slice(0, 26)}` : 'Sin mando detectado'}
                </span>
              </div>

              <div class="gamepad-deadzone-row">
                <div class="setting-copy">
                  <span class="setting-title">Zona muerta del Stick Izquierdo (Deadzone)</span>
                  <span class="setting-desc">Evita micro-movimientos involuntarios por desgaste del joystick</span>
                </div>
                <div class="gamepad-slider-wrap">
                  <input
                    type="range"
                    class="custom-slider"
                    min="0.05"
                    max="0.4"
                    step="0.01"
                    style="--val-percent: {Math.round(((gameUI.settings.gamepadDeadzone - 0.05) / 0.35) * 100)}%;"
                    value={gameUI.settings.gamepadDeadzone}
                    oninput={(e) => {
                      gameUI.settings.gamepadDeadzone = Number((e.currentTarget as HTMLInputElement).value);
                      gameUI.saveSettings();
                    }}
                  />
                  <span class="channel-val">{Math.round(gameUI.settings.gamepadDeadzone * 100)}%</span>
                </div>
              </div>

              <div class="grid-2col">
                {#each GAMEPAD_BIND_ITEMS as gItem (gItem.action)}
                  <div class="bind-row">
                    <div>
                      <span class="bind-name">{gItem.label}</span>
                      <small class="bind-hint">{gItem.hint}</small>
                    </div>
                    <button
                      type="button"
                      class="key-badge"
                      class:rebinding={rebindingGamepadAction === gItem.action}
                      data-testid="gamepad-bind-{gItem.action}"
                      onclick={() => startGamepadRebind(gItem.action)}
                    >
                      {rebindingGamepadAction === gItem.action
                        ? 'Pulsa botón...'
                        : getKeyLabel(gameUI.settings.gamepadBinds[gItem.action])}
                    </button>
                  </div>
                {/each}
              </div>

              <div class="gamepad-actions-footer">
                <button type="button" class="btn-hud-reset" onclick={handleResetGamepad}>
                  ↺ Restaurar botones de mando
                </button>
              </div>
            </div>
            {:else}
            <!-- Subsección: Controles Táctiles y HUD Móvil -->
            <div class="controls-card mobile-controls-card" data-testid="mobile-controls-section">
              <div class="mobile-controls-header">
                <div>
                  <h4 class="card-title">Controles Táctiles y HUD Móvil</h4>
                  <small class="bind-hint">
                    Configura el joystick virtual, botones de acción multitáctil, vibración háptica y disposición del HUD en pantalla horizontal.
                  </small>
                </div>
              </div>

              <div class="mobile-controls-stack">
                <!-- 1. Modo de Controles Táctiles (mobileControlsEnabled) -->
                <div class="mobile-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Modo de Controles Táctiles</span>
                    <span class="setting-desc">Activa automáticamente en dispositivos móviles o fuerza su visibilidad</span>
                  </div>
                  <div class="segmented-pills" role="group" aria-label="Modo de Controles Táctiles">
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.mobileControlsEnabled === 'auto'}
                      onclick={() => setMobileControlsEnabled('auto')}
                    >
                      Automático
                    </button>
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.mobileControlsEnabled === 'on'}
                      onclick={() => setMobileControlsEnabled('on')}
                    >
                      Siempre Activo
                    </button>
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.mobileControlsEnabled === 'off'}
                      onclick={() => setMobileControlsEnabled('off')}
                    >
                      Desactivado
                    </button>
                  </div>
                </div>

                <!-- 2. Modo de Movimiento del Joystick (mobileJoystickMode) -->
                <div class="mobile-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Modo de Movimiento del Joystick</span>
                    <span class="setting-desc">Vector analógico continuo 360° o cruceta digital de 8 direcciones</span>
                  </div>
                  <div class="segmented-pills" role="group" aria-label="Modo de Movimiento del Joystick">
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.mobileJoystickMode === '360'}
                      onclick={() => setMobileJoystickMode('360')}
                    >
                      Analógico 360°
                    </button>
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.mobileJoystickMode === '8dir'}
                      onclick={() => setMobileJoystickMode('8dir')}
                    >
                      8 Direcciones Clásicas
                    </button>
                  </div>
                </div>

                <!-- 3. Anclaje del Joystick (mobileJoystickAnchor) -->
                <div class="mobile-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Anclaje del Joystick</span>
                    <span class="setting-desc">Centro fijo en la esquina inferior izquierda o aparición donde apoyes el pulgar</span>
                  </div>
                  <div class="segmented-pills" role="group" aria-label="Anclaje del Joystick">
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.mobileJoystickAnchor === 'fixed'}
                      onclick={() => setMobileJoystickAnchor('fixed')}
                    >
                      Fijo en esquina inferior izq.
                    </button>
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.mobileJoystickAnchor === 'dynamic'}
                      onclick={() => setMobileJoystickAnchor('dynamic')}
                    >
                      Dinámico al apoyar el pulgar
                    </button>
                  </div>
                </div>

                <!-- 4. Activación de Turbo (mobileTurboMode) -->
                <div class="mobile-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Activación de Turbo</span>
                    <span class="setting-desc">Mantener pulsado para esprintar o alternar con un toque</span>
                  </div>
                  <div class="segmented-pills" role="group" aria-label="Activación de Turbo">
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.mobileTurboMode === 'hold'}
                      onclick={() => setMobileTurboMode('hold')}
                    >
                      Mantener pulsado
                    </button>
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.mobileTurboMode === 'toggle'}
                      onclick={() => setMobileTurboMode('toggle')}
                    >
                      Interruptor / Toque
                    </button>
                  </div>
                </div>

                <!-- 5. Tamaño de Controles (mobileHudScale: 0.70 - 1.40, step 0.05) -->
                <div class="slider-block">
                  <div class="slider-meta">
                    <div class="setting-copy">
                      <span class="setting-title">Tamaño de Controles</span>
                      <span class="setting-desc">Escala general del joystick y botones de acción (70% - 140%)</span>
                    </div>
                    <strong class="param-val-pill">{mobileHudScalePercent}%</strong>
                  </div>
                  <div class="zoom-stepper-control">
                    <button
                      type="button"
                      class="zoom-step-btn"
                      aria-label="Reducir tamaño de controles"
                      disabled={mobileHudScaleValue <= 0.70}
                      onclick={() => {
                        soundFX.playUIClick();
                        setMobileHudScale(mobileHudScaleValue - 0.05);
                      }}
                    >-</button>
                    <input
                      type="range"
                      class="custom-slider"
                      aria-label="Tamaño de Controles"
                      min="0.70"
                      max="1.40"
                      step="0.05"
                      style:--val-percent="{((mobileHudScaleValue - 0.70) / (1.40 - 0.70)) * 100}%"
                      value={mobileHudScaleValue}
                      oninput={(e) => {
                        setMobileHudScale(Number((e.currentTarget as HTMLInputElement).value));
                      }}
                    />
                    <button
                      type="button"
                      class="zoom-step-btn"
                      aria-label="Aumentar tamaño de controles"
                      disabled={mobileHudScaleValue >= 1.40}
                      onclick={() => {
                        soundFX.playUIClick();
                        setMobileHudScale(mobileHudScaleValue + 0.05);
                      }}
                    >+</button>
                  </div>
                </div>

                <!-- 6. Opacidad del HUD Táctil (mobileHudOpacity: 20 - 100, step 5) -->
                <div class="slider-block">
                  <div class="slider-meta">
                    <div class="setting-copy">
                      <span class="setting-title">Opacidad del HUD Táctil</span>
                      <span class="setting-desc">Transparencia visual de los botones táctiles en partido (20% - 100%)</span>
                    </div>
                    <strong class="param-val-pill">{mobileHudOpacityPercent}%</strong>
                  </div>
                  <div class="zoom-stepper-control">
                    <button
                      type="button"
                      class="zoom-step-btn"
                      aria-label="Reducir opacidad del HUD táctil"
                      disabled={mobileHudOpacityPercent <= 20}
                      onclick={() => {
                        soundFX.playUIClick();
                        setMobileHudOpacityPercent(mobileHudOpacityPercent - 5);
                      }}
                    >-</button>
                    <input
                      type="range"
                      class="custom-slider"
                      aria-label="Opacidad del HUD Táctil"
                      min="20"
                      max="100"
                      step="5"
                      style:--val-percent="{((mobileHudOpacityPercent - 20) / (100 - 20)) * 100}%"
                      value={mobileHudOpacityPercent}
                      oninput={(e) => {
                        setMobileHudOpacityPercent(Number((e.currentTarget as HTMLInputElement).value));
                      }}
                    />
                    <button
                      type="button"
                      class="zoom-step-btn"
                      aria-label="Aumentar opacidad del HUD táctil"
                      disabled={mobileHudOpacityPercent >= 100}
                      onclick={() => {
                        soundFX.playUIClick();
                        setMobileHudOpacityPercent(mobileHudOpacityPercent + 5);
                      }}
                    >+</button>
                  </div>
                </div>

                <!-- 7. Vibración Háptica (mobileHapticsEnabled) -->
                <div class="mobile-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Vibración Háptica</span>
                    <span class="setting-desc">Respuesta táctil al patear, activar Dash/Turbo o marcar gol</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Vibración Háptica">
                      <input
                        type="checkbox"
                        checked={gameUI.settings.mobileHapticsEnabled !== false}
                        onchange={handleMobileHapticsToggle}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>

                <!-- 8. Personalización de Posiciones del HUD -->
                <div class="mobile-hud-layout-box">
                  <div class="setting-copy">
                    <span class="setting-title">Personalización de Posiciones del HUD</span>
                    <span class="setting-desc">Arrastra libremente cada botón en pantalla o vuelve a la disposición del boceto original</span>
                  </div>
                  <div class="mobile-hud-actions-row">
                    <button
                      type="button"
                      class="btn-hud-edit"
                      onclick={handleOpenMobileHudEditor}
                    >
                      Editar posición de botones en pantalla
                    </button>
                    <button
                      type="button"
                      class="btn-hud-reset"
                      onclick={handleResetMobileCustomLayout}
                    >
                      Restablecer al boceto original
                    </button>
                  </div>
                </div>
              </div>
            </div>
            {/if}
          </div>

          <!-- Footer con reset -->
          <div class="pane-footer">
            <button
              type="button"
              class="btn-reset"
              onclick={handleResetControls}
            >
              ↺ Restablecer controles por defecto
            </button>
          </div>
        </div>

      <!-- ======================================================== -->
      <!-- SECCIÓN 2: SONIDO                                        -->
      <!-- ======================================================== -->
      {:else if activeTab === 'audio'}
        <div class="tab-pane">
          <div class="section-header-row">
            <h3 class="section-heading">Audio y Efectos Sonoros</h3>
          </div>

          <div class="settings-scroll-area">
            <!-- Full-Width Master Volume Card con switch de "Silenciar todo" integrado -->
            <div class="master-volume-card">
              <div class="master-header">
                <div class="master-title-box">
                  <span class="master-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#00e5ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </svg>
                  </span>
                  <div>
                    <strong class="master-title">Audio General (Master)</strong>
                    <span class="master-desc">Control maestro de ganancia acústica</span>
                  </div>
                </div>

                <div class="mute-all-toggle-wrap">
                  <span class="mute-label" class:muted-active={gameUI.settings.isMuted}>
                    {gameUI.settings.isMuted ? 'Silenciado' : 'Silenciar todo'}
                  </span>
                  <label class="switch-toggle" aria-label="Silenciar todo el audio">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.isMuted}
                      onchange={(e) => {
                        gameUI.settings.isMuted = (e.currentTarget as HTMLInputElement).checked;
                        soundFX.setMuted(gameUI.settings.isMuted);
                        musicPlayer.syncVolume();
                        gameUI.saveSettings();
                      }}
                    />
                    <span class="toggle-slider mute-slider" class:muted-active={gameUI.settings.isMuted}></span>
                  </label>
                </div>
              </div>

              <div class="master-slider-row">
                <input
                  type="range"
                  class="custom-slider master-slider"
                  min="0"
                  max="1"
                  step="0.01"
                  style="--val-percent: {Math.round(gameUI.settings.masterVolume * 100)}%;"
                  value={gameUI.settings.masterVolume}
                  oninput={(e) => {
                    gameUI.settings.masterVolume = Number((e.currentTarget as HTMLInputElement).value);
                    soundFX.setMasterVolume(gameUI.settings.masterVolume);
                    musicPlayer.syncVolume();
                    gameUI.saveSettings();
                  }}
                />
                <span class="volume-percent-large">{Math.round(gameUI.settings.masterVolume * 100)}%</span>
              </div>
            </div>

            <!-- Grupos secundarios en Rejilla de 2 Columnas (Desactivados en Mute) -->
            <div class="sound-grid-2col" class:sound-disabled={gameUI.settings.isMuted}>
              <!-- COLUMNA 1: Chat y Social -->
              <div class="channel-card">
                <div class="channel-header">
                  <div class="channel-info">
                    <span class="channel-name">Chat y Social</span>
                    <span class="channel-desc">Mensajes, menciones y emotes</span>
                  </div>
                  <div class="channel-actions">
                    <span class="channel-val">{Math.round(gameUI.settings.chatVolume * 100)}%</span>
                    <button
                      type="button"
                      class="accordion-btn"
                      onclick={() => (showChatAccordion = !showChatAccordion)}
                      title="Opciones individuales de chat"
                    >
                      {showChatAccordion ? '▲ Menos' : '▼ Opciones'}
                    </button>
                  </div>
                </div>

                <input
                  type="range"
                  class="custom-slider"
                  min="0"
                  max="1"
                  step="0.01"
                  style="--val-percent: {Math.round(gameUI.settings.chatVolume * 100)}%;"
                  value={gameUI.settings.chatVolume}
                  oninput={(e) => {
                    gameUI.settings.chatVolume = Number((e.currentTarget as HTMLInputElement).value);
                    gameUI.saveSettings();
                  }}
                />

                {#if showChatAccordion}
                  <div class="subtoggles-box">
                    <div class="subtoggle-row">
                      <span>Notificación chat</span>
                      <label class="switch-toggle mini" aria-label="Notificación chat">
                        <input
                          type="checkbox"
                          checked={gameUI.settings.chatNormalSoundEnabled}
                          onchange={(e) => {
                            gameUI.settings.chatNormalSoundEnabled = (e.currentTarget as HTMLInputElement).checked;
                            gameUI.saveSettings();
                          }}
                        />
                        <span class="toggle-slider"></span>
                      </label>
                    </div>

                    <div class="subtoggle-row">
                      <span>Menciones</span>
                      <label class="switch-toggle mini" aria-label="Menciones">
                        <input
                          type="checkbox"
                          checked={gameUI.settings.chatMentionSoundEnabled}
                          onchange={(e) => {
                            gameUI.settings.chatMentionSoundEnabled = (e.currentTarget as HTMLInputElement).checked;
                            gameUI.saveSettings();
                          }}
                        />
                        <span class="toggle-slider"></span>
                      </label>
                    </div>

                    <div class="subtoggle-row">
                      <span>Emotes</span>
                      <label class="switch-toggle mini" aria-label="Emotes">
                        <input
                          type="checkbox"
                          checked={gameUI.settings.chatEmotesSoundEnabled}
                          onchange={(e) => {
                            gameUI.settings.chatEmotesSoundEnabled = (e.currentTarget as HTMLInputElement).checked;
                            gameUI.saveSettings();
                          }}
                        />
                        <span class="toggle-slider"></span>
                      </label>
                    </div>

                    <div class="subtoggle-row">
                      <span>Silenciar avisos de Chat Global durante partidos</span>
                      <label class="switch-toggle mini" aria-label="Silenciar avisos de Chat Global durante partidos">
                        <input
                          type="checkbox"
                          checked={gameUI.settings.muteGlobalChatInMatch}
                          onchange={(e) => {
                            gameUI.settings.muteGlobalChatInMatch = (e.currentTarget as HTMLInputElement).checked;
                            gameUI.saveSettings();
                          }}
                        />
                        <span class="toggle-slider"></span>
                      </label>
                    </div>
                  </div>
                {/if}
              </div>

              <!-- COLUMNA 2: SFX + Entorno -->
              <div class="col-sfx-env">
                <!-- SFX Card -->
                <div class="channel-card">
                  <div class="channel-header">
                    <div class="channel-info">
                      <span class="channel-name">Efectos (SFX)</span>
                      <span class="channel-desc">Impactos mecánicos y balísticos</span>
                    </div>
                    <div class="channel-actions">
                      <span class="channel-val">{Math.round(gameUI.settings.sfxVolume * 100)}%</span>
                      <button
                        type="button"
                        class="accordion-btn"
                        onclick={() => (showSfxAccordion = !showSfxAccordion)}
                        title="Opciones individuales de SFX"
                      >
                        {showSfxAccordion ? '▲ Menos' : '▼ Opciones'}
                      </button>
                    </div>
                  </div>

                  <input
                    type="range"
                    class="custom-slider"
                    min="0"
                    max="1"
                    step="0.01"
                    style="--val-percent: {Math.round(gameUI.settings.sfxVolume * 100)}%;"
                    value={gameUI.settings.sfxVolume}
                    oninput={(e) => {
                      gameUI.settings.sfxVolume = Number((e.currentTarget as HTMLInputElement).value);
                      gameUI.saveSettings();
                    }}
                  />

                  {#if showSfxAccordion}
                    <div class="subtoggles-box">
                      <div class="subtoggle-row">
                        <span>Disparo / Remate</span>
                        <label class="switch-toggle mini" aria-label="Disparo / Remate">
                          <input
                            type="checkbox"
                            checked={gameUI.settings.kickSoundEnabled}
                            onchange={(e) => {
                              gameUI.settings.kickSoundEnabled = (e.currentTarget as HTMLInputElement).checked;
                              gameUI.saveSettings();
                            }}
                          />
                          <span class="toggle-slider"></span>
                        </label>
                      </div>

                      <div class="subtoggle-row">
                        <span>Postes</span>
                        <label class="switch-toggle mini" aria-label="Postes">
                          <input
                            type="checkbox"
                            checked={gameUI.settings.postHitSoundEnabled}
                            onchange={(e) => {
                              gameUI.settings.postHitSoundEnabled = (e.currentTarget as HTMLInputElement).checked;
                              gameUI.saveSettings();
                            }}
                          />
                          <span class="toggle-slider"></span>
                        </label>
                      </div>
                    </div>
                  {/if}
                </div>

                <!-- Entorno Card -->
                <div class="channel-card">
                  <div class="channel-header">
                    <div class="channel-info">
                      <span class="channel-name">Entorno</span>
                      <span class="channel-desc">Silbato, ovaciones y ambiente</span>
                    </div>
                    <div class="channel-actions">
                      <span class="channel-val">{Math.round(gameUI.settings.envVolume * 100)}%</span>
                      <button
                        type="button"
                        class="accordion-btn"
                        onclick={() => (showEnvAccordion = !showEnvAccordion)}
                        title="Opciones individuales de entorno"
                      >
                        {showEnvAccordion ? '▲ Menos' : '▼ Opciones'}
                      </button>
                    </div>
                  </div>

                  <input
                    type="range"
                    class="custom-slider"
                    min="0"
                    max="1"
                    step="0.01"
                    style="--val-percent: {Math.round(gameUI.settings.envVolume * 100)}%;"
                    value={gameUI.settings.envVolume}
                    oninput={(e) => {
                      gameUI.settings.envVolume = Number((e.currentTarget as HTMLInputElement).value);
                      gameUI.saveSettings();
                    }}
                  />

                  {#if showEnvAccordion}
                    <div class="subtoggles-box">
                      <div class="subtoggle-row">
                        <span>Silbato</span>
                        <label class="switch-toggle mini" aria-label="Silbato">
                          <input
                            type="checkbox"
                            checked={gameUI.settings.whistleSoundEnabled}
                            onchange={(e) => {
                              gameUI.settings.whistleSoundEnabled = (e.currentTarget as HTMLInputElement).checked;
                              gameUI.saveSettings();
                            }}
                          />
                          <span class="toggle-slider"></span>
                        </label>
                      </div>

                      <div class="subtoggle-row">
                        <span>Bocina de gol</span>
                        <label class="switch-toggle mini" aria-label="Bocina de gol">
                          <input
                            type="checkbox"
                            checked={gameUI.settings.goalSoundEnabled}
                            onchange={(e) => {
                              gameUI.settings.goalSoundEnabled = (e.currentTarget as HTMLInputElement).checked;
                              gameUI.saveSettings();
                            }}
                          />
                          <span class="toggle-slider"></span>
                        </label>
                      </div>

                      <div class="subtoggle-row">
                        <span>Gradas / Ovación</span>
                        <label class="switch-toggle mini" aria-label="Gradas y ovación">
                          <input
                            type="checkbox"
                            checked={gameUI.settings.crowdSoundEnabled}
                            onchange={(e) => {
                              gameUI.settings.crowdSoundEnabled = (e.currentTarget as HTMLInputElement).checked;
                              gameUI.saveSettings();
                            }}
                          />
                          <span class="toggle-slider"></span>
                        </label>
                      </div>

                      <div class="subtoggle-row">
                        <span>Ambiente</span>
                        <label class="switch-toggle mini" aria-label="Ambiente">
                          <input
                            type="checkbox"
                            checked={gameUI.settings.ambientSoundEnabled}
                            onchange={(e) => {
                              gameUI.settings.ambientSoundEnabled = (e.currentTarget as HTMLInputElement).checked;
                              gameUI.saveSettings();
                            }}
                          />
                          <span class="toggle-slider"></span>
                        </label>
                      </div>
                    </div>
                  {/if}
                </div>
              </div>
            </div>

            <!-- Reproductor de Música (carpeta musica/) -->
            <div class="channel-card music-player-card" data-testid="music-player-card">
              <div class="channel-header">
                <div class="channel-info">
                  <span class="channel-name">Música de Fondo (carpeta <code>musica/</code>)</span>
                  <span class="channel-desc">
                    {musicPlayer.currentTrack
                      ? `Sonando: ${musicPlayer.currentTrack.title}`
                      : musicPlayer.tracks.length > 0
                        ? `${musicPlayer.tracks.length} pista(s) disponible(s)`
                        : 'Coloca archivos .mp3/.ogg/.wav en la carpeta musica/'}
                  </span>
                </div>
                <div class="channel-actions">
                  <span class="channel-val">{Math.round(gameUI.settings.musicVolume * 100)}%</span>
                </div>
              </div>

              <input
                type="range"
                class="custom-slider"
                min="0"
                max="1"
                step="0.01"
                style="--val-percent: {Math.round(gameUI.settings.musicVolume * 100)}%;"
                value={gameUI.settings.musicVolume}
                oninput={(e) => {
                  gameUI.settings.musicVolume = Number((e.currentTarget as HTMLInputElement).value);
                  musicPlayer.syncVolume();
                  gameUI.saveSettings();
                }}
              />

              <div class="music-controls-row">
                <div class="music-transport-btns">
                  <button
                    type="button"
                    class="accordion-btn"
                    onclick={() => {
                      soundFX.playUIClick();
                      void musicPlayer.prevTrack();
                    }}
                    title="Pista anterior"
                  >
                    ⏮
                  </button>
                  <button
                    type="button"
                    class="accordion-btn music-play-btn"
                    onclick={() => {
                      soundFX.playUIClick();
                      void musicPlayer.togglePlay();
                    }}
                  >
                    {musicPlayer.isPlaying ? '⏸ Pausar' : '▶ Reproducir'}
                  </button>
                  <button
                    type="button"
                    class="accordion-btn"
                    onclick={() => {
                      soundFX.playUIClick();
                      void musicPlayer.nextTrack();
                    }}
                    title="Siguiente pista"
                  >
                    ⏭
                  </button>
                  <button
                    type="button"
                    class="accordion-btn"
                    onclick={() => {
                      soundFX.playUIClick();
                      void musicPlayer.refreshTracks();
                    }}
                    title="Recargar carpeta musica/"
                  >
                    ↻
                  </button>
                </div>

                <div class="music-toggles-inline">
                  <label class="music-inline-check">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.musicEnabled}
                      onchange={(e) => {
                        gameUI.settings.musicEnabled = (e.currentTarget as HTMLInputElement).checked;
                        if (!gameUI.settings.musicEnabled) musicPlayer.pause();
                        else musicPlayer.syncVolume();
                        gameUI.saveSettings();
                      }}
                    />
                    <span>Activar música</span>
                  </label>
                  <label class="music-inline-check">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.musicInMatch}
                      onchange={(e) => {
                        gameUI.settings.musicInMatch = (e.currentTarget as HTMLInputElement).checked;
                        musicPlayer.syncVolume();
                        gameUI.saveSettings();
                      }}
                    />
                    <span>Sonar durante partido</span>
                  </label>
                </div>
              </div>

              {#if musicPlayer.tracks.length > 0}
                <div class="music-track-pills">
                  {#each musicPlayer.tracks as track, idx (track.url)}
                    <button
                      type="button"
                      class="music-track-pill"
                      class:active={musicPlayer.currentTrack?.url === track.url}
                      onclick={() => {
                        soundFX.playUIClick();
                        void musicPlayer.play(idx);
                      }}
                    >
                      {track.title}
                    </button>
                  {/each}
                </div>
              {/if}
            </div>
          </div>
        </div>

      <!-- ======================================================== -->
      <!-- SECCIÓN 3: VIDEO Y GRÁFICOS                              -->
      <!-- ======================================================== -->
      {:else if activeTab === 'video'}
        <div class="tab-pane">
          <div class="section-header-row">
            <h3 class="section-heading">Video y Gráficos</h3>
          </div>

          <div class="settings-scroll-area video-cards-stack">
            <!-- TARJETA 1: CÁMARA Y RENDIMIENTO -->
            <section class="graphics-card video-section-card" aria-labelledby="video-card-camera">
              <div class="video-card-head">
                <span class="video-card-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                    <circle cx="12" cy="13" r="4"></circle>
                  </svg>
                </span>
                <div>
                  <h4 id="video-card-camera" class="card-title">Cámara y Rendimiento</h4>
                  <p class="video-card-sub">Óptica de cancha, tasa de refresco y compensación visual de red</p>
                </div>
              </div>

              <!-- Zoom de la cámara -->
              <div class="slider-block">
                <div class="slider-meta">
                  <div class="setting-copy">
                    <span class="setting-title label-with-tooltip">
                      Zoom de la cámara
                      <span
                        class="info-tooltip-wrapper"
                        tabindex="0"
                        role="button"
                        aria-label="Info zoom"
                        use:tooltip={"Nivel de magnificación de la cámara respecto a la acción"}
                      >
                        <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="16" x2="12" y2="12"></line>
                          <line x1="12" y1="8" x2="12.01" y2="8"></line>
                        </svg>
                      </span>
                    </span>
                    <span class="setting-desc">Ajusta cuánto campo abarca tu vista durante el partido</span>
                  </div>
                  <strong class="param-val-pill">{gameUI.settings.cameraZoom.toFixed(2)}x ({Math.round(gameUI.settings.cameraZoom * 100)}%)</strong>
                </div>

                <div class="zoom-stepper-control">
                  <button
                    type="button"
                    class="zoom-step-btn"
                    aria-label="Reducir zoom 0.05x"
                    disabled={gameUI.settings.cameraZoom <= 0.40}
                    onclick={() => {
                      const next = Math.max(0.40, Math.round((gameUI.settings.cameraZoom - 0.05) * 100) / 100);
                      gameUI.settings.cameraZoom = next;
                      gameUI.saveSettings();
                    }}
                  >-</button>
                  <input
                    type="range"
                    class="custom-slider"
                    min="0.40"
                    max="2.50"
                    step="0.05"
                    style:--val-percent="{((gameUI.settings.cameraZoom - 0.40) / (2.50 - 0.40)) * 100}%"
                    value={gameUI.settings.cameraZoom}
                    oninput={(e) => {
                      const val = Math.max(0.40, Math.min(2.50, Number((e.currentTarget as HTMLInputElement).value)));
                      gameUI.settings.cameraZoom = val;
                      gameUI.saveSettings();
                    }}
                  />
                  <button
                    type="button"
                    class="zoom-step-btn"
                    aria-label="Aumentar zoom 0.05x"
                    disabled={gameUI.settings.cameraZoom >= 2.50}
                    onclick={() => {
                      const next = Math.min(2.50, Math.round((gameUI.settings.cameraZoom + 0.05) * 100) / 100);
                      gameUI.settings.cameraZoom = next;
                      gameUI.saveSettings();
                    }}
                  >+</button>
                </div>

                <div class="zoom-presets-row">
                  {#each [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5] as preset}
                    <button
                      type="button"
                      class="zoom-preset-chip"
                      class:active={Math.abs(gameUI.settings.cameraZoom - preset) < 0.02}
                      onclick={() => {
                        gameUI.settings.cameraZoom = preset;
                        gameUI.saveSettings();
                      }}
                    >{preset}x</button>
                  {/each}
                </div>
              </div>

              <div class="card-inner-divider"></div>

              <!-- Límite de FPS -->
              <div class="video-setting-row wrap-on-narrow">
                <div class="setting-copy">
                  <span class="setting-title label-with-tooltip">
                    Límite de FPS
                    <span
                      class="info-tooltip-wrapper"
                      tabindex="0"
                      role="button"
                      aria-label="Info límite de FPS"
                      use:tooltip={"Limita la frecuencia de renderizado visual sin alterar el paso físico fijo de 60 Hz."}
                    >
                      <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="16" x2="12" y2="12"></line>
                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                      </svg>
                    </span>
                  </span>
                  <span class="setting-desc">Frecuencia máxima de cuadros por segundo (Ilimitado usa el refresco nativo)</span>
                </div>
                <div class="setting-control">
                  <div class="segmented-pills fps-pills" role="group" aria-label="Límite de FPS">
                    {#each FPS_CAP_OPTIONS as opt (opt.value)}
                      <button
                        type="button"
                        class="seg-pill"
                        class:active={(gameUI.settings.fpsCap ?? 0) === opt.value}
                        onclick={() => setFpsCap(opt.value)}
                      >
                        {opt.label}
                      </button>
                    {/each}
                  </div>
                </div>
              </div>

              <div class="card-inner-divider"></div>

              <!-- Extrapolación automática inteligente -->
              <div class="video-setting-row">
                <div class="setting-copy">
                  <span class="setting-title label-with-tooltip">
                    Extrapolación automática (según ping)
                    <span
                      class="info-tooltip-wrapper"
                      tabindex="0"
                      role="button"
                      aria-label="Info extrapolación automática"
                      use:tooltip={"Calcula dinámicamente la extrapolación física real (0 a 85 ms) según tu RTT, proyectando trayectorias y rebotes con @legacyx/core sin alterar al Host."}
                    >
                      <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="16" x2="12" y2="12"></line>
                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                      </svg>
                    </span>
                  </span>
                  <span class="setting-desc">Ajusta automáticamente la extrapolación física real según tu latencia en sala</span>
                </div>
                <div class="setting-control auto-extrap-controls">
                  {#if gameUI.settings.autoExtrapolation !== false}
                    <span class="val-badge auto-extrap-badge">Auto: {gameUI.effectiveExtrapolationMs} ms</span>
                  {/if}
                  <label class="switch-toggle" aria-label="Extrapolación automática (según ping)">
                    <input
                      id="toggle-auto-extrapolation"
                      type="checkbox"
                      checked={gameUI.settings.autoExtrapolation !== false}
                      onchange={(e) => {
                        soundFX.playUIClick();
                        gameUI.saveSettings({ autoExtrapolation: (e.currentTarget as HTMLInputElement).checked });
                      }}
                    />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <!-- Extrapolación manual (0 - 250 ms) -->
              <div class="slider-block" class:control-dimmed={gameUI.settings.autoExtrapolation !== false}>
                <div class="slider-meta">
                  <div class="setting-copy">
                    <span class="setting-title label-with-tooltip">
                      Extrapolación manual (0 - 250 ms)
                      <span
                        class="info-tooltip-wrapper"
                        tabindex="0"
                        role="button"
                        aria-label="Info extrapolación"
                        use:tooltip={"Ejecuta extrapolación física real (0 a 250 ms) con @legacyx/core sobre paredes y postes sin alterar el estado del Host ni disparar eventos falsos. Comando rápido: /extrapolation <0-250>"}
                      >
                        <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="16" x2="12" y2="12"></line>
                          <line x1="12" y1="8" x2="12.01" y2="8"></line>
                        </svg>
                      </span>
                    </span>
                    <span class="setting-desc">Desactiva el modo automático para fijar un adelanto manual en milisegundos</span>
                  </div>
                  <div class="extrap-stepper-group">
                    <button
                      type="button"
                      class="extrap-step-btn"
                      aria-label="Reducir extrapolación 5 ms"
                      disabled={gameUI.settings.autoExtrapolation !== false || gameUI.extrapolationMs <= 0}
                      onclick={() => {
                        soundFX.playUIClick();
                        gameUI.setExtrapolationMs(gameUI.extrapolationMs - 5);
                      }}
                    >
                      −
                    </button>
                    <input
                      id="input-extrapolation-ms"
                      type="number"
                      class="extrap-number-input"
                      min="0"
                      max="250"
                      step="5"
                      aria-label="Extrapolación en milisegundos"
                      disabled={gameUI.settings.autoExtrapolation !== false}
                      value={gameUI.extrapolationMs}
                      oninput={(e) => {
                        const raw = Number((e.currentTarget as HTMLInputElement).value);
                        if (Number.isFinite(raw)) {
                          gameUI.setExtrapolationMs(raw);
                        }
                      }}
                    />
                    <span class="extrap-unit-badge">ms</span>
                    <button
                      type="button"
                      class="extrap-step-btn"
                      aria-label="Aumentar extrapolación 5 ms"
                      disabled={gameUI.settings.autoExtrapolation !== false || gameUI.extrapolationMs >= 250}
                      onclick={() => {
                        soundFX.playUIClick();
                        gameUI.setExtrapolationMs(gameUI.extrapolationMs + 5);
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
                <input
                  id="slider-extrapolation-ms"
                  type="range"
                  class="custom-slider"
                  min="0"
                  max="250"
                  step="5"
                  disabled={gameUI.settings.autoExtrapolation !== false}
                  style:--val-percent="{(gameUI.extrapolationMs / 250) * 100}%"
                  value={gameUI.extrapolationMs}
                  oninput={(e) => {
                    gameUI.setExtrapolationMs(Number((e.currentTarget as HTMLInputElement).value));
                  }}
                />
              </div>
            </section>

            <!-- TARJETA 2: JUGADORES Y EFECTOS VISUALES -->
            <section class="graphics-card video-section-card" aria-labelledby="video-card-players">
              <div class="video-card-head">
                <span class="video-card-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="9"></circle>
                    <path d="M12 3a9 9 0 0 1 6 15.7"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                </span>
                <div>
                  <h4 id="video-card-players" class="card-title">Jugadores y Efectos Visuales</h4>
                  <p class="video-card-sub">Visibilidad de discos, indicadores sociales y efectos sobre el campo</p>
                </div>
              </div>

              <div class="toggles-column video-toggles-list">
                <!-- Ver avatares de cada jugador -->
                <div class="video-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Ver avatares de cada jugador</span>
                    <span class="setting-desc">Al desactivarlo, los discos muestran únicamente el color y diseño de su camiseta.</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Ver avatares de cada jugador">
                      <input
                        type="checkbox"
                        checked={gameUI.settings.showPlayerAvatars !== false}
                        onchange={(e) => {
                          soundFX.playUIClick();
                          gameUI.settings.showPlayerAvatars = (e.currentTarget as HTMLInputElement).checked;
                          gameUI.saveSettings();
                        }}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>

                <!-- Mostrar burbuja de escribiendo -->
                <div class="video-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Mostrar burbuja de escribiendo</span>
                    <span class="setting-desc">Muestra u oculta el indicador sobre el jugador cuando está escribiendo en el chat.</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Mostrar burbuja de escribiendo">
                      <input
                        type="checkbox"
                        checked={gameUI.settings.showTypingIndicator !== false}
                        onchange={(e) => {
                          soundFX.playUIClick();
                          gameUI.settings.showTypingIndicator = (e.currentTarget as HTMLInputElement).checked;
                          gameUI.saveSettings();
                        }}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>

                <!-- Resplandor / Aura en jugadores -->
                <div class="video-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title label-with-tooltip">
                      Resplandor / Aura en jugadores
                      <span
                        class="info-tooltip-wrapper"
                        tabindex="0"
                        role="button"
                        aria-label="Info aura"
                        use:tooltip={"Aura neón distintiva alrededor del disco del jugador"}
                      >
                        <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="16" x2="12" y2="12"></line>
                          <line x1="12" y1="8" x2="12.01" y2="8"></line>
                        </svg>
                      </span>
                    </span>
                    <span class="setting-desc">Halo luminoso alrededor de los discos para distinguir el ritmo en cancha</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Resplandor de jugadores">
                      <input
                        type="checkbox"
                        checked={gameUI.settings.playerGlowEnabled}
                        onchange={(e) => {
                          soundFX.playUIClick();
                          gameUI.settings.playerGlowEnabled = (e.currentTarget as HTMLInputElement).checked;
                          gameUI.saveSettings();
                        }}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>

                <!-- Estela de curva Magnus -->
                <div class="video-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title label-with-tooltip">
                      Estela de curva Magnus
                      <span
                        class="info-tooltip-wrapper"
                        tabindex="0"
                        role="button"
                        aria-label="Info estela"
                        use:tooltip={"Rastro visual curvado al aplicar efecto de giro al balón"}
                      >
                        <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="16" x2="12" y2="12"></line>
                          <line x1="12" y1="8" x2="12.01" y2="8"></line>
                        </svg>
                      </span>
                    </span>
                    <span class="setting-desc">Trayectoria luminosa neón cuando el balón lleva efecto de giro</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Estela de curva Magnus">
                      <input
                        type="checkbox"
                        checked={gameUI.settings.magnusTrailEnabled}
                        onchange={(e) => {
                          soundFX.playUIClick();
                          gameUI.settings.magnusTrailEnabled = (e.currentTarget as HTMLInputElement).checked;
                          gameUI.settings.ballTrailEnabled = gameUI.settings.magnusTrailEnabled;
                          gameUI.saveSettings();
                        }}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>

                <!-- Efecto de fuego en tiros (>950 px/s) -->
                <div class="video-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title label-with-tooltip">
                      Efecto de fuego en tiros (&gt;950 px/s)
                      <span
                        class="info-tooltip-wrapper"
                        tabindex="0"
                        role="button"
                        aria-label="Info fuego"
                        use:tooltip={"Llamas visuales en lanzamientos de alta potencia"}
                      >
                        <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="16" x2="12" y2="12"></line>
                          <line x1="12" y1="8" x2="12.01" y2="8"></line>
                        </svg>
                      </span>
                    </span>
                    <span class="setting-desc">Ignición en el balón al superar los 950 px/s tras un remate potente</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Efecto de fuego">
                      <input
                        type="checkbox"
                        checked={gameUI.settings.fireShotEnabled}
                        onchange={(e) => {
                          soundFX.playUIClick();
                          gameUI.settings.fireShotEnabled = (e.currentTarget as HTMLInputElement).checked;
                          gameUI.saveSettings();
                        }}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>

                <!-- Sacudida de pantalla (Screen shake) -->
                <div class="video-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title label-with-tooltip">
                      Sacudida de pantalla (Screen shake)
                      <span
                        class="info-tooltip-wrapper"
                        tabindex="0"
                        role="button"
                        aria-label="Info screen shake"
                        use:tooltip={"Vibración sutil al impactar postes o marcar gol"}
                      >
                        <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="16" x2="12" y2="12"></line>
                          <line x1="12" y1="8" x2="12.01" y2="8"></line>
                        </svg>
                      </span>
                    </span>
                    <span class="setting-desc">Micro-vibración de cámara en goles y choques con los postes</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Screen shake">
                      <input
                        type="checkbox"
                        checked={gameUI.screenShake}
                        onchange={(e) => {
                          soundFX.playUIClick();
                          gameUI.screenShake = (e.currentTarget as HTMLInputElement).checked;
                        }}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>

                <!-- Etiquetas de Posición Táctica en Cancha (GK / DFC / MC / ST) -->
                <div class="video-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Etiquetas de posición en cancha (GK / DFC / MC / ST)</span>
                    <span class="setting-desc">Muestra una pequeña insignia táctica debajo de cada jugador según su zona asignada</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Etiquetas de posición en cancha">
                      <input
                        type="checkbox"
                        data-testid="toggle-position-tags"
                        checked={gameUI.settings.showPositionTags !== false}
                        onchange={(e) => {
                          soundFX.playUIClick();
                          gameUI.settings.showPositionTags = (e.currentTarget as HTMLInputElement).checked;
                          gameUI.saveSettings();
                        }}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>

                <!-- Mostrar nombres de jugadores en cancha -->
                <div class="video-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Mostrar nombres en cancha</span>
                    <span class="setting-desc">Muestra el apodo del jugador debajo de su disco y encima de su etiqueta de posición</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Mostrar nombres en cancha">
                      <input
                        type="checkbox"
                        data-testid="toggle-player-nicknames"
                        checked={gameUI.settings.showPlayerNicknames !== false}
                        onchange={(e) => {
                          soundFX.playUIClick();
                          gameUI.settings.showPlayerNicknames = (e.currentTarget as HTMLInputElement).checked;
                          gameUI.saveSettings();
                        }}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>

                <!-- Mostrar tarjeta de Ping y FPS -->
                <div class="video-setting-row">
                  <div class="setting-copy">
                    <span class="setting-title">Mostrar tarjeta de Ping y FPS</span>
                    <span class="setting-desc">Muestra el monitor en vivo de latencia (ms) y cuadros por segundo en una esquina durante el partido</span>
                  </div>
                  <div class="setting-control">
                    <label class="switch-toggle" aria-label="Mostrar tarjeta de Ping y FPS">
                      <input
                        type="checkbox"
                        data-testid="toggle-telemetry-card"
                        checked={gameUI.settings.showTelemetryCard === true}
                        onchange={(e) => {
                          soundFX.playUIClick();
                          gameUI.settings.showTelemetryCard = (e.currentTarget as HTMLInputElement).checked;
                          gameUI.saveSettings();
                        }}
                      />
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>
              </div>
            </section>

            <!-- TARJETA 3: INTERFAZ, CHAT Y MINIMAPA -->
            <section class="graphics-card video-section-card" aria-labelledby="video-card-hud">
              <div class="video-card-head">
                <span class="video-card-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2"></rect>
                    <line x1="3" y1="9" x2="21" y2="9"></line>
                    <line x1="9" y1="21" x2="9" y2="9"></line>
                  </svg>
                </span>
                <div>
                  <h4 id="video-card-hud" class="card-title">Interfaz, Chat y Minimapa</h4>
                  <p class="video-card-sub">Transparencias del HUD, radar táctico y avisos en cancha</p>
                </div>
              </div>

              <!-- Opacidad del chat -->
              <div class="slider-block">
                <div class="slider-meta">
                  <div class="setting-copy">
                    <span class="setting-title label-with-tooltip">
                      Opacidad del chat
                      <span
                        class="info-tooltip-wrapper"
                        tabindex="0"
                        role="button"
                        aria-label="Info opacidad chat"
                        use:tooltip={"Transparencia del cuadro de chat durante el partido"}
                      >
                        <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="16" x2="12" y2="12"></line>
                          <line x1="12" y1="8" x2="12.01" y2="8"></line>
                        </svg>
                      </span>
                    </span>
                    <span class="setting-desc">Controla la visibilidad del fondo y mensajes del chat en partido</span>
                  </div>
                  <strong class="param-val-pill">{Math.round(gameUI.settings.chatOpacity)}%</strong>
                </div>
                <input
                  type="range"
                  class="custom-slider"
                  min="10"
                  max="100"
                  step="5"
                  style:--val-percent="{((gameUI.settings.chatOpacity - 10) / 90) * 100}%"
                  value={gameUI.settings.chatOpacity}
                  oninput={(e) => {
                    gameUI.settings.chatOpacity = Number((e.currentTarget as HTMLInputElement).value);
                    gameUI.saveSettings();
                  }}
                />
              </div>

              <div class="card-inner-divider"></div>

              <!-- Minimapa activo -->
              <div class="video-setting-row">
                <div class="setting-copy">
                  <span class="setting-title label-with-tooltip">
                    Minimapa activo
                    <span
                      class="info-tooltip-wrapper"
                      tabindex="0"
                      role="button"
                      aria-label="Info minimapa"
                      use:tooltip={"Radar táctico de posiciones en la esquina de la pantalla"}
                    >
                      <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="16" x2="12" y2="12"></line>
                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                      </svg>
                    </span>
                  </span>
                  <span class="setting-desc">Muestra el radar táctico en tiempo real con jugadores y balón</span>
                </div>
                <div class="setting-control">
                  <label class="switch-toggle" aria-label="Minimapa activo">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.minimapEnabled}
                      onchange={(e) => {
                        soundFX.playUIClick();
                        gameUI.settings.minimapEnabled = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.saveSettings();
                      }}
                    />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <!-- Tamaño del minimapa -->
              <div class="video-setting-row wrap-on-narrow">
                <div class="setting-copy">
                  <span class="setting-title">Tamaño del minimapa</span>
                  <span class="setting-desc">Escala visual del radar en la esquina inferior</span>
                </div>
                <div class="setting-control">
                  <div class="segmented-pills">
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.minimapSize === 'small'}
                      onclick={() => {
                        soundFX.playUIClick();
                        gameUI.settings.minimapSize = 'small';
                        gameUI.saveSettings();
                      }}
                    >
                      Pequeño
                    </button>
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.minimapSize === 'medium'}
                      onclick={() => {
                        soundFX.playUIClick();
                        gameUI.settings.minimapSize = 'medium';
                        gameUI.saveSettings();
                      }}
                    >
                      Mediano
                    </button>
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.minimapSize === 'large'}
                      onclick={() => {
                        soundFX.playUIClick();
                        gameUI.settings.minimapSize = 'large';
                        gameUI.saveSettings();
                      }}
                    >
                      Grande
                    </button>
                  </div>
                </div>
              </div>

              <!-- Cosméticos VFX en Cancha -->
              <div class="video-setting-row wrap-on-narrow">
                <div class="setting-copy">
                  <span class="setting-title">Cosméticos VFX en Cancha</span>
                  <span class="setting-desc">Controla estelas de Turbo, Magnus y Explosiones visibles en partido</span>
                </div>
                <div class="setting-control">
                  <div class="segmented-pills">
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.vfxCosmeticMode === 'all'}
                      onclick={() => {
                        soundFX.playUIClick();
                        gameUI.settings.vfxCosmeticMode = 'all';
                        gameUI.saveSettings();
                      }}
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.vfxCosmeticMode === 'self_only'}
                      onclick={() => {
                        soundFX.playUIClick();
                        gameUI.settings.vfxCosmeticMode = 'self_only';
                        gameUI.saveSettings();
                      }}
                    >
                      Solo míos
                    </button>
                    <button
                      type="button"
                      class="seg-pill"
                      class:active={gameUI.settings.vfxCosmeticMode === 'basic'}
                      onclick={() => {
                        soundFX.playUIClick();
                        gameUI.settings.vfxCosmeticMode = 'basic';
                        gameUI.saveSettings();
                      }}
                    >
                      Básico
                    </button>
                  </div>
                </div>
              </div>

              <!-- Opacidad del minimapa -->
              <div class="slider-block">
                <div class="slider-meta">
                  <div class="setting-copy">
                    <span class="setting-title label-with-tooltip">
                      Opacidad del minimapa
                      <span
                        class="info-tooltip-wrapper"
                        tabindex="0"
                        role="button"
                        aria-label="Info opacidad minimapa"
                        use:tooltip={"Transparencia del radar sobre el campo de juego"}
                      >
                        <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="16" x2="12" y2="12"></line>
                          <line x1="12" y1="8" x2="12.01" y2="8"></line>
                        </svg>
                      </span>
                    </span>
                    <span class="setting-desc">Ajusta la transparencia del radar sobre la cancha</span>
                  </div>
                  <strong class="param-val-pill">{Math.round(gameUI.settings.minimapOpacity)}%</strong>
                </div>
                <input
                  type="range"
                  class="custom-slider"
                  min="10"
                  max="100"
                  step="5"
                  style:--val-percent="{((gameUI.settings.minimapOpacity - 10) / 90) * 100}%"
                  value={gameUI.settings.minimapOpacity}
                  oninput={(e) => {
                    gameUI.settings.minimapOpacity = Number((e.currentTarget as HTMLInputElement).value);
                    gameUI.saveSettings();
                  }}
                />
              </div>

              <!-- Cono de visión / recuadro de cámara en minimapa -->
              <div class="video-setting-row">
                <div class="setting-copy">
                  <span class="setting-title label-with-tooltip">
                    Cono de visión en minimapa
                    <span
                      class="info-tooltip-wrapper"
                      tabindex="0"
                      role="button"
                      aria-label="Info cono de visión"
                      use:tooltip={"Área proyectada de la cámara visible en el radar"}
                    >
                      <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="16" x2="12" y2="12"></line>
                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                      </svg>
                    </span>
                  </span>
                  <span class="setting-desc">Dibuja el recuadro de cámara visible dentro del minimapa</span>
                </div>
                <div class="setting-control">
                  <label class="switch-toggle" aria-label="Cono de visión de cámara">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.cameraFrustumOnMinimap}
                      onchange={(e) => {
                        soundFX.playUIClick();
                        gameUI.settings.cameraFrustumOnMinimap = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.settings.minimapCameraFrustum = gameUI.settings.cameraFrustumOnMinimap;
                        gameUI.saveSettings();
                      }}
                    />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="card-inner-divider"></div>

              <!-- Indicadores perimetrales / fuera de pantalla -->
              <div class="video-setting-row">
                <div class="setting-copy">
                  <span class="setting-title label-with-tooltip">
                    Indicadores perimetrales
                    <span
                      class="info-tooltip-wrapper"
                      tabindex="0"
                      role="button"
                      aria-label="Info indicadores"
                      use:tooltip={"Flechas direccionales para jugadores fuera de pantalla"}
                    >
                      <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="16" x2="12" y2="12"></line>
                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                      </svg>
                    </span>
                  </span>
                  <span class="setting-desc">Marcadores en los bordes para ubicar jugadores fuera de pantalla</span>
                </div>
                <div class="setting-control">
                  <label class="switch-toggle" aria-label="Indicadores perimetrales">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.offscreenIndicatorsEnabled}
                      onchange={(e) => {
                        soundFX.playUIClick();
                        gameUI.settings.offscreenIndicatorsEnabled = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.settings.offscreenIndicators = gameUI.settings.offscreenIndicatorsEnabled;
                        gameUI.saveSettings();
                      }}
                    />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <!-- Textos flotantes de puntos / eventos -->
              <div class="video-setting-row">
                <div class="setting-copy">
                  <span class="setting-title label-with-tooltip">
                    Textos flotantes de puntos / eventos
                    <span
                      class="info-tooltip-wrapper"
                      tabindex="0"
                      role="button"
                      aria-label="Info textos flotantes"
                      use:tooltip={"Notificaciones dinámicas de puntos y eventos en pantalla (personalizables por categoría)"}
                    >
                      <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="16" x2="12" y2="12"></line>
                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                      </svg>
                    </span>
                  </span>
                  <span class="setting-desc">Etiquetas emergentes al anotar, asistir o atajar en cancha</span>
                </div>
                <div class="setting-control">
                  <label class="switch-toggle" aria-label="Textos flotantes">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.floatingPointsEnabled}
                      onchange={(e) => {
                        soundFX.playUIClick();
                        gameUI.settings.floatingPointsEnabled = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.saveSettings();
                      }}
                    />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              {#if gameUI.settings.floatingPointsEnabled}
                <div class="floating-subtoggles-grid" aria-label="Categorías de textos flotantes">
                  <label class="floating-subtoggle-chip">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.floatingGoals}
                      onchange={(e) => {
                        gameUI.settings.floatingGoals = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.saveSettings();
                      }}
                    />
                    <span>Goles (+100)</span>
                  </label>
                  <label class="floating-subtoggle-chip">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.floatingAssists}
                      onchange={(e) => {
                        gameUI.settings.floatingAssists = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.saveSettings();
                      }}
                    />
                    <span>Asistencias (+50)</span>
                  </label>
                  <label class="floating-subtoggle-chip">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.floatingSaves}
                      onchange={(e) => {
                        gameUI.settings.floatingSaves = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.saveSettings();
                      }}
                    />
                    <span>Atajadas (+30)</span>
                  </label>
                  <label class="floating-subtoggle-chip">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.floatingShots}
                      onchange={(e) => {
                        gameUI.settings.floatingShots = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.saveSettings();
                      }}
                    />
                    <span>Tiros al arco (+20)</span>
                  </label>
                  <label class="floating-subtoggle-chip">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.floatingPasses}
                      onchange={(e) => {
                        gameUI.settings.floatingPasses = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.saveSettings();
                      }}
                    />
                    <span>Pases (+10)</span>
                  </label>
                  <label class="floating-subtoggle-chip">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.floatingHattricks}
                      onchange={(e) => {
                        gameUI.settings.floatingHattricks = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.saveSettings();
                      }}
                    />
                    <span>Hat-Tricks</span>
                  </label>
                  <label class="floating-subtoggle-chip">
                    <input
                      type="checkbox"
                      checked={gameUI.settings.floatingOwnGoals}
                      onchange={(e) => {
                        gameUI.settings.floatingOwnGoals = (e.currentTarget as HTMLInputElement).checked;
                        gameUI.saveSettings();
                      }}
                    />
                    <span>Autogoles (-50)</span>
                  </label>
                </div>
              {/if}
            </section>
          </div>

          <!-- Footer con botón de reset siempre visible -->
          <div class="pane-footer">
            <button
              type="button"
              class="btn-reset"
              onclick={handleResetGraphics}
            >
              ↺ Restablecer valores gráficos por defecto
            </button>
          </div>
        </div>

      <!-- ======================================================== -->
      <!-- SECCIÓN 3B: PERSONALIZACIÓN VISUAL (SOLO CUENTAS)        -->
      <!-- ======================================================== -->
      {:else if activeTab === 'visual'}
        <div class="tab-pane">
          <div class="section-header-row">
            <h3 class="section-heading">Personalización visual</h3>
          </div>

          <div class="settings-scroll-area">
            {#if !userProfile.isAuthenticated}
              {@render guestLockCard(
                'Personalización visual',
                'Inicia sesión o crea una cuenta para desbloquear balones Mundialistas (2006–2026), diseños de cancha exclusivos y estilos de marcador oficiales.'
              )}
            {:else}
              <div class="visual-customization-stack">
                <!-- Personalización del Balón -->
                <div class="graphics-card">
                  <div class="card-header-flex">
                    <h4 class="card-title">Personalización del Balón</h4>
                    <div class="exclusive-mode-selector">
                      <button
                        type="button"
                        class="mode-choice-btn"
                        class:active={gameUI.settings.ballMode === 'texture'}
                        onclick={() => {
                          soundFX.playUIClick();
                          gameUI.settings.ballMode = 'texture';
                          gameUI.saveSettings();
                        }}
                      >
                        Diseño
                      </button>
                      <button
                        type="button"
                        class="mode-choice-btn"
                        class:active={gameUI.settings.ballMode === 'color'}
                        onclick={() => {
                          soundFX.playUIClick();
                          gameUI.settings.ballMode = 'color';
                          gameUI.saveSettings();
                        }}
                      >
                        Color sólido
                      </button>
                    </div>
                  </div>

                  {#if gameUI.settings.ballMode === 'texture'}
                    <div class="ball-cards-grid">
                      {#each BALL_TEXTURE_OPTIONS as ball (ball.id)}
                        <button
                          type="button"
                          class="ball-card"
                          class:selected={gameUI.settings.ballSkin === ball.id}
                          onclick={() => {
                            soundFX.playUIClick();
                            gameUI.settings.ballSkin = ball.id;
                            gameUI.saveSettings();
                          }}
                        >
                          <div class="ball-circle">
                            <canvas width="84" height="84" use:ballPreview={{ skin: ball.id as BallSkin }}></canvas>
                          </div>
                          <strong class="ball-name">{ball.label}</strong>
                          {#if ball.era}
                            <span class="ball-era-badge">{ball.era}</span>
                          {/if}
                        </button>
                      {/each}
                    </div>
                  {:else}
                    <div class="solid-color-picker-box">
                      <div class="color-preview-disc" style="background-color: {gameUI.settings.ballCustomColor};">
                        <div class="ball-shine-overlay"></div>
                      </div>
                      <div class="ball-palette-wrap">
                        <div class="palette-header-line">
                          <span>Color plano del balón</span>
                          <strong>{getPaletteColorName(gameUI.settings.ballCustomColor)}</strong>
                        </div>
                        <div class="palette-swatch-grid compact" role="listbox" aria-label="Paleta de color del balón">
                          {#each KIT_COLOR_PALETTE as swatch (swatch.hex)}
                            <button
                              type="button"
                              class="palette-swatch"
                              class:active={gameUI.settings.ballCustomColor?.toLowerCase() === swatch.hex.toLowerCase()}
                              style="background-color: {swatch.hex};"
                              title={swatch.name}
                              aria-label={swatch.name}
                              onclick={() => selectBallPaletteColor(swatch.hex)}
                            ></button>
                          {/each}
                        </div>
                      </div>
                    </div>
                  {/if}
                </div>

                <!-- Personalización del Marcador -->
                <div class="graphics-card">
                  <div class="card-header-flex">
                    <h4 class="card-title">Personalización del Marcador</h4>
                    <span class="val-badge">{SCOREBOARD_DESIGN_OPTIONS.find((s) => s.id === gameUI.settings.scoreboardDesign)?.label || 'Original LegacyX'}</span>
                  </div>
                  <div class="scoreboard-cards-grid">
                    {#each SCOREBOARD_DESIGN_OPTIONS as sb (sb.id)}
                      <button
                        type="button"
                        class="scoreboard-design-card"
                        class:selected={gameUI.settings.scoreboardDesign === sb.id}
                        onclick={() => {
                          soundFX.playUIClick();
                          gameUI.saveSettings({ scoreboardDesign: sb.id });
                        }}
                      >
                        <div class="scoreboard-live-preview">
                          <MatchScoreboard
                            design={sb.id}
                            redScore={2}
                            blueScore={1}
                            clockText="02:30"
                            redKit={gameUI.settings.localKit}
                            blueKit={gameUI.settings.visitorKit}
                            compact={true}
                          />
                        </div>
                        <div class="scoreboard-card-meta">
                          <strong class="ball-name">{sb.label}</strong>
                          <span class="ball-era-badge">{sb.era}</span>
                        </div>
                      </button>
                    {/each}
                  </div>
                </div>

                <!-- Personalización del Diseño de Cancha -->
                <div class="graphics-card">
                  <div class="card-header-flex">
                    <h4 class="card-title">Diseño de la Cancha</h4>
                    <span class="val-badge">
                      {PITCH_CATALOG.find((p) => p.id === gameUI.settings.pitchDesign)?.name || 'Cyber-Pitch Clásico'}
                    </span>
                  </div>
                  {#if pitchNotice}
                    <div class="pitch-shop-hint" role="status">{pitchNotice}</div>
                  {/if}
                  <div class="pitch-cards-grid">
                    {#each PITCH_CATALOG as pitch (pitch.id)}
                      {@const owned = pitch.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(pitch.id)}
                      {@const rm = getRarityMeta(pitch.rarity)}
                      {@const selected = gameUI.settings.pitchDesign === pitch.id}
                      <button
                        type="button"
                        class="pitch-card"
                        class:selected={selected}
                        class:is-locked={!owned}
                        onclick={() => handleSelectPitch(pitch.id)}
                      >
                        <div class="pitch-thumb">
                          <canvas
                            width="168"
                            height="100"
                            use:pitchPreview={{ design: pitch.id as PitchDesignId, theme: gameUI.theme }}
                          ></canvas>
                        </div>
                        <div class="pitch-meta-row">
                          <strong class="ball-name">{pitch.name}</strong>
                          {#if selected}
                            <span class="pitch-status-pill is-equipped">Equipada ✓</span>
                          {:else if owned}
                            <span class="pitch-status-pill" style:color={rm.color}>{rm.label}</span>
                          {:else}
                            <span class="pitch-status-pill is-locked">🔒 ◈ {pitch.priceCoins}</span>
                          {/if}
                        </div>
                      </button>
                    {/each}
                  </div>
                </div>

                {#if vfxNotice}
                  <div class="pitch-shop-hint" role="status">{vfxNotice}</div>
                {/if}

                <!-- Estela de Turbo -->
                <div class="graphics-card">
                  <div class="card-header-flex">
                    <h4 class="card-title">Estela de Turbo</h4>
                    <span class="val-badge">
                      {TURBO_CATALOG.find((t) => t.id === userProfile.equippedTurboId)?.name || 'Turbo Clásico'}
                    </span>
                  </div>
                  <div class="pitch-cards-grid">
                    {#each TURBO_CATALOG as item (item.id)}
                      {@const owned = item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id)}
                      {@const rm = getRarityMeta(item.rarity)}
                      {@const selected = userProfile.equippedTurboId === item.id}
                      <button
                        type="button"
                        class="pitch-card"
                        class:selected={selected}
                        class:is-locked={!owned}
                        onclick={() => handleSelectVfx('turbo', item.id)}
                      >
                        <div class="pitch-thumb">
                          <canvas
                            width="168"
                            height="100"
                            use:vfxPreview={{ category: 'turbo', id: item.id }}
                          ></canvas>
                        </div>
                        <div class="pitch-meta-row">
                          <strong class="ball-name">{item.name}</strong>
                          {#if selected}
                            <span class="pitch-status-pill is-equipped">Equipado ✓</span>
                          {:else if owned}
                            <span class="pitch-status-pill" style:color={rm.color}>{rm.label}</span>
                          {:else}
                            <span class="pitch-status-pill is-locked">🔒 ◈ {item.priceCoins}</span>
                          {/if}
                        </div>
                      </button>
                    {/each}
                  </div>
                </div>

                <!-- Estela de Curva / Magnus -->
                <div class="graphics-card">
                  <div class="card-header-flex">
                    <h4 class="card-title">Estela Curva / Magnus</h4>
                    <span class="val-badge">
                      {MAGNUS_CATALOG.find((m) => m.id === userProfile.equippedMagnusId)?.name || 'Cian Eléctrico'}
                    </span>
                  </div>
                  <div class="pitch-cards-grid">
                    {#each MAGNUS_CATALOG as item (item.id)}
                      {@const owned = item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id)}
                      {@const rm = getRarityMeta(item.rarity)}
                      {@const selected = userProfile.equippedMagnusId === item.id}
                      <button
                        type="button"
                        class="pitch-card"
                        class:selected={selected}
                        class:is-locked={!owned}
                        onclick={() => handleSelectVfx('magnus', item.id)}
                      >
                        <div class="pitch-thumb">
                          <canvas
                            width="168"
                            height="100"
                            use:vfxPreview={{ category: 'magnus', id: item.id }}
                          ></canvas>
                        </div>
                        <div class="pitch-meta-row">
                          <strong class="ball-name">{item.name}</strong>
                          {#if selected}
                            <span class="pitch-status-pill is-equipped">Equipado ✓</span>
                          {:else if owned}
                            <span class="pitch-status-pill" style:color={rm.color}>{rm.label}</span>
                          {:else}
                            <span class="pitch-status-pill is-locked">🔒 ◈ {item.priceCoins}</span>
                          {/if}
                        </div>
                      </button>
                    {/each}
                  </div>
                </div>

                <!-- Explosión de Gol -->
                <div class="graphics-card">
                  <div class="card-header-flex">
                    <h4 class="card-title">Explosión de Gol</h4>
                    <span class="val-badge">
                      {EXPLOSION_CATALOG.find((e) => e.id === userProfile.equippedExplosionId)?.name || 'Onda Cyber'}
                    </span>
                  </div>
                  <div class="pitch-cards-grid">
                    {#each EXPLOSION_CATALOG as item (item.id)}
                      {@const owned = item.unlockSource === 'free' || userProfile.unlockedCosmeticSet.has(item.id)}
                      {@const rm = getRarityMeta(item.rarity)}
                      {@const selected = userProfile.equippedExplosionId === item.id}
                      <button
                        type="button"
                        class="pitch-card"
                        class:selected={selected}
                        class:is-locked={!owned}
                        onclick={() => handleSelectVfx('goal_explosion', item.id)}
                      >
                        <div class="pitch-thumb">
                          <canvas
                            width="168"
                            height="100"
                            use:vfxPreview={{ category: 'goal_explosion', id: item.id }}
                          ></canvas>
                        </div>
                        <div class="pitch-meta-row">
                          <strong class="ball-name">{item.name}</strong>
                          {#if selected}
                            <span class="pitch-status-pill is-equipped">Equipado ✓</span>
                          {:else if owned}
                            <span class="pitch-status-pill" style:color={rm.color}>{rm.label}</span>
                          {:else}
                            <span class="pitch-status-pill is-locked">🔒 ◈ {item.priceCoins}</span>
                          {/if}
                        </div>
                      </button>
                    {/each}
                  </div>
                </div>
              </div>
            {/if}
          </div>
        </div>

      <!-- ======================================================== -->
      <!-- SECCIÓN 4: EQUIPACIONES                                  -->
      <!-- ======================================================== -->
      {:else if activeTab === 'kits'}
        <div class="tab-pane">
          <div class="section-header-row">
            <h3 class="section-heading label-with-tooltip">
              Equipaciones de Equipo
              <span
                class="info-tooltip-wrapper"
                tabindex="0"
                role="button"
                aria-label="Info capitán"
                use:tooltip={"Las modificaciones de nombre, siglas y equipación solo se aplicarán en partido si eres el Capitán del equipo (primer jugador listado en tu bando)."}
              >
                <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="12" y1="16" x2="12" y2="12"></line>
                  <line x1="12" y1="8" x2="12.01" y2="8"></line>
                </svg>
              </span>
            </h3>
          </div>

          {#if !userProfile.isAuthenticated}
            <div class="settings-scroll-area">
              {@render guestLockCard(
                'Equipaciones de Equipo',
                'Inicia sesión o crea una cuenta para personalizar el nombre, siglas, colores y patrón de tus equipaciones Local y Visitante.'
              )}
            </div>
          {:else}
          <div class="settings-scroll-area kits-scroll-area">
          <!-- Bloque Superior de Identidad (Unificado) -->
          <div class="team-identity-block">
            <div class="input-group team-name-group">
              <label for="team-name-input">Nombre del Equipo</label>
              <input
                id="team-name-input"
                type="text"
                maxlength="25"
                bind:value={unifiedTeamName}
                oninput={handleTeamNameChange}
                placeholder="RED"
              />
            </div>

            <div class="input-group team-tag-group">
              <label for="team-tag-input">Siglas</label>
              <input
                id="team-tag-input"
                type="text"
                maxlength="4"
                value={unifiedTeamTag}
                oninput={handleTeamTagChange}
                placeholder="RED"
              />
            </div>
          </div>

          <!-- Tabs Local / Visitante -->
          <div class="team-filter-tabs">
            <button
              type="button"
              class="team-tab-pill local"
              class:active={activeKitTab === 'local'}
              onclick={() => (activeKitTab = 'local')}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-2px;margin-right:5px;">
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5 9.5V20h14V9.5" />
              </svg>
              Local
            </button>
            <button
              type="button"
              class="team-tab-pill visitor"
              class:active={activeKitTab === 'visitor'}
              onclick={() => (activeKitTab = 'visitor')}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-2px;margin-right:5px;">
                <path d="M22 2L11 13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
              Visitante
            </button>
          </div>

          <div class="kits-layout-grid">
            <!-- Columna Izquierda: Colores, Contorno y Patrones -->
            <div class="kits-controls-col">
              <!-- Selector de 3 canales + paleta cerrada de colores futbolísticos -->
              <div class="kit-palette-section">
                <div class="kit-channel-tabs" role="tablist" aria-label="Canal de color de camiseta">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeKitColorChannel === 'primaryColor'}
                    class="kit-channel-btn"
                    class:active={activeKitColorChannel === 'primaryColor'}
                    onclick={() => { soundFX.playUIClick(); activeKitColorChannel = 'primaryColor'; }}
                  >
                    <span class="channel-dot" style="background-color: {currentKit.primaryColor};"></span>
                    <span>Primario</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeKitColorChannel === 'secondaryColor'}
                    class="kit-channel-btn"
                    class:active={activeKitColorChannel === 'secondaryColor'}
                    onclick={() => { soundFX.playUIClick(); activeKitColorChannel = 'secondaryColor'; }}
                  >
                    <span class="channel-dot" style="background-color: {currentKit.secondaryColor};"></span>
                    <span>Secundario</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeKitColorChannel === 'tertiaryColor'}
                    class="kit-channel-btn"
                    class:active={activeKitColorChannel === 'tertiaryColor'}
                    onclick={() => { soundFX.playUIClick(); activeKitColorChannel = 'tertiaryColor'; }}
                  >
                    <span class="channel-dot" style="background-color: {currentKit.tertiaryColor || '#ffffff'};"></span>
                    <span>Borde / Dorsal</span>
                  </button>
                </div>

                <div class="palette-header-line">
                  <span>Color ({activeKitColorChannel === 'primaryColor' ? 'Primario' : activeKitColorChannel === 'secondaryColor' ? 'Secundario' : 'Borde / Dorsal'})</span>
                  <strong>{getPaletteColorName(activeChannelHex)}</strong>
                </div>

                <div class="palette-swatch-grid" role="listbox" aria-label="Paleta oficial de colores">
                  {#each KIT_COLOR_PALETTE as swatch (swatch.hex)}
                    <button
                      type="button"
                      class="palette-swatch"
                      class:active={activeChannelHex.toLowerCase() === swatch.hex.toLowerCase()}
                      style="background-color: {swatch.hex};"
                      title={swatch.name}
                      aria-label={swatch.name}
                      onclick={() => selectKitPaletteColor(swatch.hex)}
                    ></button>
                  {/each}
                </div>
              </div>

              <!-- Casilla Checkbox: Contorno Negro en Textos y Números -->
              <div class="checkbox-option-box">
                <label class="checkbox-label" for="kit-outline-checkbox">
                  <input
                    type="checkbox"
                    id="kit-outline-checkbox"
                    checked={hasOutline}
                    onchange={handleOutlineToggle}
                  />
                  <span class="checkbox-custom"></span>
                  <span class="checkbox-text">Activar contorno negro en textos y números</span>
                </label>
              </div>

              <!-- Rejilla de 16 Patrones Visuales -->
              <span class="group-subtitle pt-1">Patrón de Camiseta ({KIT_PATTERN_CATALOG.find((p) => p.id === currentKit.pattern)?.name || 'Liso'})</span>
              <div class="patterns-grid">
                {#each KIT_PATTERN_CATALOG as pattern (pattern.id)}
                  <button
                    type="button"
                    class="pattern-card"
                    class:active={currentKit.pattern === pattern.id}
                    onclick={() => {
                      soundFX.playUIClick();
                      currentKit.pattern = pattern.id as PatternType;
                      gameUI.saveSettings();
                    }}
                    title={pattern.name}
                    aria-label={pattern.name}
                  >
                    <div
                      class="pattern-sample"
                      style="background: {getKitPatternCss({ ...currentKit, pattern: pattern.id })};"
                    ></div>
                  </button>
                {/each}
              </div>
            </div>

            <!-- Columna Derecha: Previsualización en Vivo de Cancha (Disco + Marcador) -->
            <div class="kits-preview-col">
              <span class="preview-title">Previsualización</span>
              <div class="tactical-pitch-box">
                <div class="tactical-pitch-lines"></div>

                <!-- Disco del Jugador Capitán -->
                <div class="pitch-preview-cell">
                  <span class="pitch-preview-label">Camiseta</span>
                  <div
                    class="kit-live-disc"
                    style="background: {getKitPatternCss(currentKit)}; border-color: {currentKit.tertiaryColor || currentKit.secondaryColor};"
                  >

                    <span
                      class="captain-badge"
                      style="
                        color: {currentKit.tertiaryColor || '#ffffff'};
                        -webkit-text-stroke: {hasOutline ? '1.5px #000000' : 'none'};
                        text-shadow: {hasOutline ? '-1px -1px 0 #000000, 1px -1px 0 #000000, -1px 1px 0 #000000, 1px 1px 0 #000000' : 'none'};
                      "
                    >10</span>
                  </div>
                </div>

                <!-- Miniatura de Marcador -->
                <div class="pitch-preview-cell">
                  <span class="pitch-preview-label">Marcador</span>
                  <KitPatternBadge
                    kit={currentKit}
                    label={currentKit.tag || unifiedTeamTag || (activeKitTab === 'local' ? 'RED' : 'BLU')}
                  />
                </div>
              </div>
            </div>
          </div>
          </div>
          {/if}
        </div>

      <!-- ======================================================== -->
      <!-- SECCIÓN 5: AVATAR Y EMOTES                               -->
      <!-- ======================================================== -->
      {:else if activeTab === 'avatar'}
        <div class="tab-pane">
          <div class="section-header-row">
            <h3 class="section-heading">Avatar y emotes</h3>
          </div>

          <div class="settings-scroll-area">
            {#if !userProfile.isAuthenticated}
              {@render guestLockCard(
                'Avatar y emotes',
                'Inicia sesión o crea una cuenta para configurar tu avatar en cancha y tus disparadores de emotes rápidos.'
              )}
            {:else}
            <!-- Editor compacto estilo Gatekeeper (disco izquierda, selector derecha) -->
            <div class="compact-avatar-editor">
              <div class="avatar-disc-side">
                <div class="hero-disc-circle">
                  {#if avatarFormat === 'letters'}
                    <span class="hero-disc-text">{initialsInput || '10'}</span>
                  {:else}
                    <span class="hero-disc-emoji">{selectedEmoji}</span>
                  {/if}
                  <div class="hero-disc-shine"></div>
                </div>
                <span class="player-nick-badge">{gameUI.nickname}</span>
              </div>

              <div class="avatar-controls-cartucho">
                <div class="avatar-mode-segmented">
                  <button
                    type="button"
                    class="mode-seg-btn"
                    class:active={avatarFormat === 'letters'}
                    onclick={() => setAvatarMode('letters')}
                  >
                    Letras / Números
                  </button>
                  <button
                    type="button"
                    class="mode-seg-btn"
                    class:active={avatarFormat === 'emoji'}
                    onclick={() => setAvatarMode('emoji')}
                  >
                    Emojis
                  </button>
                </div>

                {#if avatarFormat === 'letters'}
                  <div class="initials-compact-row">
                    <label for="initials-field">Dorsal / Iniciales (máx. 2):</label>
                    <input
                      id="initials-field"
                      type="text"
                      class="initials-input-field"
                      maxlength="2"
                      value={initialsInput}
                      oninput={(e) => handleInitialsChange((e.currentTarget as HTMLInputElement).value)}
                      placeholder="10"
                    />
                  </div>
                {:else}
                  <EmojiPickerPopover
                    value={selectedEmoji || '⚽'}
                    onSelect={(emoji) => handleEmojiSelect(emoji)}
                    ariaLabel="Seleccionar emoji de avatar"
                    testId="settings-avatar-emoji-picker"
                  />
                {/if}
              </div>
            </div>

            <!-- Toggler de Emotes en Cancha con Tooltip Explicativo -->
            <div class="emotes-toggle-card">
              <div class="toggle-card-head">
                <div class="toggle-card-info">
                  <div class="label-with-tooltip">
                    <strong class="toggle-card-title">Mostrar emotes flotantes en cancha</strong>
                    <span
                      class="info-tooltip-wrapper"
                      tabindex="0"
                      role="button"
                      aria-label="Info emotes cancha"
                      use:tooltip={"Al escribir un comando (ej. gol), verás el emote flotante sobre el disco y el texto se ocultará del feed de chat."}
                    >
                      <svg class="info-help-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="16" x2="12" y2="12"></line>
                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                      </svg>
                    </span>
                  </div>
                </div>
                <label class="switch-toggle" aria-label="Mostrar emotes flotantes en cancha">
                  <input
                    type="checkbox"
                    checked={gameUI.settings.showPitchEmotes}
                    onchange={(e) => {
                      gameUI.settings.showPitchEmotes = (e.currentTarget as HTMLInputElement).checked;
                      gameUI.saveSettings();
                    }}
                  />
                  <span class="toggle-slider"></span>
                </label>
              </div>
            </div>

            <!-- Editor de Disparadores de Emotes (Custom Triggers) -->
            <div class="triggers-editor-card">
              <div class="triggers-header">
                <h4 class="card-title">Disparadores de Emotes Rápidos (Triggers)</h4>
                <span class="triggers-subtitle">Comandos de texto que invocan globos animados en cancha</span>
              </div>

              <!-- Tabla Interactiva Compacta -->
              <div class="triggers-table-wrap">
                <table class="triggers-table">
                  <thead>
                    <tr>
                      <th>Comando disparador</th>
                      <th>Emoji resultante</th>
                      <th class="actions-th">Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each gameUI.settings.emoteTriggers as item, index}
                      <tr>
                        <td class="trigger-code-td">
                          <div class="code-wrapper">
                            <code>:{item.trigger}:</code>
                            <input
                              type="text"
                              class="inline-trigger-edit"
                              maxlength="15"
                              value={item.trigger}
                              onchange={(e) => {
                                const clean = (e.currentTarget as HTMLInputElement).value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
                                if (clean) {
                                  item.trigger = clean;
                                  gameUI.saveSettings();
                                }
                              }}
                            />
                          </div>
                        </td>
                        <td class="emoji-picker-td">
                          <EmojiPickerPopover
                            value={item.emoji}
                            compact={true}
                            onSelect={(emoji) => {
                              item.emoji = emoji;
                              gameUI.saveSettings();
                            }}
                            ariaLabel="Seleccionar emoji de disparador"
                          />
                        </td>
                        <td class="delete-td">
                          <button
                            type="button"
                            class="btn-delete-row"
                            onclick={() => removeEmoteTrigger(index)}
                            title="Eliminar disparador"
                            aria-label="Eliminar disparador"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>

              <!-- Agregar Nuevo Disparador Form -->
              <div class="add-trigger-form">
                <div class="input-field">
                  <label for="new-trigger-word">Nuevo comando (sin dos puntos):</label>
                  <input
                    id="new-trigger-word"
                    type="text"
                    bind:value={newTriggerWord}
                    maxlength="15"
                    placeholder="ej. crack"
                  />
                </div>

                <div class="input-field emoji-field">
                  <label for="new-trigger-emoji">Emoji:</label>
                  <EmojiPickerPopover
                    value={newTriggerEmoji}
                    compact={true}
                    onSelect={(emoji) => {
                      newTriggerEmoji = emoji;
                    }}
                    ariaLabel="Elegir emoji para nuevo disparador"
                  />
                </div>

                <button
                  type="button"
                  class="btn-add-trigger"
                  onclick={addEmoteTrigger}
                  disabled={!newTriggerWord.trim()}
                >
                  + Agregar nuevo disparador
                </button>
              </div>
            </div>
            {/if}
          </div>
        </div>
      {:else if activeTab === 'account'}
        <div class="tab-pane">
          <div class="section-header-row">
            <h3 class="section-heading">Cuenta y Perfil Oficial</h3>
          </div>

          <div class="settings-scroll-area">
            {#if userProfile.isAuthenticated}
              <!-- Resumen de Cuenta Registrada -->
              <div class="account-summary-card">
                <div class="account-summary-top">
                  <div class="account-identity-block">
                    <h4 class="account-display-name">{userProfile.username || gameUI.nickname}</h4>
                    <span class="account-email-line">{userProfile.email || 'Correo no registrado'}</span>
                  </div>
                  <div class="account-badges-row">
                    <span class="account-badge role-badge">{userProfile.role}</span>
                    <span class="account-badge verify-badge" class:verified={userProfile.isVerified}>
                      {userProfile.isVerified ? 'Verificada' : 'No verificada'}
                    </span>
                    <span class="account-badge elo-badge">{userProfile.elo} ELO</span>
                  </div>
                </div>
              </div>

              <!-- Estadísticas Personales -->
              <div class="account-stats-card">
                <div class="card-header-flex">
                  <h4 class="card-title">Estadísticas competitivas personales</h4>
                </div>
                <div class="account-stats-grid">
                  <div class="account-stat-box">
                    <span class="stat-box-label">Partidos</span>
                    <strong class="stat-box-val">{userProfile.stats.matchesPlayed}</strong>
                  </div>
                  <div class="account-stat-box">
                    <span class="stat-box-label">Victorias</span>
                    <strong class="stat-box-val stat-green">{userProfile.stats.wins}</strong>
                  </div>
                  <div class="account-stat-box">
                    <span class="stat-box-label">Derrotas</span>
                    <strong class="stat-box-val stat-red">{userProfile.stats.losses}</strong>
                  </div>
                  <div class="account-stat-box">
                    <span class="stat-box-label">Empates</span>
                    <strong class="stat-box-val">{userProfile.stats.draws}</strong>
                  </div>
                  <div class="account-stat-box">
                    <span class="stat-box-label">Goles</span>
                    <strong class="stat-box-val stat-cyan">{userProfile.stats.goals}</strong>
                  </div>
                  <div class="account-stat-box">
                    <span class="stat-box-label">Asistencias</span>
                    <strong class="stat-box-val stat-cyan">{userProfile.stats.assists}</strong>
                  </div>
                  <div class="account-stat-box">
                    <span class="stat-box-label">Atajadas</span>
                    <strong class="stat-box-val stat-green">{userProfile.stats.saves}</strong>
                  </div>
                  <div class="account-stat-box">
                    <span class="stat-box-label">MVPs</span>
                    <strong class="stat-box-val stat-gold">{userProfile.stats.mvpCount}</strong>
                  </div>
                </div>
              </div>

              <!-- Cambio único de nombre de usuario (3 a 15 caracteres) -->
              <div class="username-change-card">
                <div class="card-header-flex">
                  <div class="header-info-title">
                    <h4 class="card-title">Cambio único de nombre de usuario</h4>
                    <small class="bind-hint">Permite renombrar tu perfil oficial una única vez (3 a 15 caracteres).</small>
                  </div>
                  {#if userProfile.nameChanged}
                    <span class="lock-status-badge locked">
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                      </svg>
                      Cambio ya utilizado
                    </span>
                  {:else}
                    <span class="lock-status-badge available">Disponible (1 uso)</span>
                  {/if}
                </div>

                {#if userProfile.nameChanged}
                  <div class="name-locked-notice">
                    <p>Tu nombre oficial está fijado como <strong>{userProfile.username}</strong> y no admite modificaciones adicionales.</p>
                  </div>
                {:else}
                  <div class="name-edit-form">
                    <div class="name-input-group">
                      <label for="new-username-input">Nuevo nombre (3 a 15 caracteres):</label>
                      <div class="input-with-btn">
                        <input
                          id="new-username-input"
                          type="text"
                          class="initials-input-field name-field"
                          maxlength="15"
                          bind:value={newUsernameInput}
                          placeholder="Tu nuevo apodo"
                        />
                        <button
                          type="button"
                          class="cyber-btn cyber-btn-rename"
                          disabled={isSavingName || !newUsernameInput.trim() || newUsernameInput.trim() === userProfile.username}
                          onclick={handleNameChange}
                        >
                          <svg class="cyber-btn-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M12 20h9"></path>
                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                          </svg>
                          <span>{isSavingName ? 'Guardando...' : 'Cambiar nombre'}</span>
                        </button>
                      </div>
                    </div>
                    {#if nameChangeError}
                      <p class="error-msg">{nameChangeError}</p>
                    {/if}
                    {#if nameChangeSuccess}
                      <p class="success-msg">{nameChangeSuccess}</p>
                    {/if}
                    <p class="warning-alert-text">
                      ⚠️ <strong>Atención:</strong> Esta acción es irreversible. Una vez modificado, tu nombre no podrá volver a cambiarse.
                    </p>
                  </div>
                {/if}
              </div>

              <!-- Control de Sesión -->
              <div class="account-logout-card">
                <div class="logout-copy">
                  <h4 class="card-title">Sesión activa</h4>
                  <small class="bind-hint">Cierra tu sesión actual de forma segura para cambiar de cuenta o entrar como invitado.</small>
                </div>
                <button
                  type="button"
                  class="settings-logout-btn"
                  data-testid="btn-settings-logout"
                  onclick={handleLogoutFromSettings}
                >
                  Cerrar sesión
                </button>
              </div>

              <!-- Zona de Riesgo: Eliminación Permanente de Cuenta (GDPR/App Store/Play Compliance) -->
              <div class="danger-delete-card">
                <div class="card-header-flex">
                  <div class="header-info-title">
                    <h4 class="card-title danger-title">Eliminar cuenta permanentemente</h4>
                    <small class="bind-hint">
                      Borra definitivamente tu perfil, ELO, estadísticas, replays en la nube y credencial de autenticación. Esta acción no se puede revertir.
                    </small>
                  </div>
                </div>

                <div class="delete-confirm-row">
                  <input
                    type="text"
                    class="initials-input-field delete-confirm-input"
                    placeholder='Escribe "ELIMINAR" para confirmar'
                    bind:value={deleteConfirmText}
                    disabled={isDeletingAccount}
                  />
                  <button
                    type="button"
                    class="danger-delete-btn"
                    disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR'}
                    onclick={handleDeleteOwnAccount}
                  >
                    {isDeletingAccount ? 'Eliminando...' : 'Eliminar mi cuenta'}
                  </button>
                </div>

                {#if deleteAccountError}
                  <p class="error-msg">{deleteAccountError}</p>
                {/if}
              </div>
            {:else}
              {@render guestLockCard(
                'Cuenta y Perfil Oficial',
                'Inicia sesión o crea una cuenta para guardar tu ELO, estadísticas competitivas, repeticiones en la nube y nombre oficial único.'
              )}
            {/if}
          </div>
        </div>
      {:else if activeTab === 'social'}
        <div class="tab-pane">
          <div class="section-header-row">
            <h3 class="section-heading">Comunidad y Redes</h3>
          </div>
          <div class="settings-scroll-area">
            <SocialLinksSection />
          </div>
        </div>
      {:else if activeTab === 'legal'}
        <div class="tab-pane">
          <div class="section-header-row">
            <h3 class="section-heading">Centro Legal y Privacidad</h3>
          </div>
          <div class="settings-scroll-area">
            <div class="legal-overview-card">
              <p class="legal-overview-copy">
                Operado por <strong>{LEGAL_OPERATOR.owner}</strong> ({LEGAL_OPERATOR.country}) en <strong>{LEGAL_OPERATOR.domain}</strong>. Consulta nuestros documentos legales independientes en <code>/legal</code>:
              </p>
              <div class="legal-docs-grid">
                {#each LEGAL_DOCUMENTS as doc (doc.id)}
                  <a
                    href={getLegalHref(doc.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="legal-doc-open-btn"
                    onclick={() => soundFX.playUIClick()}
                  >
                    <div class="legal-doc-btn-top">
                      <strong>{doc.title}</strong>
                      <span class="legal-doc-arrow">Abrir ↗</span>
                    </div>
                    <span class="legal-doc-summary">{doc.summary}</span>
                  </a>
                {/each}
              </div>
              <p class="legal-support-note">
                Soporte y ejercicio de derechos: <a href="mailto:{LEGAL_OPERATOR.supportEmail}">{LEGAL_OPERATOR.supportEmail}</a>
              </p>
            </div>
          </div>
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .sidebar-back-row {
    padding: 0 1rem 0.75rem;
    flex-shrink: 0;
  }

  .header-back-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.45rem 0.9rem;
    background: rgba(10, 16, 26, 0.92);
    border: 1px solid rgba(0, 229, 255, 0.35);
    border-radius: 9999px;
    color: #67e8f9;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.18s ease;
    user-select: none;
  }

  .header-back-btn:hover {
    background: rgba(0, 229, 255, 0.15);
    border-color: #00e5ff;
    color: #ffffff;
  }

  .back-arrow-svg {
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
  }

  /* Overlay Backdrop Condition # */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(5, 8, 14, 0.85);
    padding: 0.75rem;
    box-sizing: border-box;
    pointer-events: auto;
  }

  /* Modal Main Card (Fits cleanly within viewport height on PC & mobile) */
  .settings-modal-card {
    position: relative;
    width: 100%;
    max-width: min(980px, 100%);
    min-width: 0;
    height: min(680px, calc(100dvh - 1.5rem));
    max-height: calc(100dvh - 1.5rem);
    background: rgba(10, 16, 26, 0.95);
    border: 1px solid rgba(0, 229, 255, 0.6);
    border-radius: 0.5rem;
    display: flex;
    flex-direction: row;
    overflow: hidden;
    overflow-x: hidden;
    box-sizing: border-box;
    box-shadow: 0 0 24px rgba(0, 229, 255, 0.35), inset 0 0 12px rgba(0, 229, 255, 0.15);
    pointer-events: auto;
  }

  /* Left Sidebar */
  .tabs-sidebar {
    width: 240px;
    height: 100%;
    background: rgba(11, 17, 30, 0.9);
    border-right: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    flex-direction: column;
    padding: 0.9rem 0;
    box-sizing: border-box;
    flex-shrink: 0;
    overflow-y: auto;
  }

  .sidebar-header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1.25rem;
    padding: 0 1.25rem;
  }

  .settings-icon-box {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2.25rem;
    height: 2.25rem;
    background: rgba(0, 229, 255, 0.1);
    border: 1px solid rgba(0, 229, 255, 0.35);
    border-radius: 0.5rem;
    font-size: 1.15rem;
    color: #00e5ff;
    box-shadow: 0 0 10px rgba(0, 229, 255, 0.2);
  }

  .main-header {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    margin: 0;
    font-size: 0.95rem;
    font-weight: 800;
    color: #f8fafc;
    letter-spacing: -0.01em;
  }

  .sub-header {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    color: #00e5ff;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  /* Continuous list separated by border-b border-white/5, no individual card wrappers */
  .nav-tabs {
    display: flex;
    flex-direction: column;
    border-top: 1px solid rgba(255, 255, 255, 0.05);
  }

  .tab-btn {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.85rem 1.25rem;
    background: transparent;
    border: none;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    border-left: 2px solid transparent;
    border-radius: 0;
    color: #94a3b8;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.875rem;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .tab-btn:hover {
    background: rgba(255, 255, 255, 0.03);
    color: #e2e8f0;
  }

  .tab-btn.active {
    background: rgba(0, 229, 255, 0.08);
    border-left: 2px solid #00e5ff;
    color: #ffffff;
    font-weight: 700;
  }

  .tab-icon {
    font-size: 1.1rem;
    line-height: 1;
  }

  .tab-label {
    flex: 1;
  }

  /* Right Tab Content Container with independent scroll */
  .tab-content {
    flex: 1;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    background: #0d1526;
    box-sizing: border-box;
    pointer-events: auto;
    scrollbar-width: thin;
    scrollbar-color: rgba(0, 229, 255, 0.35) rgba(8, 14, 24, 0.6);
  }

  .tab-content::-webkit-scrollbar {
    width: 4px;
  }

  .tab-content::-webkit-scrollbar-track {
    background: rgba(8, 14, 24, 0.6);
  }

  .tab-content::-webkit-scrollbar-thumb {
    background: rgba(0, 229, 255, 0.35);
    border-radius: 4px;
  }

  .tab-content::-webkit-scrollbar-thumb:hover {
    background: #00e5ff;
  }

  .tab-pane {
    display: flex;
    flex-direction: column;
    flex: 1;
    padding: 1.5rem;
    gap: 1.25rem;
  }

  .section-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  /* Section headings large and prominent */
  .section-heading {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    margin: 0;
    font-size: 1.65rem;
    font-weight: 800;
    color: #f8fafc;
    letter-spacing: -0.02em;
  }

  .pulse-rebinding {
    color: #00e5ff;
    font-size: 0.85rem;
    font-weight: 600;
    animation: pulseGlow 1.5s infinite;
  }

  @keyframes pulseGlow {
    0%, 100% { opacity: 0.5; }
    50% { opacity: 1; }
  }

  .settings-scroll-area,
  .controls-scroll-area {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    flex: 1;
  }

  /* Shared Card Aesthetics */
  .controls-card,
  .channel-card,
  .graphics-card,
  .triggers-editor-card,
  .emotes-toggle-card {
    background: #1a202a;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.5rem;
    padding: 1.15rem;
  }

  .card-title {
    font-family: 'Space Grotesk', system-ui, sans-serif;
    margin: 0 0 0.85rem 0;
    font-size: 0.95rem;
    font-weight: 700;
    color: #e2e8f0;
    letter-spacing: 0.02em;
  }

  .grid-2col {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 0.75rem;
  }

  /* Keybind Rows */
  .bind-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.5rem 0.75rem;
    background: rgba(11, 17, 30, 0.7);
    border: 1px solid rgba(255, 255, 255, 0.05);
    border-radius: 0.5rem;
  }

  .bind-name {
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.875rem;
    font-weight: 600;
    color: #f1f5f9;
  }

  .bind-hint {
    display: block;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.75rem;
    color: #64748b;
  }

  .key-badge {
    min-width: 78px;
    padding: 0.35rem 0.75rem;
    background: #161c26;
    border: 1px solid rgba(0, 229, 255, 0.3);
    border-radius: 0.375rem;
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: inset 0 -2px 0 rgba(0, 0, 0, 0.5), 0 0 8px rgba(0, 229, 255, 0.12);
    transition: all 0.15s ease;
  }

  .key-badge:hover {
    background: rgba(0, 229, 255, 0.15);
    border-color: #00e5ff;
    color: #ffffff;
    box-shadow: inset 0 -2px 0 rgba(0, 0, 0, 0.5), 0 0 12px rgba(0, 229, 255, 0.4);
  }

  .key-badge.rebinding {
    background: #00e5ff;
    border-color: #00e5ff;
    color: #0b111e;
    box-shadow: 0 0 14px #00e5ff;
  }

  /* Pane Footer */
  .pane-footer {
    display: flex;
    justify-content: flex-end;
    padding-top: 0.5rem;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  .btn-reset {
    padding: 0.5rem 1rem;
    background: transparent;
    border: 1px solid rgba(255, 255, 255, 0.15);
    border-radius: 0.5rem;
    color: #94a3b8;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.825rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .btn-reset:hover {
    background: rgba(255, 255, 255, 0.05);
    border-color: #cbd5e1;
    color: #f8fafc;
  }

  /* iOS / Aero Switch Toggler */
  .switch-toggle {
    position: relative;
    display: inline-block;
    width: 44px;
    height: 24px;
    cursor: pointer;
    flex-shrink: 0;
  }

  .switch-toggle.mini {
    width: 36px;
    height: 20px;
  }

  .switch-toggle input {
    opacity: 0;
    width: 0;
    height: 0;
  }

  .toggle-slider {
    position: absolute;
    inset: 0;
    background-color: #334155;
    border-radius: 9999px;
    transition: 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .toggle-slider:before {
    position: absolute;
    content: "";
    height: 18px;
    width: 18px;
    left: 3px;
    bottom: 3px;
    background-color: #ffffff;
    border-radius: 50%;
    transition: 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .switch-toggle.mini .toggle-slider:before {
    height: 14px;
    width: 14px;
  }

  .switch-toggle input:checked + .toggle-slider {
    background-color: #00e5ff;
    box-shadow: 0 0 10px rgba(0, 229, 255, 0.5);
  }

  .switch-toggle input:checked + .toggle-slider:before {
    transform: translateX(20px);
    background-color: #08111e;
  }

  .switch-toggle.mini input:checked + .toggle-slider:before {
    transform: translateX(16px);
  }

  /* Mute Switch Active Red Glowing State */
  .toggle-slider.mute-slider.muted-active {
    background-color: #ff4757 !important;
    box-shadow: 0 0 14px rgba(255, 71, 87, 0.6) !important;
  }

  .toggle-slider.mute-slider.muted-active:before {
    transform: translateX(20px);
    background-color: #ffffff !important;
  }

  /* Dynamic Track Fill Custom Sliders */
  .custom-slider {
    width: 100%;
    height: 6px;
    touch-action: pan-x;
    background: linear-gradient(
      to right,
      #00e5ff 0%,
      #00e5ff var(--val-percent, 50%),
      rgba(255, 255, 255, 0.1) var(--val-percent, 50%),
      rgba(255, 255, 255, 0.1) 100%
    );
    border-radius: 3px;
    outline: none;
    -webkit-appearance: none;
    appearance: none;
    cursor: pointer;
  }

  .custom-slider::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #00e5ff;
    cursor: pointer;
    box-shadow: 0 0 8px rgba(0, 229, 255, 0.7);
  }

  /* Master Volume Card */
  .master-volume-card {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    padding: 1.25rem;
    background: #1a202a;
    border: 1px solid rgba(0, 229, 255, 0.3);
    border-radius: 0.5rem;
    box-shadow: 0 0 16px rgba(0, 229, 255, 0.1);
  }

  .master-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .master-title-box {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .master-icon {
    font-size: 1.4rem;
  }

  .master-title {
    display: block;
    font-size: 1.05rem;
    font-weight: 700;
    color: #f8fafc;
  }

  .master-desc {
    font-size: 0.775rem;
    color: #94a3b8;
  }

  .mute-all-toggle-wrap {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .mute-label {
    font-size: 0.825rem;
    font-weight: 700;
    color: #94a3b8;
    transition: color 0.15s ease;
  }

  .mute-label.muted-active {
    color: #ff4757;
  }

  .master-slider-row {
    display: flex;
    align-items: center;
    gap: 1rem;
  }

  .master-slider {
    flex: 1;
    height: 8px;
  }

  .volume-percent-large {
    min-width: 60px;
    text-align: right;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 1.25rem;
    font-weight: 800;
    color: #00e5ff;
  }

  /* 2-Column Sound Grid & Disabled State */
  .sound-grid-2col {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
    transition: opacity 0.2s ease, filter 0.2s ease;
  }

  .sound-grid-2col.sound-disabled {
    opacity: 0.4;
    filter: grayscale(1);
    pointer-events: none;
  }

  .col-sfx-env {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .channel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.6rem;
  }

  .channel-name {
    display: block;
    font-size: 0.9rem;
    font-weight: 700;
    color: #f1f5f9;
  }

  .channel-desc {
    display: block;
    font-size: 0.75rem;
    color: #64748b;
  }

  .channel-actions {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .channel-val {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    color: #00e5ff;
    font-size: 0.875rem;
  }

  .accordion-btn {
    padding: 0.25rem 0.6rem;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 0.375rem;
    color: #94a3b8;
    font-size: 0.75rem;
    cursor: pointer;
  }

  .accordion-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    color: #f8fafc;
  }

  .subtoggles-box {
    margin-top: 0.85rem;
    padding-top: 0.75rem;
    border-top: 1px dashed rgba(255, 255, 255, 0.1);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .subtoggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.825rem;
    color: #cbd5e1;
  }

  /* Video & Graphics 3-Card Layout */
  .video-cards-stack {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .video-section-card {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    padding: 1.2rem 1.25rem;
    background: linear-gradient(180deg, rgba(22, 30, 44, 0.96) 0%, rgba(15, 22, 34, 0.96) 100%);
    border: 1px solid rgba(0, 229, 255, 0.22);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.04);
  }

  .video-card-head {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding-bottom: 0.75rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  }

  .video-card-head .card-title {
    margin: 0;
    font-size: 1rem;
    color: #f8fafc;
    letter-spacing: 0.02em;
  }

  .video-card-icon {
    width: 2rem;
    height: 2rem;
    border-radius: 0.45rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.35);
    color: #00e5ff;
    flex-shrink: 0;
  }

  .video-card-sub {
    margin: 0.15rem 0 0;
    font-size: 0.75rem;
    color: #8fa3bf;
    line-height: 1.35;
  }

  .card-inner-divider {
    height: 1px;
    background: rgba(255, 255, 255, 0.06);
    margin: 0.1rem 0;
  }

  .video-toggles-list {
    gap: 0.65rem;
  }

  .video-setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.7rem 0.9rem;
    background: rgba(9, 14, 24, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 0.5rem;
    transition: border-color 0.15s ease, background 0.15s ease;
  }

  .video-setting-row:hover {
    border-color: rgba(0, 229, 255, 0.22);
    background: rgba(11, 18, 30, 0.88);
  }

  .video-setting-row.wrap-on-narrow {
    flex-wrap: wrap;
  }

  .setting-copy {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
    min-width: 0;
    flex: 1;
  }

  .setting-title {
    font-size: 0.875rem;
    font-weight: 700;
    color: #f1f5f9;
    line-height: 1.3;
  }

  .setting-desc {
    font-size: 0.75rem;
    color: #8fa3bf;
    line-height: 1.4;
  }

  .setting-control {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-shrink: 0;
  }

  .slider-block {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.75rem 0.9rem;
    background: rgba(9, 14, 24, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 0.5rem;
    transition: opacity 0.2s ease;
  }

  .slider-block.control-dimmed {
    opacity: 0.58;
  }

  .slider-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.85rem;
    font-size: 0.85rem;
  }

  .param-val-pill {
    padding: 0.24rem 0.65rem;
    border-radius: 999px;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.35);
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 0.78rem;
    font-weight: 800;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .toggles-column {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .segmented-pills {
    display: flex;
    flex-wrap: wrap;
    background: #0b111e;
    padding: 0.25rem;
    border-radius: 0.5rem;
    border: 1px solid rgba(255, 255, 255, 0.1);
    gap: 0.25rem;
  }

  .fps-pills .seg-pill {
    padding: 0.35rem 0.62rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.76rem;
  }

  .seg-pill {
    padding: 0.35rem 0.75rem;
    background: transparent;
    border: none;
    border-radius: 0.375rem;
    color: #94a3b8;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .seg-pill:hover:not(.active) {
    color: #e2e8f0;
    background: rgba(255, 255, 255, 0.05);
  }

  .seg-pill.active {
    background: #00e5ff;
    color: #0b111e;
    font-weight: 800;
    box-shadow: 0 0 10px rgba(0, 229, 255, 0.35);
  }

  /* Info Tooltip Pattern */
  .label-with-tooltip {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .info-tooltip-wrapper {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: help;
    outline: none;
  }

  .info-help-icon {
    width: 0.85rem;
    height: 0.85rem;
    color: #64748b;
    transition: color 0.15s ease;
  }

  .info-tooltip-wrapper:hover .info-help-icon,
  .info-tooltip-wrapper:focus .info-help-icon {
    color: #00e5ff;
  }


  /* Ball Customization */
  .card-header-flex {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.6rem;
  }

  .exclusive-mode-selector {
    display: flex;
    gap: 0.25rem;
    background: #0b111e;
    padding: 0.2rem;
    border-radius: 0.5rem;
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  .mode-choice-btn {
    padding: 0.3rem 0.65rem;
    background: transparent;
    border: none;
    border-radius: 0.375rem;
    color: #94a3b8;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .mode-choice-btn.active {
    background: #00e5ff;
    color: #0b111e;
    font-weight: 700;
  }

  .ball-cards-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 0.55rem;
  }

  .ball-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0.65rem 0.4rem;
    background: rgba(11, 17, 30, 0.7);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.5rem;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .ball-card:hover {
    border-color: rgba(0, 229, 255, 0.4);
    background: rgba(0, 229, 255, 0.04);
  }

  .ball-card.selected {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.12);
    box-shadow: 0 0 12px rgba(0, 229, 255, 0.2);
  }

  .ball-circle {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    margin-bottom: 0.4rem;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .ball-circle canvas {
    width: 48px;
    height: 48px;
    display: block;
  }

  .ball-name {
    font-size: 0.775rem;
    color: #f1f5f9;
  }

  .pitch-cards-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
    gap: 0.65rem;
  }

  .pitch-card {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.5rem;
    background: rgba(11, 17, 30, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 0.55rem;
    cursor: pointer;
    text-align: left;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .pitch-card:hover {
    border-color: rgba(0, 229, 255, 0.48);
    background: rgba(0, 229, 255, 0.06);
  }

  .pitch-card.selected {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.13);
  }

  .pitch-card.is-locked {
    opacity: 0.85;
  }

  .pitch-thumb {
    width: 100%;
    border-radius: 0.35rem;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: #070b14;
  }

  .pitch-thumb canvas {
    width: 100%;
    height: auto;
    display: block;
    aspect-ratio: 168 / 100;
  }

  .pitch-meta-row {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .pitch-status-pill {
    font-size: 0.68rem;
    font-weight: 800;
    color: #94a3b8;
  }

  .pitch-status-pill.is-equipped {
    color: #4ade80;
  }

  .pitch-status-pill.is-locked {
    color: #facc15;
  }

  .pitch-shop-hint {
    margin-bottom: 0.6rem;
    padding: 0.5rem 0.75rem;
    border-radius: 0.45rem;
    background: rgba(250, 204, 21, 0.12);
    border: 1px solid rgba(250, 204, 21, 0.4);
    color: #fef08a;
    font-size: 0.78rem;
    font-weight: 700;
  }

  .solid-color-picker-box {
    display: flex;
    align-items: center;
    gap: 1.25rem;
    padding: 0.85rem;
    background: rgba(11, 17, 30, 0.7);
    border-radius: 0.5rem;
  }

  .color-preview-disc {
    width: 52px;
    height: 52px;
    flex-shrink: 0;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.3);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
    position: relative;
    overflow: hidden;
  }

  .ball-shine-overlay {
    position: absolute;
    inset: 0;
    background: radial-gradient(circle at 35% 35%, rgba(255, 255, 255, 0.6) 0%, transparent 60%);
  }

  .ball-palette-wrap {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .kit-palette-section {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.6rem;
    background: rgba(11, 17, 30, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.5rem;
  }

  .kit-channel-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.38rem;
  }

  .kit-channel-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.38rem;
    padding: 0.42rem 0.45rem;
    background: #0b111e;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 0.42rem;
    color: #94a3b8;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
    white-space: nowrap;
  }

  .kit-channel-btn:hover {
    border-color: rgba(0, 229, 255, 0.4);
    color: #e2e8f0;
  }

  .kit-channel-btn.active {
    background: rgba(0, 229, 255, 0.14);
    border-color: #00e5ff;
    color: #f8fafc;
    box-shadow: 0 0 10px rgba(0, 229, 255, 0.22);
  }

  .channel-dot {
    width: 13px;
    height: 13px;
    border-radius: 50%;
    border: 1.5px solid rgba(255, 255, 255, 0.45);
    flex-shrink: 0;
  }

  .palette-header-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .palette-header-line strong {
    color: #00e5ff;
    font-weight: 700;
    font-size: 0.73rem;
  }

  .palette-swatch-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.36rem;
  }

  .palette-swatch-grid.compact {
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.32rem;
  }

  .palette-swatch {
    width: 100%;
    aspect-ratio: 1;
    min-height: 24px;
    max-height: 30px;
    border-radius: 0.38rem;
    border: 2px solid rgba(255, 255, 255, 0.18);
    cursor: pointer;
    position: relative;
    transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
  }

  .palette-swatch:hover {
    transform: scale(1.08);
    border-color: rgba(255, 255, 255, 0.7);
    z-index: 2;
  }

  .palette-swatch.active {
    border-color: #00e5ff;
    box-shadow: 0 0 0 2px #050811, 0 0 10px rgba(0, 229, 255, 0.75);
    transform: scale(1.08);
    z-index: 3;
  }

  /* SECTION 4: EQUIPACIONES */
  .team-filter-tabs {
    display: flex;
    gap: 0.5rem;
  }

  .team-tab-pill {
    flex: 1;
    padding: 0.6rem 1rem;
    background: #1a202a;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 0.5rem;
    color: #94a3b8;
    font-size: 0.875rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .team-tab-pill.local.active {
    background: rgba(231, 76, 60, 0.15);
    border-color: #e74c3c;
    color: #ff6b6b;
  }

  .team-tab-pill.visitor.active {
    background: rgba(52, 152, 219, 0.15);
    border-color: #3498db;
    color: #00e5ff;
  }

  .kits-layout-grid {
    display: grid;
    grid-template-columns: 1fr 280px;
    gap: 1.25rem;
    width: 100%;
    max-width: 100%;
    overflow-x: hidden;
    box-sizing: border-box;
  }

  .kits-controls-col {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1.15rem;
    background: #080e18;
    border: 1px solid rgba(0, 229, 255, 0.2);
    border-radius: 0.5rem;
    min-width: 0;
    max-width: 100%;
    overflow-x: hidden;
    box-sizing: border-box;
  }

  .team-identity-block {
    display: flex;
    gap: 0.75rem;
    align-items: flex-end;
    padding: 0.85rem 1rem;
    background: #080e18;
    border: 1px solid rgba(0, 229, 255, 0.2);
    border-radius: 0.5rem;
    box-sizing: border-box;
    width: 100%;
    max-width: 100%;
    overflow-x: hidden;
  }

  .team-name-group {
    flex: 1;
  }

  .team-tag-group {
    width: 80px;
    flex-shrink: 0;
  }

  .team-tag-group input {
    text-align: center;
    font-family: 'JetBrains Mono', monospace;
    font-weight: 700;
  }

  /* Checkbox Contorno */
  .checkbox-option-box {
    padding: 0.4rem 0.15rem;
  }

  .checkbox-label {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    cursor: pointer;
    user-select: none;
  }

  .checkbox-label input[type="checkbox"] {
    position: absolute;
    opacity: 0;
    cursor: pointer;
    height: 0;
    width: 0;
  }

  .checkbox-custom {
    width: 18px;
    height: 18px;
    background: #0b111e;
    border: 1.5px solid rgba(0, 229, 255, 0.45);
    border-radius: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.15s ease;
    flex-shrink: 0;
  }

  .checkbox-label input[type="checkbox"]:checked ~ .checkbox-custom {
    background: #00e5ff;
    border-color: #00e5ff;
    box-shadow: 0 0 10px rgba(0, 229, 255, 0.4);
  }

  .checkbox-custom::after {
    content: "";
    display: none;
    width: 4px;
    height: 8px;
    border: solid #050811;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
    margin-bottom: 2px;
  }

  .checkbox-label input[type="checkbox"]:checked ~ .checkbox-custom::after {
    display: block;
  }

  .checkbox-text {
    font-size: 0.8rem;
    color: #e2e8f0;
    font-weight: 600;
  }

  .input-group {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .input-group label {
    font-size: 0.775rem;
    color: #94a3b8;
    font-weight: 600;
  }

  .input-group input[type="text"] {
    padding: 0.45rem 0.65rem;
    background: #0b111e;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 0.375rem;
    color: #f8fafc;
    font-size: 0.85rem;
  }

  .group-subtitle {
    font-size: 0.8rem;
    font-weight: 700;
    color: #cbd5e1;
  }

  /* 16 patterns grid without text labels */
  .patterns-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.45rem;
  }

  .pattern-card {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.42rem;
    background: rgba(11, 17, 30, 0.6);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.5rem;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .pattern-card:hover {
    border-color: rgba(0, 229, 255, 0.4);
    transform: scale(1.04);
  }

  .pattern-card.active {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.15);
    box-shadow: 0 0 10px rgba(0, 229, 255, 0.3);
  }

  .pattern-sample {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.22);
  }

  /* Kit Preview Column */
  .kits-preview-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.65rem;
    padding: 1rem;
    background: #080e18;
    border: 1px solid rgba(0, 229, 255, 0.2);
    border-radius: 0.5rem;
    justify-content: center;
    min-width: 0;
    max-width: 100%;
    overflow-x: hidden;
    box-sizing: border-box;
  }

  .preview-title {
    font-size: 0.85rem;
    font-weight: 700;
    color: #f8fafc;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .tactical-pitch-box {
    width: 100%;
    height: 190px;
    background: #143521;
    border: 2px solid rgba(255, 255, 255, 0.15);
    border-radius: 0.5rem;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-evenly;
    overflow: hidden;
    box-shadow: inset 0 0 30px rgba(0, 0, 0, 0.6);
  }

  .pitch-preview-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.45rem;
    z-index: 2;
  }

  .pitch-preview-label {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.65rem;
    color: rgba(255, 255, 255, 0.7);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .tactical-pitch-lines {
    position: absolute;
    inset: 10px;
    border: 1px solid rgba(255, 255, 255, 0.3);
  }

  .tactical-pitch-lines::after {
    content: "";
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 70px;
    height: 70px;
    border: 1px solid rgba(255, 255, 255, 0.3);
    border-radius: 50%;
  }

  .kit-live-disc {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    border: 3px solid;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.6);
  }

  .captain-badge {
    position: relative;
    z-index: 2;
    font-family: 'JetBrains Mono', monospace;
    font-size: 1.25rem;
    font-weight: 900;
    letter-spacing: -0.04em;
    text-shadow: 0 2px 4px rgba(0, 0, 0, 0.8);
  }

  /* SECTION 5: AVATAR Y EMOTES */
  .compact-avatar-editor {
    display: flex;
    align-items: center;
    gap: 1.5rem;
    padding: 1.15rem;
    background: #1a202a;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.5rem;
  }

  .avatar-disc-side {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
  }

  .hero-disc-circle {
    width: 68px;
    height: 68px;
    border-radius: 50%;
    background: #00e5ff;
    border: 3px solid #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 6px 18px rgba(0, 229, 255, 0.4);
    position: relative;
    overflow: hidden;
  }

  .hero-disc-text {
    font-family: 'JetBrains Mono', monospace;
    font-size: 1.6rem;
    font-weight: 900;
    color: #08111e;
  }

  .hero-disc-emoji {
    font-size: 1.9rem;
    line-height: 1;
  }

  .hero-disc-shine {
    position: absolute;
    inset: 0;
    background: radial-gradient(circle at 30% 30%, rgba(255, 255, 255, 0.5) 0%, transparent 60%);
  }

  .player-nick-badge {
    font-size: 0.85rem;
    font-weight: 700;
    color: #f8fafc;
  }

  .avatar-controls-cartucho {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .avatar-mode-segmented {
    display: flex;
    background: #0b111e;
    padding: 0.25rem;
    border-radius: 0.5rem;
    border: 1px solid rgba(255, 255, 255, 0.1);
    gap: 0.25rem;
  }

  .mode-seg-btn {
    flex: 1;
    padding: 0.45rem;
    background: transparent;
    border: none;
    border-radius: 0.375rem;
    color: #94a3b8;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .mode-seg-btn.active {
    background: #00e5ff;
    color: #0b111e;
    font-weight: 700;
  }

  .initials-compact-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .initials-compact-row label {
    font-size: 0.825rem;
    color: #cbd5e1;
  }

  .initials-input-field {
    width: 70px;
    padding: 0.4rem 0.6rem;
    background: #0b111e;
    border: 1px solid rgba(0, 229, 255, 0.3);
    border-radius: 0.375rem;
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 1.15rem;
    font-weight: 800;
    text-align: center;
  }

  /* Username Change Card */
  .username-change-card {
    background: #141b26;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.5rem;
    padding: 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .lock-status-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.25rem 0.55rem;
    border-radius: 4px;
    letter-spacing: 0.02em;
  }

  .lock-status-badge.available {
    background: rgba(34, 197, 94, 0.15);
    border: 1px solid rgba(34, 197, 94, 0.4);
    color: #4ade80;
  }

  .lock-status-badge.locked {
    background: rgba(239, 68, 68, 0.15);
    border: 1px solid rgba(239, 68, 68, 0.4);
    color: #f87171;
  }

  .name-locked-notice p {
    font-size: 0.88rem;
    color: #94a3b8;
    line-height: 1.45;
  }

  .name-edit-form {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .name-input-group {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .name-input-group label {
    font-size: 0.82rem;
    color: #cbd5e1;
    font-weight: 600;
  }

  .input-with-btn {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    flex-wrap: wrap;
  }

  .name-field {
    flex: 1;
    min-width: 190px;
    max-width: 280px;
    font-size: 0.92rem;
    font-weight: 700;
    text-align: left;
    padding: 0.56rem 0.8rem;
  }

  /* Cyber-Sport CTA Buttons (Auth & Rename) */
  .cyber-btn {
    position: relative;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.65rem 1.2rem;
    border-radius: 0.45rem;
    font-family: 'Chakra Petch', 'Outfit', 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.82rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    cursor: pointer;
    transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s ease, filter 0.18s ease, border-color 0.18s ease;
    user-select: none;
    white-space: nowrap;
  }

  .cyber-btn-icon {
    flex-shrink: 0;
  }

  .cyber-btn-auth {
    background: linear-gradient(135deg, #00e5ff 0%, #0ea5e9 52%, #0284c7 100%);
    border: 1px solid rgba(165, 243, 252, 0.85);
    color: #04111d;
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.5),
      inset 0 -2px 0 rgba(3, 105, 161, 0.7),
      0 4px 16px rgba(0, 229, 255, 0.28);
  }

  .cyber-btn-auth::before {
    content: '';
    position: absolute;
    top: 0;
    left: -120%;
    width: 65%;
    height: 100%;
    background: linear-gradient(110deg, transparent 0%, rgba(255, 255, 255, 0.45) 50%, transparent 100%);
    transform: skewX(-20deg);
    transition: left 0.45s ease;
    pointer-events: none;
  }

  .cyber-btn-auth:hover {
    transform: translateY(-2px);
    filter: brightness(1.06);
    border-color: #ecfeff;
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.65),
      inset 0 -2px 0 rgba(3, 105, 161, 0.8),
      0 0 22px rgba(0, 229, 255, 0.52),
      0 8px 20px rgba(2, 132, 199, 0.35);
  }

  .cyber-btn-auth:hover::before {
    left: 150%;
  }

  .cyber-btn-auth:active {
    transform: translateY(0) scale(0.98);
  }

  .cyber-btn-rename {
    background: linear-gradient(135deg, #ffd700 0%, #f59e0b 55%, #d97706 100%);
    border: 1px solid rgba(254, 240, 138, 0.8);
    color: #1a1002;
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.55),
      inset 0 -2px 0 rgba(146, 64, 14, 0.72),
      0 4px 14px rgba(245, 158, 11, 0.24);
  }

  .cyber-btn-rename:hover:not(:disabled) {
    transform: translateY(-1.5px);
    filter: brightness(1.06);
    border-color: #fef9c3;
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.65),
      inset 0 -2px 0 rgba(146, 64, 14, 0.8),
      0 0 20px rgba(251, 191, 36, 0.52),
      0 6px 16px rgba(217, 119, 6, 0.32);
  }

  .cyber-btn-rename:active:not(:disabled) {
    transform: translateY(0) scale(0.98);
  }

  .cyber-btn-rename:disabled {
    background: linear-gradient(135deg, #273041 0%, #1e2533 100%);
    border-color: rgba(148, 163, 184, 0.22);
    color: #64748b;
    box-shadow: none;
    cursor: not-allowed;
    opacity: 0.75;
    transform: none;
  }

  .warning-alert-text {
    font-size: 0.78rem;
    color: #f59e0b;
    margin-top: 0.25rem;
  }

  .error-msg {
    font-size: 0.8rem;
    color: #ef4444;
    font-weight: 600;
  }

  .success-msg {
    font-size: 0.8rem;
    color: #22c55e;
    font-weight: 600;
  }

  /* Emotes Toggle Card */
  .toggle-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .toggle-card-title {
    display: block;
    font-size: 0.95rem;
    color: #f1f5f9;
  }

  /* Custom Triggers Editor Table */
  .triggers-header {
    margin-bottom: 0.75rem;
  }

  .triggers-subtitle {
    display: block;
    font-size: 0.75rem;
    color: #64748b;
  }

  .triggers-table-wrap {
    overflow-x: auto;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.5rem;
    margin-bottom: 0.75rem;
  }

  .triggers-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.85rem;
  }

  .triggers-table th {
    padding: 0.5rem 0.75rem;
    background: #0b111e;
    color: #94a3b8;
    text-align: left;
    font-weight: 600;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  .actions-th {
    width: 60px;
    text-align: center !important;
  }

  .triggers-table td {
    padding: 0.45rem 0.75rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
    background: rgba(18, 27, 46, 0.5);
  }

  .code-wrapper {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .code-wrapper code {
    font-family: monospace;
    color: #38bdf8;
    font-size: 0.8rem;
  }

  .inline-trigger-edit {
    padding: 0.25rem 0.5rem;
    background: #0b111e;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 0.25rem;
    color: #f1f5f9;
    font-size: 0.8rem;
    width: 110px;
  }

  .delete-td {
    text-align: center;
  }

  .btn-delete-row {
    padding: 0.2rem 0.45rem;
    background: transparent;
    border: 1px solid rgba(239, 68, 68, 0.3);
    border-radius: 0.25rem;
    color: #ef4444;
    cursor: pointer;
    font-weight: 700;
  }

  .btn-delete-row:hover {
    background: rgba(239, 68, 68, 0.2);
    border-color: #ef4444;
  }

  .add-trigger-form {
    display: flex;
    align-items: flex-end;
    gap: 0.75rem;
    padding: 0.65rem 0.75rem;
    background: rgba(11, 17, 30, 0.7);
    border-radius: 0.5rem;
  }

  .input-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .input-field label {
    font-size: 0.75rem;
    color: #94a3b8;
  }

  .input-field input {
    padding: 0.35rem 0.55rem;
    background: #0b111e;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 0.375rem;
    color: #f1f5f9;
    font-size: 0.825rem;
  }

  .emoji-field {
    width: 68px;
  }

  .btn-add-trigger {
    padding: 0.45rem 0.85rem;
    background: rgba(0, 229, 255, 0.15);
    border: 1px solid #00e5ff;
    border-radius: 0.375rem;
    color: #00e5ff;
    font-size: 0.825rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
    transition: all 0.15s ease;
  }

  .btn-add-trigger:hover:not(:disabled) {
    background: #00e5ff;
    color: #0b111e;
    box-shadow: 0 0 10px rgba(0, 229, 255, 0.4);
  }

  .btn-add-trigger:disabled {
    opacity: 0.4;
    cursor: not-allowed;
    border-color: rgba(255, 255, 255, 0.2);
    color: #64748b;
  }

  /* Controles numéricos estilizados para Zoom (0.40x - 2.50x) */
  .zoom-stepper-control {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }

  .zoom-step-btn {
    width: 1.45rem;
    height: 1.45rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 0.25rem;
    border: 1px solid rgba(0, 229, 255, 0.25);
    background: rgba(0, 229, 255, 0.1);
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.85rem;
    font-weight: 800;
    cursor: pointer;
    line-height: 1;
    transition: all 0.15s ease;
    flex-shrink: 0;
  }

  .zoom-step-btn:hover:not(:disabled) {
    background: #00e5ff;
    color: #050811;
    box-shadow: 0 0 8px rgba(0, 229, 255, 0.45);
  }

  .zoom-step-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .zoom-presets-row {
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 0.38rem;
  }

  .zoom-preset-chip {
    padding: 0.15rem 0.45rem;
    font-size: 0.72rem;
    font-family: 'JetBrains Mono', monospace;
    font-weight: 700;
    border-radius: 0.25rem;
    border: 1px solid rgba(0, 229, 255, 0.2);
    background: rgba(0, 229, 255, 0.06);
    color: #94a3b8;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .zoom-preset-chip:hover {
    background: rgba(0, 229, 255, 0.18);
    color: #00e5ff;
    border-color: rgba(0, 229, 255, 0.4);
  }

  .zoom-preset-chip.active {
    background: #00e5ff;
    color: #050811;
    border-color: #00e5ff;
    box-shadow: 0 0 8px rgba(0, 229, 255, 0.45);
  }

  /* Controles numéricos estilizados para Extrapolación (0 - 250 ms) */
  .extrap-stepper-group {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    background: #080e18;
    border: 1px solid rgba(0, 229, 255, 0.28);
    border-radius: 0.375rem;
    padding: 0.15rem 0.25rem;
  }

  .extrap-step-btn {
    width: 1.45rem;
    height: 1.45rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 0.25rem;
    border: 1px solid rgba(0, 229, 255, 0.25);
    background: rgba(0, 229, 255, 0.1);
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.85rem;
    font-weight: 800;
    cursor: pointer;
    line-height: 1;
    transition: all 0.15s ease;
  }

  .extrap-step-btn:hover:not(:disabled) {
    background: #00e5ff;
    color: #050811;
    box-shadow: 0 0 8px rgba(0, 229, 255, 0.45);
  }

  .extrap-step-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .extrap-number-input {
    width: 2.6rem;
    background: transparent;
    border: none;
    outline: none;
    color: #00e5ff;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.82rem;
    font-weight: 800;
    text-align: right;
    appearance: textfield;
    -moz-appearance: textfield;
  }

  .extrap-number-input::-webkit-outer-spin-button,
  .extrap-number-input::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  .extrap-unit-badge {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    color: #94a3b8;
    padding-right: 0.15rem;
    user-select: none;
  }

  .movement-mode-card {
    border-color: rgba(0, 229, 255, 0.35);
    background: #0d1626;
  }

  .movement-mode-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .swap-notice-pill {
    font-size: 0.76rem;
    font-weight: 600;
    color: #ffd700;
    background: rgba(255, 215, 0, 0.08);
    border: 1px solid rgba(255, 215, 0, 0.35);
    border-radius: 6px;
    padding: 0.45rem 0.75rem;
    margin-bottom: 0.65rem;
  }

  .dimmed-controls {
    opacity: 0.68;
  }

  .card-mode-tag {
    display: inline-block;
    margin-left: 0.5rem;
    padding: 0.12rem 0.45rem;
    border-radius: 4px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.3);
    vertical-align: middle;
  }

  .floating-subtoggles-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
    padding: 0.55rem 0.65rem;
    background: #090f1b;
    border: 1px solid rgba(0, 229, 255, 0.18);
    border-radius: 0.45rem;
  }

  .floating-subtoggle-chip {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.74rem;
    color: #cbd5e1;
    cursor: pointer;
    user-select: none;
  }

  .floating-subtoggle-chip input[type='checkbox'] {
    accent-color: #00e5ff;
    width: 14px;
    height: 14px;
    cursor: pointer;
  }

  .account-summary-card,
  .account-stats-card,
  .account-guest-card {
    background: #0d1626;
    border: 1px solid rgba(0, 229, 255, 0.25);
    border-radius: 0.65rem;
    padding: 0.72rem 0.9rem;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .account-summary-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.85rem;
    flex-wrap: wrap;
  }

  .account-identity-block {
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
  }

  .account-display-name {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.15rem;
    font-weight: 900;
    color: #ffffff;
    letter-spacing: 0.03em;
  }

  .account-email-line {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .account-badges-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .account-badge {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.7rem;
    font-weight: 800;
    text-transform: uppercase;
    padding: 0.2rem 0.52rem;
    border-radius: 0.32rem;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: #080e18;
    color: #cbd5e1;
  }

  .account-badge.verify-badge.verified {
    border-color: rgba(46, 204, 113, 0.55);
    color: #2ecc71;
  }

  .account-badge.elo-badge {
    border-color: rgba(255, 215, 0, 0.5);
    color: #ffd700;
  }

  .account-stats-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.45rem;
  }

  .account-stat-box {
    background: #080e18;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.45rem;
    padding: 0.42rem 0.55rem;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .stat-box-label {
    font-size: 0.7rem;
    color: #94a3b8;
    font-weight: 600;
  }

  .stat-box-val {
    font-family: 'JetBrains Mono', monospace;
    font-size: 1rem;
    font-weight: 800;
    color: #f8fafc;
  }

  .stat-box-val.stat-green { color: #2ecc71; }
  .stat-box-val.stat-red { color: #ff4757; }
  .stat-box-val.stat-cyan { color: #00e5ff; }
  .stat-box-val.stat-gold { color: #ffd700; }

  .account-guest-card {
    align-items: flex-start;
  }

  .account-guest-copy p {
    margin: 0.35rem 0 0;
    font-size: 0.84rem;
    line-height: 1.45;
    color: #cbd5e1;
  }

  .tab-lock-icon {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: #94a3b8;
    opacity: 0.85;
  }

  .tab-btn.locked:hover .tab-lock-icon {
    color: #fbbf24;
  }

  .guest-lock-card {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    padding: 1.25rem;
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(251, 191, 36, 0.35);
    border-radius: 0.75rem;
  }

  .guest-lock-header {
    display: flex;
    align-items: center;
  }

  .guest-lock-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.3rem 0.65rem;
    border-radius: 999px;
    background: rgba(251, 191, 36, 0.14);
    border: 1px solid rgba(251, 191, 36, 0.4);
    color: #fbbf24;
    font-size: 0.74rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .auto-extrap-controls {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-shrink: 0;
  }

  .val-badge {
    padding: 0.2rem 0.55rem;
    border-radius: 999px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    white-space: nowrap;
    background: rgba(148, 163, 184, 0.14);
    border: 1px solid rgba(148, 163, 184, 0.3);
    color: #cbd5e1;
  }

  .auto-extrap-badge {
    background: rgba(0, 229, 255, 0.14);
    border: 1px solid rgba(0, 229, 255, 0.35);
    color: #00e5ff;
  }

  .visual-customization-stack {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .ball-era-badge {
    margin-top: 0.2rem;
    padding: 0.1rem 0.42rem;
    border-radius: 999px;
    background: rgba(0, 229, 255, 0.12);
    border: 1px solid rgba(0, 229, 255, 0.28);
    color: #7dd3fc;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.03em;
  }

  .scoreboard-cards-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 0.75rem;
  }

  .scoreboard-design-card {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.7rem;
    background: rgba(11, 17, 30, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 0.6rem;
    cursor: pointer;
    text-align: left;
    transition: border-color 0.15s ease, background 0.15s ease;
  }

  .scoreboard-design-card:hover {
    border-color: rgba(0, 229, 255, 0.45);
    background: rgba(0, 229, 255, 0.05);
  }

  .scoreboard-design-card.selected {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.12);
    box-shadow: 0 0 12px rgba(0, 229, 255, 0.18);
  }

  .scoreboard-live-preview {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.35rem;
    background: rgba(6, 10, 20, 0.85);
    border-radius: 0.45rem;
    overflow: hidden;
  }

  .scoreboard-card-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  /* Mobile Touch Controls & HUD Section Styles */
  .mobile-controls-card {
    border-color: rgba(0, 229, 255, 0.22);
    background: linear-gradient(180deg, rgba(16, 26, 44, 0.92) 0%, #1a202a 100%);
  }

  .mobile-controls-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.95rem;
  }

  .mobile-controls-stack {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .mobile-setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.65rem 0.85rem;
    background: rgba(11, 17, 30, 0.55);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 0.45rem;
  }

  .mobile-hud-layout-box {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 0.8rem 0.9rem;
    background: rgba(11, 17, 30, 0.65);
    border: 1px solid rgba(0, 229, 255, 0.2);
    border-radius: 0.45rem;
  }

  .mobile-hud-actions-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
  }

  .btn-hud-edit,
  .btn-hud-reset {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.45rem;
    padding: 0.55rem 0.95rem;
    border-radius: 0.45rem;
    font-family: 'Chivo', system-ui, sans-serif;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .btn-hud-edit {
    background: rgba(0, 229, 255, 0.14);
    border: 1px solid rgba(0, 229, 255, 0.5);
    color: #00e5ff;
    box-shadow: 0 0 12px rgba(0, 229, 255, 0.16);
  }

  .btn-hud-edit:hover {
    background: rgba(0, 229, 255, 0.24);
    border-color: #00e5ff;
    color: #ffffff;
  }

  .btn-hud-reset {
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #cbd5e1;
  }

  .btn-hud-reset:hover {
    background: rgba(239, 68, 68, 0.15);
    border-color: rgba(239, 68, 68, 0.45);
    color: #fecaca;
  }

  /* Responsive Adjustments — Mobile Landscape & Compact Touch Viewports */
  @media (max-height: 520px), (max-width: 960px) {
    .sidebar-back-row {
      padding: 0 0.65rem 0.45rem;
    }

    .header-back-btn {
      padding: 0.32rem 0.7rem;
      font-size: 0.74rem;
    }

    .modal-backdrop {
      padding: max(0.35rem, env(safe-area-inset-top, 0.35rem))
        max(0.5rem, env(safe-area-inset-right, 0.5rem))
        max(0.35rem, env(safe-area-inset-bottom, 0.35rem))
        max(0.5rem, env(safe-area-inset-left, 0.5rem));
    }

    .settings-modal-card {
      height: calc(100dvh - 0.7rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
      max-height: calc(100dvh - 0.7rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
      max-width: 100%;
    }

    .tactical-pitch-box {
      height: 150px;
    }

    .tabs-sidebar {
      width: 185px;
      padding: 0.6rem 0;
      overflow-y: auto;
      touch-action: pan-y;
      -webkit-overflow-scrolling: touch;
    }

    .sidebar-header {
      margin-bottom: 0.6rem;
      padding: 0 0.75rem;
      gap: 0.5rem;
    }

    .settings-icon-box {
      width: 1.85rem;
      height: 1.85rem;
    }

    .main-header {
      font-size: 0.82rem;
    }

    .sub-header {
      font-size: 0.62rem;
    }

    .tab-btn {
      padding: 0.55rem 0.8rem;
      font-size: 0.78rem;
      gap: 0.5rem;
    }

    .tab-content,
    .controls-scroll-area,
    .settings-scroll-area {
      touch-action: pan-y;
      -webkit-overflow-scrolling: touch;
    }

    .tab-pane {
      padding: 0.85rem 1rem;
      gap: 0.75rem;
    }

    .section-heading {
      font-size: 1.2rem;
    }

    .controls-card,
    .channel-card,
    .graphics-card,
    .triggers-editor-card,
    .emotes-toggle-card {
      padding: 0.8rem 0.9rem;
    }

    .mobile-setting-row,
    .video-setting-row,
    .slider-meta {
      flex-wrap: wrap;
    }

    .custom-slider,
    input[type='range'] {
      touch-action: pan-x;
    }
  }

  .kits-scroll-area {
    padding-right: 0.35rem;
  }

  .danger-delete-card {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding: 0.95rem 1.05rem;
    border-radius: 0.55rem;
    background: rgba(127, 29, 29, 0.16);
    border: 1px solid rgba(248, 113, 113, 0.38);
  }

  .account-logout-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.85rem;
    flex-wrap: wrap;
    padding: 0.9rem 1.05rem;
    border-radius: 0.55rem;
    background: rgba(15, 23, 42, 0.78);
    border: 1px solid rgba(56, 189, 248, 0.28);
  }

  .logout-copy {
    flex: 1 1 220px;
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
  }

  .settings-logout-btn {
    min-height: 38px;
    padding: 0.5rem 1.05rem;
    border-radius: 0.45rem;
    border: 1px solid rgba(248, 113, 113, 0.55);
    background: rgba(239, 68, 68, 0.18);
    color: #fecaca;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
  }

  .settings-logout-btn:hover {
    background: rgba(239, 68, 68, 0.32);
    color: #ffffff;
  }

  .danger-title {
    color: #fca5a5 !important;
  }

  .delete-confirm-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    align-items: center;
  }

  .delete-confirm-input {
    flex: 1 1 200px;
    min-width: 0;
  }

  .danger-delete-btn {
    padding: 0.55rem 0.95rem;
    min-height: 38px;
    border-radius: 0.45rem;
    border: 1px solid rgba(248, 113, 113, 0.65);
    background: rgba(220, 38, 38, 0.25);
    color: #fecaca;
    font-size: 0.78rem;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
  }

  .danger-delete-btn:hover:not(:disabled) {
    background: rgba(220, 38, 38, 0.42);
    color: #ffffff;
  }

  .danger-delete-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .legal-overview-card {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1rem;
    border-radius: 0.6rem;
    background: rgba(15, 23, 42, 0.72);
    border: 1px solid rgba(0, 229, 255, 0.24);
  }

  .legal-overview-copy {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.45;
    color: #cbd5e1;
  }

  .legal-docs-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
  }

  .legal-doc-open-btn {
    text-align: left;
    text-decoration: none;
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    padding: 0.75rem 0.85rem;
    border-radius: 0.5rem;
    border: 1px solid rgba(148, 163, 184, 0.22);
    background: rgba(9, 14, 27, 0.88);
    color: #f8fafc;
    cursor: pointer;
    transition: border-color 0.16s ease, background 0.16s ease, transform 0.14s ease;
  }

  .legal-doc-open-btn:hover {
    border-color: rgba(0, 229, 255, 0.6);
    background: rgba(15, 23, 42, 0.96);
    transform: translateY(-1px);
  }

  .legal-doc-btn-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.82rem;
  }

  .legal-doc-arrow {
    font-size: 0.72rem;
    color: #67e8f9;
    font-weight: 700;
  }

  .legal-doc-summary {
    font-size: 0.72rem;
    line-height: 1.35;
    color: #94a3b8;
  }

  .legal-support-note {
    margin: 0;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .legal-support-note a {
    color: #67e8f9;
    font-weight: 700;
    text-decoration: none;
  }

  @media (max-width: 820px) {
    .kits-layout-grid,
    .legal-docs-grid {
      grid-template-columns: 1fr;
    }
    .sound-grid-2col {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 560px) {
    .kit-channel-tabs {
      grid-template-columns: repeat(3, 1fr);
    }
    .kit-channel-btn {
      font-size: 0.66rem;
      padding: 0.36rem 0.25rem;
    }
    .solid-color-picker-box {
      flex-direction: column;
      align-items: flex-start;
    }
  }

  @media (max-width: 680px) and (min-height: 521px) {
    .settings-modal-card {
      flex-direction: column;
      height: calc(100dvh - 0.7rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
      max-height: calc(100dvh - 0.7rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
    }
    .tabs-sidebar {
      width: 100%;
      height: auto;
      flex-shrink: 0;
      flex-direction: row;
      align-items: center;
      overflow-x: auto;
      touch-action: pan-x;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: none;
      border-right: none;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      padding: 0.45rem;
      gap: 0.45rem;
    }
    .sidebar-back-row {
      padding: 0;
      flex-shrink: 0;
    }
    .sidebar-header {
      display: none;
    }
    .nav-tabs {
      flex-direction: row;
      border-top: none;
    }
    .tab-btn {
      border-bottom: none;
      border-left: none;
      border-bottom: 2px solid transparent;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .tab-btn.active {
      border-left: none;
      border-bottom: 2px solid #00e5ff;
    }
    .sound-grid-2col,
    .kits-layout-grid {
      grid-template-columns: 1fr;
    }
    .ball-cards-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  /* Gamepad & Music Player Extensions */
  .gamepad-controls-card {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .gamepad-header-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .gamepad-status-pill {
    padding: 0.3rem 0.75rem;
    border-radius: 9999px;
    font-size: 0.72rem;
    font-weight: 700;
    background: rgba(148, 163, 184, 0.14);
    border: 1px solid rgba(148, 163, 184, 0.35);
    color: #94a3b8;
  }

  .gamepad-status-pill.connected {
    background: rgba(16, 185, 129, 0.16);
    border-color: rgba(16, 185, 129, 0.55);
    color: #34d399;
  }

  .gamepad-deadzone-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.9rem;
    padding: 0.55rem 0.75rem;
    background: rgba(15, 23, 42, 0.6);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 0.45rem;
    flex-wrap: wrap;
  }

  .gamepad-slider-wrap {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    min-width: 180px;
    flex: 1;
    max-width: 260px;
  }

  .gamepad-actions-footer {
    display: flex;
    justify-content: flex-end;
  }

  .music-player-card {
    margin-top: 0.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .music-controls-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .music-transport-btns {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .music-play-btn {
    border-color: rgba(0, 229, 255, 0.55);
    color: #00e5ff;
  }

  .music-toggles-inline {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    flex-wrap: wrap;
  }

  .music-inline-check {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.78rem;
    color: #cbd5e1;
    cursor: pointer;
  }

  .music-track-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .music-track-pill {
    padding: 0.32rem 0.65rem;
    border-radius: 0.4rem;
    background: rgba(15, 23, 42, 0.75);
    border: 1px solid rgba(148, 163, 184, 0.24);
    color: #cbd5e1;
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .music-track-pill:hover {
    border-color: rgba(0, 229, 255, 0.55);
    color: #ffffff;
  }

  .music-track-pill.active {
    background: rgba(0, 229, 255, 0.16);
    border-color: #00e5ff;
    color: #67e8f9;
  }

  .controls-subtabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    padding: 0 0 0.65rem 0;
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
    margin-bottom: 0.65rem;
    flex-shrink: 0;
  }

  .controls-subtab-btn {
    padding: 0.42rem 0.85rem;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: #0d1626;
    color: #94a3b8;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
  }

  .controls-subtab-btn:hover {
    border-color: #38bdf8;
    color: #e2e8f0;
  }

  .controls-subtab-btn.active {
    background: rgba(0, 229, 255, 0.16);
    border-color: #00e5ff;
    color: #67e8f9;
  }

  .tab-content,
  .tab-pane,
  .controls-scroll-area,
  .settings-scroll-area {
    min-width: 0;
    max-width: 100%;
    overflow-x: hidden;
    box-sizing: border-box;
  }
</style>
