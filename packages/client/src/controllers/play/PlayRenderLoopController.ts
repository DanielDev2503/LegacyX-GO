import {
  DEFAULT_GAMEPLAY_CONFIG,
  MatchPhase,
  type CompactDiscState,
  type GameStateSnapshot
} from '@legacyx/core';
import type { PlayerVisualInfo } from '../../renderer/DiscRenderer.js';
import { gameUI } from '../../ui/state/gameUI.svelte.js';
import { soundFX } from '../../audio/SoundFX.js';
import { gameApp } from '../../net/GameApp.js';
import type { SimulationTicker } from '../../net/SimulationTicker.js';
import type { SharedSimSyncTelemetry } from '../../net/SharedSimSync.js';
import { matchRecorder } from '../../recorder/MatchRecorder.svelte.js';
import { userProfile } from '../../ui/state/userProfile.svelte.js';
import { createGuardedRenderLoop } from '../utils/renderLoopGuard.js';
import {
  recordCurrentUiOverlay,
  syncRecorderMetadata,
  type PlaySessionContext
} from './playSessionContext.js';
import type { PlayViewportLayoutController } from './PlayViewportLayoutController.js';

export interface PlayRenderLoopController {
  start: () => void;
  stop: () => void;
}

function computeDiscTelemetrySpeed(
  disc: CompactDiscState | undefined,
  prevX: number,
  prevY: number,
  varDt: number,
  hasPrev: boolean,
  prevSmoothed: number
): number {
  if (!disc) return 0;
  const vxSpeed = Math.hypot(disc.vx || 0, disc.vy || 0);
  if (vxSpeed > 0 || !hasPrev || varDt <= 0.001) {
    return vxSpeed;
  }
  const instSpeed = Math.hypot(disc.x - prevX, disc.y - prevY) / varDt;
  if (instSpeed <= 1e-3) return 0;
  return prevSmoothed > 0 ? prevSmoothed * 0.6 + instSpeed * 0.4 : instSpeed;
}

export function createPlayRenderLoopController(
  ctx: PlaySessionContext,
  simTicker: SimulationTicker,
  viewportLayout: PlayViewportLayoutController
): PlayRenderLoopController {
  let frameCount = 0;
  let lastFpsCalculation = performance.now();
  let lastNetDebugUpdateMs = performance.now();
  let lastRenderFrameTime = performance.now();
  let prevRawFrameTimeMs = performance.now();
  let lastRenderedFrameTimeMs = 0;
  let wasRecordingPrevFrame = false;
  let prevVarBallX = 0;
  let prevVarBallY = 0;
  let prevVarPlayerX = 0;
  let prevVarPlayerY = 0;
  let prevVarSampleTimeMs = 0;
  let hasPrevVarSample = false;
  let smoothedFallbackBallSpeedPx = 0;
  let smoothedFallbackPlayerSpeedPx = 0;
  const frameTimeSamples = new Float32Array(120);
  const frameTimeSortScratch = new Float32Array(120);
  let frameTimeHead = 0;
  let frameTimeCount = 0;
  let currentFrameTimeP99 = 0;
  const simTelemetryScratch: SharedSimSyncTelemetry = {
    lastServerTick: 0,
    lastPhase: 0,
    jitterMs: 0,
    syncCorrectionAvgPx: 0,
    syncCorrectionMaxPx: 0,
    lastCorrectionPx: 0,
    localStepsSinceSnap: 0,
    hardSnaps: 0,
    extrapolationMs: 0,
    networkStalled: false
  };

  const scratchActivePlayerIds = new Set<number>();
  const scratchStalePlayerIds: number[] = [];
  const prevDashingDiscIds = new Set<number>();
  const currDashingDiscIds = new Set<number>();
  let lastMobileHudSyncAt = 0;

  function renderLoop(currentTime: number): void {
    const renderer = ctx.renderer;
    const engine = ctx.engine;
    const now = currentTime || performance.now();
    simTicker.pump(now);

    const cap = gameUI.settings.fpsCap ?? 0;
    if (cap > 0) {
      const minIntervalMs = 1000 / cap;
      if (lastRenderedFrameTimeMs > 0 && now - lastRenderedFrameTimeMs < minIntervalMs - 0.5) {
        return;
      }
    }
    lastRenderedFrameTimeMs = now;

    const rawFrameDtMs =
      prevRawFrameTimeMs > 0 ? Math.max(0, Math.min(200, now - prevRawFrameTimeMs)) : 16.67;
    prevRawFrameTimeMs = now;
    frameTimeSamples[frameTimeHead] = rawFrameDtMs;
    frameTimeHead = (frameTimeHead + 1) % frameTimeSamples.length;
    if (frameTimeCount < frameTimeSamples.length) {
      frameTimeCount++;
    }

    const frameDt = Math.max(0.001, Math.min(0.1, (now - lastRenderFrameTime) / 1000));
    lastRenderFrameTime = now;

    const alpha = simTicker.getInterpolationAlpha(now);

    const liveRenderPhase =
      gameUI.isHost && engine ? engine.fsm.state : (ctx.currSnapshot?.phase ?? gameUI.matchPhase);
    if (renderer.isMobileLayout !== gameUI.isMobileLayout) {
      renderer.isMobileLayout = gameUI.isMobileLayout;
      viewportLayout.syncMobileExclusionZones();
    }
    renderer.setResolutionMode(gameUI.settings.canvasResolutionMode || 'auto');
    const baseZoom = gameUI.settings.cameraZoom || 1.0;
    const targetZoom = gameUI.isMobileLayout ? baseZoom * renderer.getMobileAutoZoom() : baseZoom;
    renderer.camera.setZoom(targetZoom);
    renderer.scale = renderer.camera.zoom;
    renderer.focusBallOnly = gameUI.isFocusingBall || liveRenderPhase === MatchPhase.GOAL_REPLAY;
    if (renderer.theme !== gameUI.theme) {
      renderer.setTheme(gameUI.theme);
    }
    if (renderer.stadiumRenderer.pitchDesign !== gameUI.effectivePitchDesign) {
      renderer.setPitchDesign(gameUI.effectivePitchDesign);
    }

    const sz = gameUI.settings.minimapSize;
    const minimapPxWidth =
      gameUI.isTutorialMode && gameUI.isMobileLayout
        ? 144
        : sz === 'small' || sz === 160
          ? 160
          : sz === 'large' || sz === 280 || sz === 240
            ? 280
            : 220;
    renderer.minimapEnabled = gameUI.settings.minimapEnabled !== false;
    renderer.minimapOpacity = (gameUI.settings.minimapOpacity ?? 60) / 100;
    renderer.minimapSize = minimapPxWidth;
    renderer.minimapCameraFrustum = gameUI.settings.minimapCameraFrustum;
    renderer.setChatBounds(
      ctx.measuredChatWidth,
      Math.max(ctx.measuredChatHeight, gameUI.chatHeight)
    );
    renderer.screenShakeEnabled = gameUI.screenShake;
    const effExtrapMs = gameUI.effectiveExtrapolationMs;
    renderer.discRenderer.dampingBall =
      gameUI.modifiers.ballFriction ?? gameUI.modifiers.pitchFriction ?? 0.99;
    renderer.discRenderer.dampingPlayer = gameUI.modifiers.playerFriction ?? 0.96;
    renderer.setGoalNets(gameUI.isHost && engine ? engine.world.goalNets : null);

    const redActiveKit = gameUI.redCaptainKit;
    const blueActiveKit = gameUI.blueCaptainKit;
    renderer.setTeamKits(redActiveKit, blueActiveKit);
    renderer.discRenderer.ballRadius =
      gameUI.gameplayConfig.ballRadius ||
      gameUI.modifiers.ballRadius ||
      DEFAULT_GAMEPLAY_CONFIG.ballRadius;
    renderer.discRenderer.playerRadius =
      gameUI.gameplayConfig.playerRadius ||
      gameUI.modifiers.playerRadius ||
      DEFAULT_GAMEPLAY_CONFIG.playerRadius;
    renderer.discRenderer.kickMargin =
      gameUI.gameplayConfig.kickMargin ??
      gameUI.modifiers.kickMargin ??
      DEFAULT_GAMEPLAY_CONFIG.kickMargin;
    renderer.discRenderer.ballSkin = gameUI.effectiveBallSkin as any;
    renderer.discRenderer.ballMode = gameUI.effectiveBallMode;
    renderer.discRenderer.ballCustomColor = gameUI.effectiveBallCustomColor;
    renderer.discRenderer.playerGlowEnabled = gameUI.settings.playerGlowEnabled !== false;
    renderer.discRenderer.ballTrailEnabled = gameUI.settings.ballTrailEnabled !== false;
    const discRendererSettings = renderer.discRenderer as typeof renderer.discRenderer & {
      showTypingIndicator?: boolean;
      showPlayerAvatars?: boolean;
    };
    discRendererSettings.showTypingIndicator = gameUI.settings.showTypingIndicator !== false;
    discRendererSettings.showPlayerAvatars = gameUI.settings.showPlayerAvatars !== false;
    renderer.discRenderer.showPositionTags = gameUI.settings.showPositionTags !== false;
    renderer.discRenderer.showPlayerNicknames = gameUI.settings.showPlayerNicknames !== false;

    renderer.vfx.magnusTrailEnabled = gameUI.settings.magnusTrailEnabled !== false;
    renderer.vfx.fireTrailEnabled = gameUI.settings.fireShotEnabled !== false;
    renderer.vfx.floatingPointsEnabled = gameUI.settings.floatingPointsEnabled !== false;
    renderer.setVfxCosmeticMode(gameUI.settings.vfxCosmeticMode || 'all');

    scratchActivePlayerIds.clear();
    for (const p of gameUI.rosterPlayers) {
      scratchActivePlayerIds.add(p.id);
      const activeKit = p.team === 'red' ? redActiveKit : blueActiveKit;
      const pAvatarType = (p.avatarType as 'emoji' | 'text' | 'letters') || 'letters';
      const visual = renderer.playerInfos.get(p.id);
      if (!visual) {
        const newVisual: PlayerVisualInfo = {
          nickname: p.nickname || p.name,
          number: p.number ?? p.id,
          avatar: p.avatar || String(p.id),
          avatarType: pAvatarType,
          hasOutline: activeKit?.outlineColor !== 'none' && activeKit?.outlineColor !== '',
          tertiaryColor: activeKit?.tertiaryColor || '#ffffff',
          kit: activeKit,
          position: p.position,
          turboSkinId: p.turboSkinId,
          magnusSkinId: p.magnusSkinId,
          goalExplosionId: p.goalExplosionId
        };
        renderer.playerInfos.set(p.id, newVisual);
      } else {
        visual.nickname = p.nickname || p.name;
        visual.number = p.number ?? p.id;
        visual.avatar = p.avatar || String(p.id);
        visual.avatarType = pAvatarType;
        visual.hasOutline = activeKit?.outlineColor !== 'none' && activeKit?.outlineColor !== '';
        visual.tertiaryColor = activeKit?.tertiaryColor || '#ffffff';
        visual.kit = activeKit;
        visual.position = p.position;
        visual.turboSkinId = p.turboSkinId;
        visual.magnusSkinId = p.magnusSkinId;
        visual.goalExplosionId = p.goalExplosionId;
      }
    }
    scratchStalePlayerIds.length = 0;
    for (const id of renderer.playerInfos.keys()) {
      if (!scratchActivePlayerIds.has(id)) {
        scratchStalePlayerIds.push(id);
      }
    }
    for (let i = 0; i < scratchStalePlayerIds.length; i++) {
      renderer.playerInfos.delete(scratchStalePlayerIds[i]!);
    }

    if (!gameUI.isHost && gameApp.networkClient) {
      gameApp.networkClient.flushImpairment(now);
      let renderSnap: GameStateSnapshot | null = null;
      if (ctx.sharedSimSync) {
        ctx.sharedSimSync.update(frameDt, now);
        renderSnap = ctx.sharedSimSync.buildRenderSnapshot(effExtrapMs, now);
      }
      if (!renderSnap) {
        renderSnap = gameApp.networkClient.latestSnapshot;
      }
      if (renderSnap && renderSnap.discs) {
        ctx.currSnapshot = renderSnap;
        ctx.prevSnapshot = renderSnap;
        if (matchRecorder.isRecording && !wasRecordingPrevFrame) {
          ctx.lastRecordedBannerSig = '';
          syncRecorderMetadata(ctx);
          matchRecorder.recordTelemetry(gameUI.pingMs, gameUI.fps);
          recordCurrentUiOverlay();
          if (gameUI.activeBanner && gameUI.activeBanner.kind !== 'NONE') {
            gameUI.onBannerApplied?.(gameUI.activeBanner);
          }
        }
        renderer.render(renderSnap, renderSnap, 1.0, gameUI.localPlayerId);
        if (matchRecorder.isRecording) {
          matchRecorder.recordFrame(renderSnap);
        }
      }
    } else if (ctx.currSnapshot && ctx.currSnapshot.discs) {
      if (matchRecorder.isRecording && !wasRecordingPrevFrame) {
        ctx.lastRecordedBannerSig = '';
        syncRecorderMetadata(ctx);
        matchRecorder.recordTelemetry(0, gameUI.fps);
        recordCurrentUiOverlay();
        if (gameUI.activeBanner && gameUI.activeBanner.kind !== 'NONE') {
          gameUI.onBannerApplied?.(gameUI.activeBanner);
        }
      }
      renderer.render(ctx.prevSnapshot, ctx.currSnapshot, alpha, gameUI.localPlayerId);
      if (matchRecorder.isRecording) {
        matchRecorder.recordFrame(ctx.currSnapshot);
      }
    }
    wasRecordingPrevFrame = matchRecorder.isRecording;

    const localId = gameUI.localPlayerId;
    let nextStamina = 100;
    let nextDashCd = 0;
    let nextIsDashing = false;
    let nextIsTurbo = false;

    currDashingDiscIds.clear();
    if (ctx.currSnapshot && Array.isArray(ctx.currSnapshot.discs)) {
      let triggeredDashSfx = false;
      for (let i = 0; i < ctx.currSnapshot.discs.length; i++) {
        const d = ctx.currSnapshot.discs[i]!;
        if (d.team !== 1 && d.team !== 2) continue;
        const flags = d.flags ?? 0;
        const isDashingDisc = Boolean(flags & (1 << 1));
        if (isDashingDisc) {
          currDashingDiscIds.add(d.id);
          if (!triggeredDashSfx && !prevDashingDiscIds.has(d.id)) {
            triggeredDashSfx = true;
            soundFX.playDashWhoosh();
          }
        }
        if (localId > 0 && d.id === localId) {
          nextStamina = d.stamina ?? 100;
          nextDashCd = d.dashCooldown ?? 0;
          nextIsDashing = isDashingDisc;
          nextIsTurbo = Boolean(flags & (1 << 4));
        }
      }
    }
    prevDashingDiscIds.clear();
    for (const did of currDashingDiscIds) {
      prevDashingDiscIds.add(did);
    }

    soundFX.setTurboActive(
      nextIsTurbo &&
        liveRenderPhase !== MatchPhase.STOPPED &&
        liveRenderPhase !== MatchPhase.PAUSE &&
        gameUI.fsmPhase !== 'PAUSED',
      userProfile.equippedTurboId
    );

    if (gameUI.isMobileLayout) {
      const roundedStamina = Math.round(nextStamina);
      const roundedDashCd = Math.round(nextDashCd * 10) / 10;
      const stateChanged =
        gameUI.localIsDashing !== nextIsDashing ||
        gameUI.localIsTurbo !== nextIsTurbo ||
        (roundedDashCd === 0 && gameUI.localDashCooldown !== 0) ||
        ((roundedStamina === 0 || roundedStamina === 100) &&
          Math.round(gameUI.localStamina) !== roundedStamina);
      if (stateChanged || now - lastMobileHudSyncAt >= 66) {
        lastMobileHudSyncAt = now;
        const maxDashCd = Math.max(
          0.2,
          Number(gameUI.gameplayConfig.dashCooldown ?? gameUI.modifiers.dashCooldown ?? 1.0)
        );
        if (Math.abs(gameUI.localDashMaxCooldown - maxDashCd) > 0.01) {
          gameUI.localDashMaxCooldown = maxDashCd;
        }
        if (Math.round(gameUI.localStamina) !== roundedStamina) {
          gameUI.localStamina = roundedStamina;
        }
        if (gameUI.localDashCooldown !== roundedDashCd) {
          gameUI.localDashCooldown = roundedDashCd;
        }
        if (gameUI.localIsDashing !== nextIsDashing) {
          gameUI.localIsDashing = nextIsDashing;
        }
        if (gameUI.localIsTurbo !== nextIsTurbo) {
          gameUI.localIsTurbo = nextIsTurbo;
        }
      }
    }

    if (gameUI.showVarMonitor && ctx.currSnapshot && Array.isArray(ctx.currSnapshot.discs)) {
      const discs = ctx.currSnapshot.discs;
      let ballDisc: CompactDiscState | undefined;
      let localDisc: CompactDiscState | undefined;
      for (let i = 0; i < discs.length; i++) {
        const d = discs[i]!;
        if (!ballDisc && (d.team === 0 || d.id === 0)) {
          ballDisc = d;
        }
        if (!localDisc && localId > 0 && d.id === localId) {
          localDisc = d;
        }
      }

      const varDt = hasPrevVarSample ? (now - prevVarSampleTimeMs) / 1000 : 0;
      const ballX = ballDisc ? ballDisc.x : 0;
      const ballY = ballDisc ? ballDisc.y : 0;
      const ballSpeedPx = computeDiscTelemetrySpeed(
        ballDisc,
        prevVarBallX,
        prevVarBallY,
        varDt,
        hasPrevVarSample,
        smoothedFallbackBallSpeedPx
      );
      smoothedFallbackBallSpeedPx = ballSpeedPx;
      const ballSpeedKmh = Math.round(ballSpeedPx * 0.18 * 10) / 10;

      const playerX = localDisc ? localDisc.x : 0;
      const playerY = localDisc ? localDisc.y : 0;
      const playerSpeedPx = computeDiscTelemetrySpeed(
        localDisc,
        prevVarPlayerX,
        prevVarPlayerY,
        varDt,
        hasPrevVarSample,
        smoothedFallbackPlayerSpeedPx
      );
      smoothedFallbackPlayerSpeedPx = playerSpeedPx;
      const playerSpeedKmh = Math.round(playerSpeedPx * 0.18 * 10) / 10;

      prevVarBallX = ballX;
      prevVarBallY = ballY;
      prevVarPlayerX = playerX;
      prevVarPlayerY = playerY;
      prevVarSampleTimeMs = now;
      hasPrevVarSample = true;

      gameUI.varTelemetry.ballSpeedPx = ballSpeedPx;
      gameUI.varTelemetry.ballSpeedKmh = ballSpeedKmh;
      gameUI.varTelemetry.ballX = ballX;
      gameUI.varTelemetry.ballY = ballY;
      gameUI.varTelemetry.playerSpeedPx = playerSpeedPx;
      gameUI.varTelemetry.playerSpeedKmh = playerSpeedKmh;
      gameUI.varTelemetry.playerX = playerX;
      gameUI.varTelemetry.playerY = playerY;
      gameUI.varTelemetry.tick = ctx.currSnapshot.tick ?? 0;
      gameUI.varTelemetry.ping = gameUI.isHost ? 0 : gameUI.pingMs;
    } else if (hasPrevVarSample) {
      hasPrevVarSample = false;
      smoothedFallbackBallSpeedPx = 0;
      smoothedFallbackPlayerSpeedPx = 0;
    }

    if (now - lastNetDebugUpdateMs >= 250) {
      lastNetDebugUpdateMs = now;
      if (frameTimeCount > 0) {
        frameTimeSortScratch.set(frameTimeSamples.subarray(0, frameTimeCount));
        frameTimeSortScratch.subarray(0, frameTimeCount).sort();
        const p99Idx = Math.min(frameTimeCount - 1, Math.floor(frameTimeCount * 0.99));
        currentFrameTimeP99 = frameTimeSortScratch[p99Idx] ?? 0;
      }
      if (gameUI.isHost) {
        gameUI.updateLiveNetDebug({
          rttMs: 0,
          jitterMs: 0,
          lossPct: 0,
          iceRoute: gameApp.networkHost?.getPrimaryIceRoute() ?? 'Host Local',
          syncCorrectionAvgPx: 0,
          syncCorrectionMaxPx: 0,
          extrapolationMs: 0,
          localStepsSinceSnap: 0,
          frameTimeP99: currentFrameTimeP99
        });
      } else {
        const tel =
          ctx.sharedSimSync?.getTelemetry(simTelemetryScratch, now) ?? simTelemetryScratch;
        gameUI.updateLiveNetDebug({
          rttMs: gameUI.pingMs,
          jitterMs: tel.jitterMs,
          lossPct: gameApp.networkClient?.packetLossPct ?? 0,
          iceRoute: gameApp.networkClient?.iceRoute ?? 'Local',
          syncCorrectionAvgPx: tel.syncCorrectionAvgPx,
          syncCorrectionMaxPx: tel.syncCorrectionMaxPx,
          extrapolationMs: effExtrapMs,
          localStepsSinceSnap: tel.localStepsSinceSnap,
          frameTimeP99: currentFrameTimeP99
        });
      }
    }

    frameCount++;
    if (now - lastFpsCalculation >= 500) {
      const currentFps = Math.round((frameCount * 1000) / (now - lastFpsCalculation));
      gameUI.recordTelemetrySample(gameUI.isHost ? 0 : gameUI.pingMs, currentFps);
      if (gameUI.isHost) {
        gameUI.updateNetworkDiagnostics({
          jitterMs: 0,
          packetLossPct: 0,
          iceRoute: gameApp.networkHost?.getPrimaryIceRoute() ?? 'Host Local',
          syncCorrectionAvgPx: 0,
          syncCorrectionMaxPx: 0,
          extrapolationMs: 0,
          localStepsSinceSnap: 0,
          frameTimeP99: currentFrameTimeP99
        });
      } else if (gameApp.networkClient) {
        const tel =
          ctx.sharedSimSync?.getTelemetry(simTelemetryScratch, now) ?? simTelemetryScratch;
        gameUI.updateNetworkDiagnostics({
          jitterMs: tel.jitterMs,
          packetLossPct: gameApp.networkClient.packetLossPct,
          iceRoute: gameApp.networkClient.iceRoute,
          syncCorrectionAvgPx: tel.syncCorrectionAvgPx,
          syncCorrectionMaxPx: tel.syncCorrectionMaxPx,
          extrapolationMs: effExtrapMs,
          localStepsSinceSnap: tel.localStepsSinceSnap,
          frameTimeP99: currentFrameTimeP99
        });
      }
      frameCount = 0;
      lastFpsCalculation = now;
      if (!ctx.observedChatEl) {
        viewportLayout.syncChatBounds();
      }

      if (matchRecorder.isRecording) {
        syncRecorderMetadata(ctx);
      }

      if (ctx.currSnapshot && ctx.currSnapshot.discs) {
        gameUI.redScore =
          ctx.currSnapshot.redScore ?? (engine ? engine.fsm.redScore : gameUI.redScore);
        gameUI.blueScore =
          ctx.currSnapshot.blueScore ?? (engine ? engine.fsm.blueScore : gameUI.blueScore);

        if (
          gameUI.isHost &&
          engine &&
          typeof (engine.fsm as any).getPossessionPercentages === 'function'
        ) {
          const possession = (engine.fsm as any).getPossessionPercentages();
          if (possession) {
            gameUI.redPossession = possession.red;
            gameUI.bluePossession = possession.blue;
          }
        }

        const phase = ctx.currSnapshot.phase ?? (engine ? engine.fsm.state : 0);
        if (phase === MatchPhase.STOP || phase === 0) {
          gameUI.matchTimeFormatted = '00:00';
          gameUI.matchTimerSeconds = 0;
          if (gameUI.isGoldenGoal) gameUI.isGoldenGoal = false;
          gameUI.handleMatchPhaseTransition(0);
        } else {
          const isGolden = Boolean(
            ctx.currSnapshot.isGoldenGoal ??
            (gameUI.isHost && engine ? engine.fsm.isOvertime : gameUI.isGoldenGoal)
          );
          if (gameUI.isGoldenGoal !== isGolden) {
            if (!gameUI.isGoldenGoal && isGolden) {
              soundFX.playGoldenGoalSiren();
              if (gameUI.isHost) {
                gameApp.networkHost?.broadcastGameFx('golden_goal');
              }
            }
            gameUI.isGoldenGoal = isGolden;
          }
          const totalSec =
            ctx.currSnapshot.matchTimer ??
            (engine ? Math.floor(engine.fsm.matchTicksElapsed / 60) : 0);
          gameUI.matchTimerSeconds = totalSec;
          const mins = Math.floor(totalSec / 60)
            .toString()
            .padStart(2, '0');
          const secs = (totalSec % 60).toString().padStart(2, '0');
          gameUI.matchTimeFormatted = `${mins}:${secs}`;
          gameUI.handleMatchPhaseTransition(phase);
        }

        if (gameUI.isHost) {
          gameApp.syncMatchPhase(phase);
        }
        gameUI.enforceStopMenu();
      }
    }
  }

  return createGuardedRenderLoop(renderLoop);
}
