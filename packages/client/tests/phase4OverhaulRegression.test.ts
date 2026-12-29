import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from 'svelte/server';
import {
  EngineInstance,
  INPUT_FLAG_DASH,
  INPUT_FLAG_KICK,
  INPUT_FLAG_MAGNUS_LEFT,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_TURBO,
  MatchPhase,
  type PlayerInput
} from '@legacyx/core';
import { isReplayTimerWarning } from '../src/recorder/ReplayHudCompositor.js';
import { buildUniqueRecordingName } from '../src/recorder/MatchRecorder.svelte.js';
import { AVATAR_UPLOAD_COOLDOWN_MS, canUploadCustomAvatar } from '../src/ui/utils/progression.js';
import { PITCH_CATALOG } from '../src/ui/config/cosmeticsCatalog.js';
import {
  engineTutorialController,
  ENGINE_TUTORIAL_STAGES
} from '../src/game/EngineTutorialController.svelte.js';
import LobbyTrainingView from '../src/ui/components/LobbyTrainingView.svelte';
import ShopView from '../src/ui/components/ShopView.svelte';
import LobbyRankingView from '../src/ui/components/LobbyRankingView.svelte';
import LobbyReplaysView from '../src/ui/components/LobbyReplaysView.svelte';
import UnifiedChat from '../src/ui/components/UnifiedChat.svelte';
import LobbyTopBar from '../src/ui/components/LobbyTopBar.svelte';
import RoomCreator from '../src/ui/screens/RoomCreator.svelte';
import { gameUI } from '../src/ui/state/gameUI.svelte.js';
import { musicPlayer } from '../src/audio/MusicPlayer.svelte.js';

function readClientSrc(rel: string): string {
  return readFileSync(resolve(import.meta.dirname, '../src', rel), 'utf8');
}

describe('Phase 4 Overhaul Regression Suite', () => {
  it('computes isReplayTimerWarning strictly from remaining seconds <= 30 with valid timeLimitSeconds', () => {
    expect(isReplayTimerWarning(24, MatchPhase.PLAYING, false, 0)).toBe(false);
    expect(isReplayTimerWarning(24, MatchPhase.PLAYING, false, undefined)).toBe(false);
    expect(isReplayTimerWarning(24, MatchPhase.PLAYING, false, 180)).toBe(false);
    expect(isReplayTimerWarning(150, MatchPhase.PLAYING, false, 180)).toBe(true);
    expect(isReplayTimerWarning(175, MatchPhase.PLAYING, false, 180)).toBe(true);
    expect(isReplayTimerWarning(175, MatchPhase.PLAYING, true, 180)).toBe(false);
    expect(isReplayTimerWarning(175, MatchPhase.GOAL, false, 180)).toBe(false);
  });

  it('produces unique recording names across consecutive saves', () => {
    const a = buildUniqueRecordingName('Sala Alpha', 2, 1, new Date('2026-12-16T01:02:03Z'));
    const b = buildUniqueRecordingName('Sala Alpha', 2, 1, new Date('2026-12-16T01:02:04Z'));
    const c = buildUniqueRecordingName('Sala Alpha', 2, 1, new Date('2026-12-16T01:02:04Z'));
    expect(a).not.toBe(b);
    expect(b).not.toBe(c);
  });

  it('enforces 15-second anti-spam avatar cooldown and formats remaining seconds clearly', () => {
    expect(AVATAR_UPLOAD_COOLDOWN_MS).toBe(15_000);
    const now = 1_700_000_000_000;
    const locked = canUploadCustomAvatar({
      isGuest: false,
      isVerified: true,
      level: 5,
      avatarUpdatedAt: new Date(now - 5_000).toISOString(),
      nowMs: now
    });
    expect(locked.allowed).toBe(false);
    expect(locked.reason).toContain('10 s');

    const unlocked = canUploadCustomAvatar({
      isGuest: false,
      isVerified: true,
      level: 5,
      avatarUpdatedAt: new Date(now - 16_000).toISOString(),
      nowMs: now
    });
    expect(unlocked.allowed).toBe(true);
  });

  it('validates engine-native tutorial anti-cheese gates across all 5 stages and Free Practice state setup', () => {
    const ctrl = engineTutorialController;
    const engine = new EngineInstance('mediano');
    engine.addPlayer(1, 'red');
    ctrl.start(engine, null, 1);

    expect(ENGINE_TUTORIAL_STAGES.length).toBe(5);
    expect(ctrl.stageIndex).toBe(0);

    // Stage 1: pushing ball across goal WITHOUT pressing kick must fail & retry
    ctrl.selectStage(1);
    const p1 = engine.players.get(1)!;
    p1.pos.set(engine.stadium.halfWidth - 36, 0);
    engine.ball.pos.set(engine.stadium.halfWidth + 5, 0);
    ctrl.afterPhysicsTick(1 / 60);
    expect(ctrl.completedStages[1]).toBe(false);
    expect(ctrl.retryFeedback).toContain('Patear');

    // Stage 2: crossing finish line without Turbo stamina spent must fail & retry
    ctrl.selectStage(2);
    p1.pos.set(270, 0);
    ctrl.afterPhysicsTick(1 / 60);
    expect(ctrl.completedStages[2]).toBe(false);
    expect(ctrl.retryFeedback).toContain('Turbo');

    // Stage 3: crossing gate without activating Dash must fail; using Dash advances stage
    ctrl.selectStage(3);
    p1.pos.set(250, 0);
    ctrl.afterPhysicsTick(1 / 60);
    expect(ctrl.completedStages[3]).toBe(false);
    expect(ctrl.retryFeedback).toContain('Dash');

    ctrl.selectStage(3);
    const dashInputs = new Map<number, PlayerInput>([
      [1, { inputMask: INPUT_FLAG_DASH | INPUT_FLAG_RIGHT }]
    ]);
    ctrl.beforePhysicsTick(dashInputs, 1);
    engine.step(dashInputs);
    p1.pos.set(250, 0);
    ctrl.afterPhysicsTick(1 / 60);
    expect(ctrl.completedStages[3]).toBe(true);

    // Stage 4: installs physical barrier & requires kick+Magnus spin on 1 touch
    ctrl.selectStage(4);
    expect(engine.getTutorialSegments().length).toBe(1);
    const curveInputs = new Map<number, PlayerInput>([
      [1, { inputMask: INPUT_FLAG_KICK | INPUT_FLAG_MAGNUS_LEFT }]
    ]);
    p1.pos.set(engine.ball.pos.x - 10, engine.ball.pos.y);
    ctrl.beforePhysicsTick(curveInputs, 1);
    expect(ctrl.stageIndex).toBe(4);
    const turboInputs = new Map<number, PlayerInput>([
      [1, { inputMask: INPUT_FLAG_TURBO | INPUT_FLAG_RIGHT }]
    ]);
    ctrl.beforePhysicsTick(turboInputs, 1);
    ctrl.stop();
    expect(engine.getTutorialSegments().length).toBe(0);

    // Verify Free Practice setup populates bots & limits cleanly
    gameUI.enterPracticeMode({
      stadiumId: 'mediano',
      scoreLimit: 5,
      timeLimitMinutes: 3,
      format: '2v2',
      botDifficulty: 'hard'
    });
    expect(gameUI.isPracticeMode).toBe(true);
    expect(gameUI.isTutorialMode).toBe(false);
    expect(gameUI.rosterPlayers.filter((r) => r.team === 'red').length).toBe(2);
    expect(gameUI.rosterPlayers.filter((r) => r.team === 'blue').length).toBe(2);
    expect(gameUI.rosterPlayers.filter((r) => r.isBot && r.botDifficulty === 'hard').length).toBe(
      3
    );
    gameUI.enterTutorialMode();
    expect(gameUI.isTutorialMode).toBe(true);
    gameUI.leaveRoom();
  });

  it('renders Phase 4 Training, Shop, Ranking, Replays, Chat, RoomCreator, HUD & TeamSelect contracts cleanly', () => {
    const tr = render(LobbyTrainingView);
    expect(tr.body).toContain('data-testid="card-free-practice"');
    expect(tr.body).toContain('data-testid="btn-start-engine-tutorial"');
    const trSrc = readClientSrc('ui/components/LobbyTrainingView.svelte');
    expect(trSrc).toContain('data-testid="btn-start-training"');
    expect(trSrc).toContain('11v11');
    expect(trSrc).toContain('Difícil');

    const shop = render(ShopView);
    expect(shop.body).toContain('class="shop-sidebar');
    expect(shop.body).not.toContain('shop-balance-pill');
    expect(shop.body).not.toContain('item-desc');
    const botanical = PITCH_CATALOG.find((p) => p.id === 'pitch_botanical_garden');
    expect(botanical?.author).toBe('Paowet');
    const shopSrc = readClientSrc('ui/components/ShopView.svelte');
    expect(shopSrc).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))');
    expect(shopSrc).toContain('Autor: {item.author}');

    const rank = render(LobbyRankingView, { props: { onGoCreateAccount: () => {} } });
    expect(rank.body).toContain('ELO');
    expect(rank.body).toContain('Goles');
    expect(rank.body).toContain('Asistencias');
    expect(rank.body).toContain('Atajadas');
    expect(rank.body).not.toContain('>Gol<');
    expect(rank.body).not.toContain('>Asist<');
    expect(rank.body).not.toContain('>Atajad<');

    const replays = render(LobbyReplaysView);
    expect(replays.body).toContain('accept="video/webm,.webm"');
    expect(replays.body).not.toContain('.lxr');

    const chatTabs = render(UnifiedChat, { props: { hideChannelTabs: false } });
    expect(chatTabs.body).toContain('uc-tabs');
    const chatHidden = render(UnifiedChat, { props: { hideChannelTabs: true } });
    expect(chatHidden.body).not.toContain('uc-tabs');
    const chatSrc = readClientSrc('ui/components/UnifiedChat.svelte');
    expect(chatSrc).not.toContain('uc-dm-snippet');
    expect(chatSrc).toContain('flex: 0 0 25%');

    const creator = render(RoomCreator);
    expect(creator.body).toContain('data-testid="btn-room-advanced-modal"');
    expect(creator.body).toContain('data-testid="btn-launch-create-room"');
    const creatorSrc = readClientSrc('ui/screens/RoomCreator.svelte');
    expect(creatorSrc).toContain('data-testid="room-advanced-modal"');
    expect(creatorSrc).toContain('data-testid="room-captcha-modal"');

    const hudSrc = readClientSrc('ui/hud/InGameHUD.svelte');
    expect(hudSrc).toContain('top-left-cluster');
    expect(hudSrc).toContain('chat-width-resize-handle');

    const teamSrc = [
      readClientSrc('ui/modals/TeamSelectModal.svelte'),
      readClientSrc('ui/modals/team-select/TeamMobileChatSlide.svelte'),
      readClientSrc('ui/modals/team-select/TeamSelectModal.css')
    ].join('\n');
    expect(teamSrc).toContain('hideChannelTabs={true}');
    expect(teamSrc).toContain('channelOverride={mobileChatTab}');
    expect(teamSrc).toContain('chatStore.selectLobbyChannel(tab)');
    expect(teamSrc).toContain('z-index: 8');
    expect(teamSrc).toContain('line-clamp: 2');

    // Enforce anti-regression invariants across modified files
    for (const rel of [
      'ui/components/LobbyTrainingView.svelte',
      'ui/components/LobbyReplaysView.svelte',
      'ui/components/ShopView.svelte',
      'ui/components/LobbyRankingView.svelte',
      'ui/components/LobbyTopBar.svelte',
      'ui/components/UnifiedChat.svelte',
      'ui/screens/RoomCreator.svelte',
      'ui/hud/InGameHUD.svelte',
      'ui/modals/TeamSelectModal.svelte'
    ]) {
      const src = readClientSrc(rel);
      expect(src).not.toContain('backdrop-filter');
      expect(src).not.toContain('export let ');
    }
  });

  it('supports channelOverride in UnifiedChat, mobile min-height reset in Training, and music mute buttons in Lobby & HUD', () => {
    const uGlobal = render(UnifiedChat, {
      props: { hideChannelTabs: true, channelOverride: 'global' }
    });
    expect(uGlobal.body).toContain('uc-region-bar');
    const uClub = render(UnifiedChat, {
      props: { hideChannelTabs: true, channelOverride: 'club' }
    });
    expect(uClub.body).toContain('Chat de Club');
    const uDm = render(UnifiedChat, { props: { hideChannelTabs: true, channelOverride: 'dm' } });
    expect(uDm.body).toContain('Lista de conversaciones privadas');

    const trSrc = readClientSrc('ui/components/LobbyTrainingView.svelte');
    expect(trSrc).toContain('min-height: 0;');

    const creatorSrc = readClientSrc('ui/screens/RoomCreator.svelte');
    expect(creatorSrc).toContain('refreshPublicConfig()');
    expect(creatorSrc).toContain('recaptchaAttemptNonce += 1');
    expect(creatorSrc).toContain('__legacyxRecaptchaOnLoad');

    const topBar = render(LobbyTopBar, { props: { onGoCreateAccount: () => {} } });
    expect(topBar.body).toContain('data-testid="topbar-music-btn"');
    const hudSrc = readClientSrc('ui/hud/InGameHUD.svelte');
    expect(hudSrc).toContain('data-testid="hud-music-btn"');

    const prevEnabled = gameUI.settings.musicEnabled;
    const prevInMatch = gameUI.settings.musicInMatch;
    try {
      gameUI.settings.musicEnabled = true;
      gameUI.settings.musicInMatch = true;
      expect(musicPlayer.isMusicMutedForContext(false)).toBe(false);
      const afterMute = musicPlayer.toggleMusicEnabled(false);
      expect(afterMute).toBe(false);
      expect(gameUI.settings.musicEnabled).toBe(false);
      expect(musicPlayer.isMusicMutedForContext(false)).toBe(true);
      const afterUnmute = musicPlayer.toggleMusicEnabled(true);
      expect(afterUnmute).toBe(true);
      expect(gameUI.settings.musicEnabled).toBe(true);
      expect(gameUI.settings.musicInMatch).toBe(true);
    } finally {
      gameUI.settings.musicEnabled = prevEnabled;
      gameUI.settings.musicInMatch = prevInMatch;
    }
  });
});
