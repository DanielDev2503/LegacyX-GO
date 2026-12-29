import { EngineInstance, MatchPhase, createStadium } from '@legacyx/core';
import { triggerPitchEmote } from '../../renderer/GameRenderer.js';
import {
  gameUI,
  isFloatingScoreCategoryEnabled,
  classifyScoreEvent
} from '../../ui/state/gameUI.svelte.js';
import { soundFX } from '../../audio/SoundFX.js';
import { musicPlayer } from '../../audio/MusicPlayer.svelte.js';
import { gameApp } from '../../net/GameApp.js';
import { matchRecorder } from '../../recorder/MatchRecorder.svelte.js';
import { userProfile } from '../../ui/state/userProfile.svelte.js';
import { mobileHaptics } from '../MobileHaptics.js';
import { engineTutorialController } from '../../game/EngineTutorialController.svelte.js';
import { playerCardStore } from '../../ui/state/playerCardStore.svelte.js';
import {
  applyModifiersToSession,
  setAndBroadcastBanner,
  syncEngineMatchLimits,
  syncEnginePlayers,
  syncRecorderMetadata,
  type MatchStatsSnapshotBundle,
  type PlaySessionContext
} from './playSessionContext.js';
import { wireHostEngineEvents } from './PlayHostEventsController.js';

export function dispatchScoreEvent(ev: any): void {
  if (!ev) return;
  const localId = gameUI.localPlayerId || gameApp.networkClient?.localPlayerId || 0;
  const pId = String(ev.playerId ?? '');
  if (!localId || !pId || pId !== String(localId)) return;

  const { filterCat, eventType, pointsText } = classifyScoreEvent(ev);
  if (!isFloatingScoreCategoryEnabled(gameUI.settings, filterCat)) return;

  const player = gameUI.rosterPlayers.find((p) => String(p.id) === pId || p.peerId === pId);
  const team =
    player?.team === 'red' || player?.team === 'blue'
      ? player.team
      : ev.team === 'red' || ev.team === 'blue'
        ? ev.team
        : 'neutral';

  gameUI.pushScoreEvent({
    playerName: '',
    eventType,
    pointsText,
    color: String(
      ev.color || (team === 'red' ? '#ff0055' : team === 'blue' ? '#00e5ff' : '#ffd700')
    ),
    team
  });
}

export function buildMatchStatsSnapshot(
  ctx: PlaySessionContext,
  winnerOverride?: 'red' | 'blue' | 'draw' | null,
  statsOverride?: any[],
  mvpOverride?: any
): MatchStatsSnapshotBundle {
  const engine = ctx.engine;
  const allStats = statsOverride ?? (engine ? engine.getMatchStats() : []);
  const theMVP = mvpOverride ?? (engine ? engine.getMVP() : null);
  const redStats = allStats.filter((s: any) => s.team === 'red');
  const blueStats = allStats.filter((s: any) => s.team === 'blue');
  const engineState = engine ? engine.getState() : null;
  const finalRedScore = engineState ? engineState.redScore : gameUI.redScore;
  const finalBlueScore = engineState ? engineState.blueScore : gameUI.blueScore;
  const finalDuration = engineState ? engineState.matchTimer : 0;
  const matchWinner: 'red' | 'blue' | 'draw' =
    (winnerOverride as 'red' | 'blue' | 'draw') ||
    (finalRedScore > finalBlueScore ? 'red' : finalBlueScore > finalRedScore ? 'blue' : 'draw');
  const redName = gameUI.redCaptainKit?.name || gameUI.redTeamKit?.name || 'Equipo Rojo';
  const blueName = gameUI.blueCaptainKit?.name || gameUI.blueTeamKit?.name || 'Equipo Azul';
  const redAcronym = gameUI.redCaptainKit?.tag || gameUI.redTeamKit?.tag || 'RED';
  const blueAcronym = gameUI.blueCaptainKit?.tag || gameUI.blueTeamKit?.tag || 'BLU';
  const winnerTeamName =
    matchWinner === 'red' ? redName : matchWinner === 'blue' ? blueName : 'Empate';

  return {
    snapshot: {
      redScore: finalRedScore,
      blueScore: finalBlueScore,
      matchDuration: Math.round(finalDuration),
      winner: matchWinner,
      winnerTeamName,
      redTeamName: redName,
      blueTeamName: blueName,
      redAcronym,
      blueAcronym,
      redKit: { ...gameUI.redCaptainKit },
      blueKit: { ...gameUI.blueCaptainKit },
      mvpPlayerId: theMVP?.playerId ?? null,
      mvpName: theMVP?.nickname ?? '',
      mvpScore: theMVP?.points ?? 0,
      players: allStats.map((s: any) => ({ ...s }))
    },
    allStats: allStats.map((s: any) => ({ ...s })),
    theMVP: theMVP ? { ...theMVP } : null,
    redStats: redStats.map((s: any) => ({ ...s })),
    blueStats: blueStats.map((s: any) => ({ ...s }))
  };
}

export function activatePracticeEngine(
  ctx: PlaySessionContext,
  targetEngine: EngineInstance
): void {
  targetEngine.isPracticeMode = true;
  syncEngineMatchLimits(targetEngine);
  syncEnginePlayers(ctx);
  const p1Team = targetEngine.playerTeams.get(1);
  if (p1Team !== 'red' && p1Team !== 'blue') {
    targetEngine.setPlayerTeam(1, 'red');
  }
  targetEngine.startMatch(false);
  targetEngine.fsm.startPlaying();
  ctx.currSnapshot = targetEngine.getState();
  ctx.prevSnapshot = ctx.currSnapshot;
  gameUI.applyMatchBanner({ kind: 'NONE' });
  gameUI.hasJoinedInitialSync = true;
  gameUI.fsmPhase = 'PLAYING';
  gameUI.matchPhase = MatchPhase.PLAYING;
  gameUI.previousMatchPhase = MatchPhase.PLAYING;
  gameUI.clearModalStack();
  gameUI.recordTelemetrySample(0, gameUI.fps);
}

export function bindPlayUiCallbacks(
  ctx: PlaySessionContext,
  onSyncRecordedModifierRadii: () => void
): void {
  const buildStats = (
    winnerOverride?: 'red' | 'blue' | 'draw' | null,
    statsOverride?: any[],
    mvpOverride?: any
  ) => buildMatchStatsSnapshot(ctx, winnerOverride, statsOverride, mvpOverride);

  const wireHost = (hostEngine: EngineInstance) =>
    wireHostEngineEvents(ctx, hostEngine, {
      dispatchScoreEvent,
      buildMatchStatsSnapshot: buildStats
    });

  gameUI.onChatAdded = (entry) => {
    if (!matchRecorder.isRecording) return;
    const senderTeam =
      entry.senderTeam === 'red' || entry.team === 'RED'
        ? 'RED'
        : entry.senderTeam === 'blue' || entry.team === 'BLUE'
          ? 'BLUE'
          : entry.senderTeam === 'spectator' || entry.team === 'SPEC'
            ? 'SPECTATOR'
            : undefined;
    const kind =
      entry.isSystem || entry.team === 'SYSTEM' || entry.senderTeam === 'system'
        ? 'system'
        : 'chat';
    matchRecorder.recordChat({
      kind,
      sender: entry.sender || '',
      ...(senderTeam ? { senderTeam } : {}),
      text: entry.text || ''
    });
  };

  gameUI.onBannerApplied = (banner) => {
    if (!matchRecorder.isRecording) {
      ctx.lastRecordedBannerSig = '';
      return;
    }
    const sig = JSON.stringify(banner);
    if (sig === ctx.lastRecordedBannerSig) return;
    ctx.lastRecordedBannerSig = sig;
    matchRecorder.recordBanner(banner);
  };

  gameUI.onHudStateChange = (kind, detail) => {
    if (!matchRecorder.isRecording) return;
    if (kind === 'telemetry' && detail) {
      matchRecorder.recordTelemetry(Number(detail.pingMs ?? 0), Number(detail.fps ?? 60));
    } else if (kind === 'score_event' && detail) {
      const ptsText = String(detail.pointsText ?? '0').replace(/[^\d+-]/g, '');
      matchRecorder.recordScoreEvent({
        kind: String(detail.eventType || 'EVENT'),
        points: parseInt(ptsText, 10) || 0,
        label: String(detail.eventType || ''),
        playerName: String(detail.playerName || ''),
        team: detail.team === 'red' || detail.team === 'blue' ? detail.team : 'neutral',
        ...(detail.color ? { color: String(detail.color) } : {})
      });
    } else if (kind === 'ui_overlay') {
      matchRecorder.recordUiOverlay({
        overlay: String(detail?.activeModal ?? gameUI.activeModal ?? 'NONE'),
        activeSlide: String(detail?.activeSlide ?? gameUI.activeSlide ?? 'MENU'),
        isPaused: gameUI.matchPhase === MatchPhase.PAUSE || gameUI.fsmPhase === 'PAUSED',
        postMatchStats: (gameUI.lastMatchStats as Record<string, unknown> | null) ?? null
      });
    } else if (kind === 'kits_updated') {
      syncRecorderMetadata(ctx);
    }
  };

  gameUI.onModifiersChanged = (mods) => {
    applyModifiersToSession(ctx, mods);
    if (ctx.sharedSimSync) {
      ctx.sharedSimSync.configure(
        gameUI.selectedStadiumId || 'mediano',
        mods,
        Boolean(gameUI.isPracticeMode)
      );
    }
    onSyncRecordedModifierRadii();
  };

  gameUI.onTriggerShake = (intensity: number, durationMs: number) => {
    if (gameUI.screenShake) {
      ctx.renderer.triggerShake(intensity, durationMs);
    }
    if (!gameUI.isHost && gameUI.isMobileLayout) {
      void (intensity >= 12 ? mobileHaptics.impactHeavy() : mobileHaptics.impactMedium());
    }
  };

  gameUI.onStartMatch = () => {
    ctx.frozenMatchSnapshot = null;
    ctx.lastObservedGuestRedScore = 0;
    ctx.lastObservedGuestBlueScore = 0;
    gameUI.hasCompletedMatch = false;
    gameUI.lastMatchStats = null;
    gameUI.activeSlide = 'MENU';
    gameUI.redTeamStats = [];
    gameUI.blueTeamStats = [];
    gameUI.mvp = null;
    gameUI.activeModal = 'NONE';
    gameUI.clearModalStack();
    playerCardStore.close();
    if (typeof document !== 'undefined') {
      (document.activeElement as HTMLElement)?.blur();
    }
    if (gameUI.isHost && ctx.engine) {
      syncEnginePlayers(ctx);
      syncEngineMatchLimits(ctx.engine);
      ctx.engine.resetMatchStats();
      ctx.engine.startMatchWithIntro();
      gameApp.startRankedMatchSession();
      if (!gameUI.isPracticeMode && gameUI.roomType !== 'ranked') {
        gameApp.startCasualMatchTokenSession();
      }
      setAndBroadcastBanner(ctx, { kind: 'VS', durationMs: 1800 });
      gameUI.handleMatchPhaseTransition(ctx.engine.fsm.state);
      gameApp.syncMatchPhase(ctx.engine.fsm.state);
      gameApp.networkHost?.broadcastRoomStateSync();
    } else if (!gameUI.isHost && gameApp.networkClient) {
      gameApp.networkClient.sendAdminAction('START_MATCH');
    }
  };

  gameUI.onStopMatch = () => {
    let capturedStatsSnapshot: MatchStatsSnapshotBundle | null = null;
    if (matchRecorder.isRecording) {
      matchRecorder.stop();
    }
    if (gameUI.isHost && ctx.engine) {
      const liveStats = ctx.engine.getMatchStats();
      const liveState = ctx.engine.getState();
      const hasMatchActivity =
        (liveState.redScore ?? 0) > 0 ||
        (liveState.blueScore ?? 0) > 0 ||
        (liveState.matchTimer ?? 0) > 0 ||
        liveStats.some(
          (s: any) =>
            (s.goals || 0) > 0 ||
            (s.assists || 0) > 0 ||
            (s.saves || 0) > 0 ||
            (s.shots || 0) > 0 ||
            (s.passes || 0) > 0 ||
            (s.ownGoals || 0) > 0 ||
            (s.points || 0) !== 0
        );
      if (hasMatchActivity) {
        capturedStatsSnapshot = ctx.frozenMatchSnapshot ?? buildStats(undefined, liveStats);
      }
      ctx.frozenMatchSnapshot = null;
      ctx.engine.stopMatch();
      ctx.currSnapshot = ctx.engine.getState();
      ctx.prevSnapshot = ctx.currSnapshot;
      soundFX.playWhistle();
      gameApp.networkHost?.broadcastGameFx('whistle');
      setAndBroadcastBanner(ctx, { kind: 'NONE' });
      gameApp.syncMatchPhase(0);
      gameApp.networkHost?.broadcastRoomStateSync();
    } else if (!gameUI.isHost && gameApp.networkClient) {
      ctx.frozenMatchSnapshot = null;
      gameApp.networkClient.sendAdminAction('STOP_MATCH');
      return;
    }
    ctx.frozenMatchSnapshot = null;
    if (capturedStatsSnapshot) {
      gameUI.hasCompletedMatch = true;
      gameUI.activeSlide = 'STATS';
      gameUI.lastMatchStats = capturedStatsSnapshot.snapshot;
      gameUI.mvp = capturedStatsSnapshot.theMVP;
      gameUI.redTeamStats = capturedStatsSnapshot.redStats;
      gameUI.blueTeamStats = capturedStatsSnapshot.blueStats;
      gameApp.networkHost?.broadcastMatchStats(
        capturedStatsSnapshot.snapshot,
        capturedStatsSnapshot.allStats,
        capturedStatsSnapshot.theMVP,
        capturedStatsSnapshot.redStats,
        capturedStatsSnapshot.blueStats
      );
    } else {
      gameUI.hasCompletedMatch = false;
      gameUI.lastMatchStats = null;
      gameUI.activeSlide = 'MENU';
      gameUI.redTeamStats = [];
      gameUI.blueTeamStats = [];
      gameUI.mvp = null;
    }
    gameUI.clearModalStack();
    gameUI.activeModal = 'TEAM_SELECT';
    gameUI.syncUiOverlay();
  };

  gameUI.onTogglePause = () => {
    if (gameUI.isHost && ctx.engine) {
      ctx.engine.togglePause();
      gameUI.handleMatchPhaseTransition(ctx.engine.fsm.state);
      gameApp.syncMatchPhase(ctx.engine.fsm.state);
      gameApp.networkHost?.broadcastRoomStateSync();
    } else if (!gameUI.isHost && gameApp.networkClient) {
      gameApp.networkClient.sendAdminAction('TOGGLE_PAUSE');
    }
  };

  gameUI.onStartPracticeMode = () => {
    engineTutorialController.stop();
    gameApp.setupPracticeMode();
    ctx.sharedSimSync?.reset();
    ctx.sharedSimSync = null;
    ctx.lastGuestSyncStadiumId = '';
    ctx.lastGuestSyncPracticeMode = false;
    ctx.lastGuestSyncScoreLimit = -1;
    ctx.lastGuestSyncTimeLimitMinutes = -1;
    ctx.lastRecordedBannerSig = '';
    if (!ctx.engine) {
      ctx.engine = new EngineInstance('mediano');
      ctx.engine.applyModifiers(gameUI.physicsModifiers);
      wireHost(ctx.engine);
    }
    gameApp.attachHostEngine(ctx.engine);
    const stadiumId = gameUI.selectedStadiumId || 'mediano';
    ctx.engine.isPracticeMode = true;
    ctx.engine.loadStadium(stadiumId);
    ctx.hostStadiumId = stadiumId;
    ctx.renderedStadiumId = stadiumId;
    ctx.renderer.setStadium(createStadium(stadiumId));
    activatePracticeEngine(ctx, ctx.engine);
  };

  gameUI.onStartTutorialMode = () => {
    engineTutorialController.stop();
    gameApp.setupPracticeMode();
    ctx.sharedSimSync?.reset();
    ctx.sharedSimSync = null;
    ctx.lastGuestSyncStadiumId = '';
    ctx.lastGuestSyncPracticeMode = false;
    ctx.lastGuestSyncScoreLimit = -1;
    ctx.lastGuestSyncTimeLimitMinutes = -1;
    ctx.lastRecordedBannerSig = '';
    if (!ctx.engine) {
      ctx.engine = new EngineInstance('mediano');
      ctx.engine.applyModifiers(gameUI.physicsModifiers);
      wireHost(ctx.engine);
    }
    gameApp.attachHostEngine(ctx.engine);
    ctx.engine.isPracticeMode = true;
    ctx.engine.loadStadium('mediano');
    ctx.hostStadiumId = 'mediano';
    ctx.renderedStadiumId = 'mediano';
    ctx.renderer.setStadium(createStadium('mediano'));
    activatePracticeEngine(ctx, ctx.engine);
    engineTutorialController.start(ctx.engine, ctx.renderer, gameUI.localPlayerId);
  };

  gameUI.onTeamChanged = (playerId: number, team: 'red' | 'blue' | 'spectator') => {
    if (gameUI.isHost && ctx.engine) {
      ctx.engine.setPlayerTeam(playerId, team);
      if (gameUI.matchPhase === 0) {
        ctx.engine.resetPositions();
      }
      gameApp.networkHost?.setPlayerTeam(playerId, team);
    } else if (!gameUI.isHost && gameApp.networkClient) {
      gameApp.networkClient.requestTeamChange(team, playerId);
    }
  };

  gameUI.onStadiumChanged = (stadiumId: string) => {
    if (ctx.renderedStadiumId !== stadiumId) {
      const nextStadium = createStadium(stadiumId);
      if (nextStadium.id !== ctx.renderer.stadium.id) {
        ctx.renderer.setStadium(nextStadium);
      }
      ctx.renderedStadiumId = stadiumId;
    }
    if (ctx.sharedSimSync) {
      const isPractice = Boolean(gameUI.isPracticeMode);
      ctx.sharedSimSync.configure(stadiumId, gameUI.physicsModifiers, isPractice);
      syncEngineMatchLimits(ctx.sharedSimSync.simWorld);
      syncEngineMatchLimits(ctx.sharedSimSync.extrapWorld);
      ctx.lastGuestSyncStadiumId = stadiumId;
      ctx.lastGuestSyncPracticeMode = isPractice;
      ctx.lastGuestSyncScoreLimit = Number(gameUI.scoreLimit ?? 0);
      ctx.lastGuestSyncTimeLimitMinutes = Number(gameUI.timeLimitMinutes ?? 0);
    }
    if (gameUI.isHost && ctx.engine) {
      if (ctx.hostStadiumId !== stadiumId) {
        ctx.hostStadiumId = stadiumId;
        ctx.engine.loadStadium(stadiumId);
      }
      gameApp.updateRoomConfig({ stadiumId });
    } else if (!gameUI.isHost && gameApp.networkClient && gameUI.isAdmin) {
      gameApp.networkClient.sendAdminAction('SET_RULES', { stadiumId });
    }
  };

  gameUI.onChatSent = (text: string) => {
    const canEmote =
      Boolean(userProfile.isAuthenticated && !userProfile.isGuest) &&
      (gameUI.myTeam === 'red' || gameUI.myTeam === 'blue') &&
      gameUI.settings.showPitchEmotes !== false;
    const emoteEmoji = canEmote ? gameUI.matchEmoteTrigger(text) : null;
    if (emoteEmoji) {
      const pid = gameUI.localPlayerId || (gameUI.isHost ? 1 : 0);
      if (pid > 0) {
        gameApp.markLocalEmoteDispatched(pid, emoteEmoji);
        gameUI.triggerPlayerEmote(pid, emoteEmoji);
        if (!gameUI.isPracticeMode && (gameApp.networkHost || gameApp.networkClient)) {
          if (gameUI.isHost) {
            gameApp.networkHost?.sendEmote(pid, emoteEmoji);
          } else {
            gameApp.networkClient?.sendEmote(emoteEmoji);
          }
        }
      }
      return;
    }

    if (gameUI.isPracticeMode || (!gameApp.networkHost && !gameApp.networkClient)) {
      const msgId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      gameUI.addChatMessage({
        id: msgId,
        team: gameUI.myTeam === 'red' ? 'RED' : gameUI.myTeam === 'blue' ? 'BLUE' : 'SPEC',
        sender: gameUI.nickname,
        senderTeam: gameUI.myTeam,
        text
      });
    } else if (gameUI.isHost) {
      gameApp.networkHost?.sendChat(gameUI.nickname, text, gameUI.myTeam);
    } else {
      gameApp.networkClient?.sendChat(text);
    }
  };

  gameUI.onPlayerEmote = (playerId: number, emoji: string) => {
    if (gameUI.settings.showPitchEmotes !== false) {
      triggerPitchEmote(playerId, emoji);
    }
    if (matchRecorder.isRecording) {
      matchRecorder.recordEmote(playerId, emoji, 2200);
    }
  };

  gameApp.onScoreEventReceived = (ev: Record<string, unknown>) => {
    dispatchScoreEvent(ev);
  };

  gameApp.onGoalExplosionReceived = (gx, gy, expId, phys, scorerId) => {
    const isReplayEcho = gameUI.matchPhase === MatchPhase.GOAL_REPLAY;
    if (!isReplayEcho) {
      ctx.sharedSimSync?.simWorld?.triggerGoalExplosion(gx, gy, phys, expId, scorerId);
      musicPlayer.duckForGoal(2200);
      matchRecorder.recordGoalExplosion({
        x: gx,
        y: gy,
        skinId: expId || 'explosion_cyber_wave',
        scorerPlayerId: scorerId ?? null
      });
    }
    ctx.renderer.triggerGoalExplosion(gx, gy, expId, scorerId, gameUI.localPlayerId);
    soundFX.playGoalExplosion(expId);
  };
}
