// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/svelte';
import { GAMEPLAY_PRESETS } from '@legacyx/core';
import { gameUI } from '../../src/ui/state/gameUI.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { SharedSimSync } from '../../src/net/SharedSimSync.js';
import { PeerConnection } from '../../src/net/PeerConnection.js';
import { parseLegalDocFromLocation, LEGAL_OPERATOR } from '../../src/legal/legalContent.js';
import PhysicsModal from '../../src/ui/modals/PhysicsModal.svelte';
import TeamSelectModal from '../../src/ui/modals/TeamSelectModal.svelte';
import InGameHUD from '../../src/ui/hud/InGameHUD.svelte';
import SettingsModal from '../../src/ui/modals/SettingsModal.svelte';
import Gatekeeper from '../../src/ui/screens/Gatekeeper.svelte';
import Lobby from '../../src/ui/screens/Lobby.svelte';
import LegalModal from '../../src/ui/modals/LegalModal.svelte';

describe('Overhaul Client Suite: Mobile Carousel, Modifiers Presets, Legal, Discord & Net Fixes', () => {
  beforeEach(() => {
    gameUI.currentScreen = 'IN_GAME';
    gameUI.isHost = true;
    gameUI.isAdmin = true;
    gameUI.matchPhase = 2;
    gameUI.fsmPhase = 'PLAYING';
    gameUI.activeModal = 'NONE';
    gameUI.activeSlide = 'MENU';
    gameUI.setViewportEnvironment(1280, 720, false, false, false, false);
    gameUI.activeLegalDoc = null;
    gameUI.pingMs = 34;
    gameUI.fps = 60;
    gameUI.chatMessages = [];
    gameUI.resetGameplayConfigToDefault();

    userProfile.isAuthenticated = false;
    userProfile.isGuest = true;
    userProfile.username = '';
    userProfile.email = '';
  });

  it('PhysicsModal exposes Presets tab and staminaRechargeDelay modifier', () => {
    gameUI.activeModifiersTab = 'presets';
    const presetsView = render(PhysicsModal);
    for (const preset of Object.values(GAMEPLAY_PRESETS)) {
      expect(presetsView.container.textContent).toContain(preset.name);
    }
    presetsView.unmount();

    gameUI.activeModifiersTab = 'mechanics';
    const mechView = render(PhysicsModal);
    expect(mechView.container.textContent).toContain('Espera inmóvil para recarga');
    mechView.unmount();
  });

  it('Mobile UI hides HUD telemetry corner, shows Ping/FPS beside Room ID, and mounts 3-panel swipe carousel + Chat', () => {
    gameUI.setViewportEnvironment(844, 390, true, false, true, true);

    const hudView = render(InGameHUD);
    expect(hudView.container.querySelector('.hud-telemetry-corner')).toBeNull();
    hudView.unmount();

    const menuView = render(TeamSelectModal);
    expect(menuView.container.textContent).toContain('34 ms');
    expect(menuView.container.textContent).toContain('60 FPS');
    expect(menuView.container.querySelector('#slide-chat')).not.toBeNull();
    expect(menuView.container.textContent).toContain('CHAT DE LA SALA');
    expect(menuView.container.querySelector('.mobile-carousel-indicator')).not.toBeNull();
    expect(menuView.container.querySelector('#btn-goto-stats')).toBeNull();
    expect(menuView.container.querySelector('#btn-goto-menu')).toBeNull();
    menuView.unmount();
  });

  it('SettingsModal mounts shared KitEditor with scroll-safe controls and exposes Social + Legal + Delete Account', () => {
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.username = 'ProPlayer';

    gameUI.activeSettingsTab = 'kits';
    const kitsView = render(SettingsModal);
    expect(kitsView.container.querySelector('.kit-pattern-badge')).not.toBeNull();
    kitsView.unmount();

    gameUI.activeSettingsTab = 'social';
    const socialView = render(SettingsModal);
    expect(socialView.container.innerHTML).toContain('https://discord.gg/VBg4fqdY4N');
    expect(socialView.container.textContent).toContain('Instagram');
    expect(socialView.container.textContent).toContain('TikTok');
    socialView.unmount();

    gameUI.activeSettingsTab = 'legal';
    const legalTabView = render(SettingsModal);
    expect(legalTabView.container.textContent).toContain(LEGAL_OPERATOR.owner);
    expect(legalTabView.container.textContent).toContain(LEGAL_OPERATOR.supportEmail);
    legalTabView.unmount();

    gameUI.activeSettingsTab = 'account';
    const accountView = render(SettingsModal);
    expect(accountView.container.textContent).toContain('Eliminar cuenta permanentemente');
    accountView.unmount();
  });

  it('Gatekeeper, Lobby, Settings and LegalModal enforce consent checkbox and WebRTC P2P disclosure (with footer cards moved into Settings)', () => {
    userProfile.gatekeeperTab = 'register';
    const gateView = render(Gatekeeper);
    expect(gateView.container.textContent).toContain('Política de Privacidad');
    expect(gateView.container.textContent).toContain('WebRTC P2P');
    expect(gateView.container.querySelector('.gatekeeper-bottom-strip')).toBeNull();
    gateView.unmount();

    const lobbyView = render(Lobby);
    expect(lobbyView.container.querySelector('.lobby-community-footer')).toBeNull();
    lobbyView.unmount();

    expect(parseLegalDocFromLocation('?legal=privacy', '/')).toBe('privacy');
    expect(parseLegalDocFromLocation('', '/legal/terms')).toBe('terms');
    expect(parseLegalDocFromLocation('?support=1', '/')).toBe('rights');

    gameUI.activeLegalDoc = 'privacy';
    const modalView = render(LegalModal);
    expect(modalView.container.textContent).toContain(LEGAL_OPERATOR.owner);
    expect(modalView.container.textContent).toContain(LEGAL_OPERATOR.country);
    expect(modalView.container.textContent).toContain(LEGAL_OPERATOR.supportEmail);
    expect(modalView.container.textContent).toContain('IP pública');
    modalView.unmount();
  });

  it('SharedSimSync resets local step counter strictly on snapshot transitions across GOAL_REPLAY and KICKOFF', () => {
    const sync = new SharedSimSync('mediano');
    sync.onSnapshot(
      {
        tick: 10,
        phase: 2,
        matchTimer: 10,
        redScore: 0,
        blueScore: 0,
        soundMask: 0,
        discs: [{ id: 0, team: 0, x: 0, y: 0, vx: 0, vy: 0, flags: 0 }]
      },
      1000
    );
    sync.update(0.05, 1050);
    expect(sync.getTelemetry(undefined, 1050).localStepsSinceSnap).toBeGreaterThan(0);

    // Transition to GOAL_REPLAY resets localStepsSinceSnap and freezes local sim steps
    sync.onSnapshot(
      {
        tick: 11,
        phase: 3.5,
        matchTimer: 10,
        redScore: 1,
        blueScore: 0,
        soundMask: 0,
        discs: [{ id: 0, team: 0, x: 200, y: 0, vx: 0, vy: 0, flags: 0 }]
      },
      1066
    );
    sync.update(0.05, 1116);
    expect(sync.getTelemetry(undefined, 1116).localStepsSinceSnap).toBe(0);
  });

  it('PeerConnection.sendReliable queues critical packets instead of dropping onto unreliable channel', () => {
    const origRtc = (globalThis as any).RTCPeerConnection;
    (globalThis as any).RTCPeerConnection = function MockRTC() {
      return {
        createDataChannel: () => ({ readyState: 'connecting', bufferedAmount: 0, send: () => {} }),
        close: () => {},
        addEventListener: () => {}
      };
    };
    try {
      const pc = new PeerConnection('peer-1', true);
      const sentUnreliable: any[] = [];
      const sentReliable: any[] = [];
      (pc as any).dataChannel = {
        readyState: 'open',
        bufferedAmount: 0,
        send: (d: any) => sentUnreliable.push(d)
      };
      (pc as any).reliableChannel = {
        readyState: 'connecting',
        bufferedAmount: 0,
        send: (d: any) => sentReliable.push(d)
      };

      const payload = new Uint8Array([10, 20, 30]).buffer;
      pc.sendReliable(payload);
      // Must NOT fall back to unreliable dataChannel while reliableChannel is simply still connecting
      expect(sentUnreliable.length).toBe(0);
      expect(sentReliable.length).toBe(0);

      // Flushes cleanly once reliableChannel opens
      (pc as any).reliableChannel.readyState = 'open';
      (pc as any).flushReliableOutbox();
      expect(sentReliable.length).toBe(1);
    } finally {
      (globalThis as any).RTCPeerConnection = origRtc;
    }
  });
});
