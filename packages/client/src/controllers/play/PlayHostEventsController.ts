import { EngineInstance, MatchPhase } from '@legacyx/core';
import { gameUI } from '../../ui/state/gameUI.svelte.js';
import { soundFX } from '../../audio/SoundFX.js';
import { musicPlayer } from '../../audio/MusicPlayer.svelte.js';
import { gameApp } from '../../net/GameApp.js';
import { matchRecorder } from '../../recorder/MatchRecorder.svelte.js';
import { mobileHaptics } from '../MobileHaptics.js';
import {
  setAndBroadcastBanner,
  type MatchStatsSnapshotBundle,
  type PlaySessionContext
} from './playSessionContext.js';

export interface HostEngineEventDeps {
  dispatchScoreEvent: (ev: any) => void;
  buildMatchStatsSnapshot: (
    winnerOverride?: 'red' | 'blue' | 'draw' | null,
    statsOverride?: any[],
    mvpOverride?: any
  ) => MatchStatsSnapshotBundle;
}

export function wireHostEngineEvents(
  ctx: PlaySessionContext,
  hostEngine: EngineInstance,
  deps: HostEngineEventDeps
): void {
  hostEngine.on('score_event', (ev: any) => {
    if (!ev) return;
    deps.dispatchScoreEvent(ev);
    gameApp.networkHost?.broadcastScoreEvent(ev);
    if (ev.type === 'SAVE' || ev.kind === 'SAVE' || ev.category === 'SAVE') {
      soundFX.playCrowdGasp();
      gameApp.networkHost?.broadcastGameFx('save_gasp');
    }
  });

  hostEngine.on('goal', (payload: any) => {
    soundFX.playGoalCelebration();
    const expId = String(payload?.goalExplosionId || 'explosion_cyber_wave');
    const phys =
      payload?.goalExplosionPhysics === 'black_hole' ||
      payload?.goalExplosionPhysics === 'seismic_pulse'
        ? payload.goalExplosionPhysics
        : 'radial_push';
    const gx = Number(payload?.goalX ?? hostEngine.ball.pos.x ?? 0);
    const gy = Number(payload?.goalY ?? hostEngine.ball.pos.y ?? 0);
    const scorerForFx =
      typeof payload?.scorerPlayerId === 'number'
        ? payload.scorerPlayerId
        : typeof hostEngine.lastGoalScorerId === 'number'
          ? hostEngine.lastGoalScorerId
          : null;
    ctx.renderer.triggerGoalExplosion(gx, gy, expId, scorerForFx, gameUI.localPlayerId);
    soundFX.playGoalExplosion(expId);
    musicPlayer.duckForGoal(2200);
    if (gameUI.screenShake) {
      ctx.renderer.triggerShake(15, 500);
    }
    if (gameUI.isMobileLayout) {
      void mobileHaptics.impactHeavy();
    }
    gameApp.networkHost?.broadcastGameFx('goal');
    gameApp.networkHost?.broadcastGoalExplosion({
      goalX: gx,
      goalY: gy,
      explosionId: expId,
      physicsType: phys,
      scorerPlayerId: scorerForFx,
      isOwnGoal: Boolean(payload?.isOwnGoal)
    });

    if (typeof payload?.redScore === 'number') gameUI.redScore = payload.redScore;
    if (typeof payload?.blueScore === 'number') gameUI.blueScore = payload.blueScore;
    const scorerId =
      typeof payload?.scorerId === 'number'
        ? payload.scorerId
        : typeof hostEngine.lastGoalScorerId === 'number'
          ? hostEngine.lastGoalScorerId
          : null;
    gameUI.activeGoalScorerId = scorerId;

    matchRecorder.recordGoal({
      scoringTeam: payload?.scoringTeam === 'blue' ? 'blue' : 'red',
      scorerName: payload?.scorerName ?? null,
      redScore: payload?.redScore ?? gameUI.redScore,
      blueScore: payload?.blueScore ?? gameUI.blueScore
    });
    matchRecorder.recordGoalExplosion({
      x: gx,
      y: gy,
      skinId: expId,
      scorerPlayerId: scorerForFx,
      team: payload?.scoringTeam === 'blue' ? 'blue' : 'red'
    });

    const scorerRosterMeta =
      scorerId !== null ? gameUI.rosterPlayers.find((rp) => rp.id === scorerId) : undefined;

    if (hostEngine.fsm.state === MatchPhase.GOAL && !gameUI.isTutorialMode) {
      setAndBroadcastBanner(ctx, {
        kind: 'GOAL',
        scoringTeam: payload?.scoringTeam ?? 'red',
        scorerName: payload?.scorerName ?? null,
        assisterName: payload?.assisterName ?? null,
        isOwnGoal: Boolean(payload?.isOwnGoal),
        redScore: payload?.redScore ?? gameUI.redScore,
        blueScore: payload?.blueScore ?? gameUI.blueScore,
        ...(typeof payload?.speedKmh === 'number' ? { speedKmh: payload.speedKmh } : {}),
        isPower: Boolean(payload?.isPower),
        isCurve: Boolean(payload?.isCurve),
        ...(scorerRosterMeta
          ? {
              scorerAvatarUrl: scorerRosterMeta.isGuest
                ? null
                : (scorerRosterMeta.avatarUrl ?? null),
              scorerAvatarPresetId: scorerRosterMeta.avatarPresetId ?? 'preset_cyber_01',
              scorerFrameId: scorerRosterMeta.isGuest
                ? 'frame_default'
                : (scorerRosterMeta.frameId ?? 'frame_default'),
              scorerTagId: scorerRosterMeta.isGuest ? null : (scorerRosterMeta.tagId ?? null),
              scorerLevel: scorerRosterMeta.level ?? 1,
              scorerPrestige: scorerRosterMeta.prestige ?? 0,
              scorerAvatar: scorerRosterMeta.avatar,
              scorerIsGuest: scorerRosterMeta.isGuest
            }
          : {})
      });
    }
  });

  hostEngine.on(
    'victory_celebration',
    ({ winner, redScore, blueScore, stats, mvp, lastGoal }: any) => {
      ctx.frozenMatchSnapshot = deps.buildMatchStatsSnapshot(winner, stats, mvp);
      gameUI.lastMatchStats = ctx.frozenMatchSnapshot.snapshot;
      gameUI.mvp = ctx.frozenMatchSnapshot.theMVP;
      gameUI.redTeamStats = ctx.frozenMatchSnapshot.redStats;
      gameUI.blueTeamStats = ctx.frozenMatchSnapshot.blueStats;
      if (typeof redScore === 'number') gameUI.redScore = redScore;
      if (typeof blueScore === 'number') gameUI.blueScore = blueScore;

      setAndBroadcastBanner(ctx, {
        kind: 'VICTORY',
        winner: winner ?? 'draw',
        redScore: redScore ?? gameUI.redScore,
        blueScore: blueScore ?? gameUI.blueScore,
        scorerName: lastGoal?.scorerName ?? null,
        assisterName: lastGoal?.assisterName ?? null,
        isOwnGoal: Boolean(lastGoal?.isOwnGoal),
        ...(typeof lastGoal?.speedKmh === 'number' ? { speedKmh: lastGoal.speedKmh } : {}),
        isPower: Boolean(lastGoal?.isPower),
        isCurve: Boolean(lastGoal?.isCurve)
      });
      gameUI.handleMatchPhaseTransition(MatchPhase.CELEBRATION);
      gameApp.syncMatchPhase(MatchPhase.CELEBRATION);
    }
  );

  hostEngine.on('post_hit', () => {
    soundFX.playPostHit();
    if (gameUI.screenShake) {
      ctx.renderer.triggerShake(7, 220);
    }
    if (gameUI.isMobileLayout) {
      void mobileHaptics.impactMedium();
    }
    gameApp.networkHost?.broadcastGameFx('post');
  });

  hostEngine.on('wall_hit', () => {
    soundFX.playBounce();
    gameApp.networkHost?.broadcastGameFx('wall');
  });

  hostEngine.on('kick', (payload: any) => {
    const isPower = Boolean(payload?.isPowerShot);
    const strength = payload?.strength ?? (isPower ? 1.8 : 1.0);
    soundFX.playKick(strength);
    if (payload?.isCurve) {
      soundFX.playMagnusSwirl();
      gameApp.networkHost?.broadcastGameFx('magnus');
    }
    if (gameUI.isMobileLayout) {
      void (isPower ? mobileHaptics.impactMedium() : mobileHaptics.impactLight());
    }
    gameApp.networkHost?.broadcastGameFx(isPower ? 'power_shot' : 'kick', strength);
  });

  hostEngine.on('countdown_tick', ({ count, isResume }: { count: number; isResume: boolean }) => {
    soundFX.playCountdown(count === 0);
    gameApp.networkHost?.broadcastGameFx('countdown_tick', undefined, count);
    if (count > 0) {
      setAndBroadcastBanner(ctx, {
        kind: 'COUNTDOWN',
        count,
        label: String(count),
        isResume
      });
    } else {
      setAndBroadcastBanner(ctx, {
        kind: 'COUNTDOWN',
        count: 0,
        label: '¡JUEGUEN!',
        isResume
      });
      ctx.goBannerTimer = setTimeout(() => {
        ctx.goBannerTimer = null;
        if (gameUI.activeBanner.kind === 'COUNTDOWN' && gameUI.activeBanner.count === 0) {
          setAndBroadcastBanner(ctx, { kind: 'NONE' });
        }
      }, 650);
    }
  });

  hostEngine.on('whistle', () => {
    soundFX.playWhistle();
    gameApp.networkHost?.broadcastGameFx('whistle');
  });

  hostEngine.on(
    'state_change',
    ({ newState, prevState }: { newState: MatchPhase; prevState: MatchPhase }) => {
      gameUI.handleMatchPhaseTransition(newState);
      gameApp.syncMatchPhase(newState);

      if (newState === MatchPhase.PAUSE) {
        setAndBroadcastBanner(ctx, { kind: 'PAUSED' });
      } else if (newState === MatchPhase.GOAL_REPLAY) {
        setAndBroadcastBanner(ctx, { kind: 'NONE' });
      } else if (
        newState === MatchPhase.KICKOFF &&
        (prevState === MatchPhase.GOAL || prevState === MatchPhase.GOAL_REPLAY)
      ) {
        soundFX.playWhistle();
        gameApp.networkHost?.broadcastGameFx('whistle');
        setAndBroadcastBanner(ctx, { kind: 'NONE' });
      } else if (newState === MatchPhase.STOP) {
        setAndBroadcastBanner(ctx, { kind: 'NONE' });
      }
    }
  );

  hostEngine.on('goal_replay_explosion', (payload: any) => {
    if (!payload) return;
    const expId = String(payload.goalExplosionId || 'explosion_cyber_wave');
    const phys =
      payload.goalExplosionPhysics === 'black_hole' ||
      payload.goalExplosionPhysics === 'seismic_pulse'
        ? payload.goalExplosionPhysics
        : 'radial_push';
    const gx = Number(payload.goalX ?? 0);
    const gy = Number(payload.goalY ?? 0);
    const scorerForFx = typeof payload.scorerId === 'number' ? payload.scorerId : null;
    ctx.renderer.triggerGoalExplosion(gx, gy, expId, scorerForFx, gameUI.localPlayerId);
    soundFX.playGoalExplosion(expId);
    gameApp.networkHost?.broadcastGoalExplosion({
      goalX: gx,
      goalY: gy,
      explosionId: expId,
      physicsType: phys,
      scorerPlayerId: scorerForFx,
      isOwnGoal: Boolean(payload.isOwnGoal)
    });
  });

  hostEngine.on('match_end', ({ winner, stats, mvp }: any) => {
    soundFX.playWhistle('fulltime');
    gameApp.networkHost?.broadcastGameFx('fulltime');
    setAndBroadcastBanner(ctx, { kind: 'NONE' });

    if (matchRecorder.isRecording) {
      matchRecorder.stop();
    }

    const frozen = ctx.frozenMatchSnapshot ?? deps.buildMatchStatsSnapshot(winner, stats, mvp);
    ctx.frozenMatchSnapshot = null;

    gameApp.reportRankedMatchIfEligible({
      stadiumId: gameUI.selectedStadiumId || 'mediano',
      durationSeconds: Math.max(1, Number(frozen.snapshot.matchDuration || 1)),
      redScore: frozen.snapshot.redScore,
      blueScore: frozen.snapshot.blueScore,
      winner: frozen.snapshot.winner,
      stats: frozen.allStats,
      mvpPlayerId: frozen.theMVP?.playerId ?? null
    });
    gameApp.reportCasualProgressionIfEligible({
      durationSeconds: Math.max(1, Number(frozen.snapshot.matchDuration || 1)),
      winner: frozen.snapshot.winner,
      stats: frozen.allStats,
      mvpPlayerId: frozen.theMVP?.playerId ?? null
    });

    gameUI.hasCompletedMatch = true;
    gameUI.activeSlide = 'STATS';
    gameUI.fsmPhase = 'STOPPED';
    gameUI.matchPhase = 0;
    gameUI.previousMatchPhase = 0;
    hostEngine.stopMatch();
    ctx.currSnapshot = hostEngine.getState();
    ctx.prevSnapshot = ctx.currSnapshot;

    gameUI.lastMatchStats = frozen.snapshot;
    gameUI.mvp = frozen.theMVP;
    gameUI.redTeamStats = frozen.redStats;
    gameUI.blueTeamStats = frozen.blueStats;

    gameApp.syncMatchPhase(0);
    gameApp.networkHost?.broadcastMatchStats(
      frozen.snapshot,
      frozen.allStats,
      frozen.theMVP,
      frozen.redStats,
      frozen.blueStats
    );

    if (!gameUI.isSecondaryOverlayOpen) {
      gameUI.clearModalStack();
      gameUI.activeModal = 'TEAM_SELECT';
      gameUI.syncUiOverlay();
    }
  });
}
