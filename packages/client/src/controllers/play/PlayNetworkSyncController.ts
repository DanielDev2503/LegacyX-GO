import {
  BinaryProtocol,
  MatchPhase,
  type GameStateSnapshot,
  type PlayerInput
} from '@legacyx/core';
import { gameUI } from '../../ui/state/gameUI.svelte.js';
import { gameApp } from '../../net/GameApp.js';
import { SimulationTicker } from '../../net/SimulationTicker.js';
import { SharedSimSync } from '../../net/SharedSimSync.js';
import { matchRecorder } from '../../recorder/MatchRecorder.svelte.js';
import { engineTutorialController } from '../../game/EngineTutorialController.svelte.js';
import {
  syncEngineMatchLimits,
  syncEnginePlayers,
  type PlaySessionContext
} from './playSessionContext.js';
import type { PlayInputController } from './PlayInputController.js';

export interface PlayNetworkSyncController {
  simTicker: SimulationTicker;
  destroy: () => void;
}

function syncHudTelemetryFromSnapshot(snap: GameStateSnapshot): void {
  const rScore = snap.redScore ?? 0;
  if (gameUI.redScore !== rScore) gameUI.redScore = rScore;
  const bScore = snap.blueScore ?? 0;
  if (gameUI.blueScore !== bScore) gameUI.blueScore = bScore;

  const phase = snap.phase ?? 0;
  if (phase === MatchPhase.STOP || phase === 0) {
    if (gameUI.matchTimerSeconds !== 0) gameUI.matchTimerSeconds = 0;
    if (gameUI.matchTimeFormatted !== '00:00') gameUI.matchTimeFormatted = '00:00';
    if (gameUI.isGoldenGoal) gameUI.isGoldenGoal = false;
  } else {
    const golden = Boolean(snap.isGoldenGoal);
    if (gameUI.isGoldenGoal !== golden) gameUI.isGoldenGoal = golden;
    const totalSec = snap.matchTimer ?? 0;
    if (gameUI.matchTimerSeconds !== totalSec) {
      gameUI.matchTimerSeconds = totalSec;
      const mins = Math.floor(totalSec / 60)
        .toString()
        .padStart(2, '0');
      const secs = (totalSec % 60).toString().padStart(2, '0');
      const fmt = `${mins}:${secs}`;
      if (gameUI.matchTimeFormatted !== fmt) gameUI.matchTimeFormatted = fmt;
    }
  }
  gameUI.handleMatchPhaseTransition(phase);
}

export function createPlayNetworkSyncController(
  ctx: PlaySessionContext,
  inputController: PlayInputController,
  isHostInitial: boolean
): PlayNetworkSyncController {
  const hostSnapshotBuffers = new Map<number, ArrayBuffer>();
  const hostSimulationInputs = new Map<number, PlayerInput>();
  let wasModalOpen = gameUI.activeModal !== 'NONE' || gameUI.isHudEditorOpen;

  const handleAuthoritativeSnapshot = (snap: GameStateSnapshot) => {
    if (!gameUI.isHost && matchRecorder.isRecording) {
      if (snap.redScore > ctx.lastObservedGuestRedScore) {
        matchRecorder.recordGoal({
          scoringTeam: 'red',
          scorerName: 'Equipo Rojo',
          redScore: snap.redScore,
          blueScore: snap.blueScore
        });
      } else if (snap.blueScore > ctx.lastObservedGuestBlueScore) {
        matchRecorder.recordGoal({
          scoringTeam: 'blue',
          scorerName: 'Equipo Azul',
          redScore: snap.redScore,
          blueScore: snap.blueScore
        });
      }
    }
    ctx.lastObservedGuestRedScore = snap.redScore ?? 0;
    ctx.lastObservedGuestBlueScore = snap.blueScore ?? 0;

    ctx.currSnapshot = snap;
    syncHudTelemetryFromSnapshot(snap);
    if (!gameUI.isHost) {
      const stadiumId = gameUI.selectedStadiumId || 'mediano';
      const practiceMode = Boolean(gameUI.isPracticeMode);
      const scoreLimit = Number(gameUI.scoreLimit ?? 0);
      const timeLimitMinutes = Number(gameUI.timeLimitMinutes ?? 0);
      if (!ctx.sharedSimSync) {
        ctx.sharedSimSync = new SharedSimSync(stadiumId, gameUI.physicsModifiers);
        ctx.sharedSimSync.configure(stadiumId, gameUI.physicsModifiers, practiceMode);
        syncEngineMatchLimits(ctx.sharedSimSync.simWorld);
        syncEngineMatchLimits(ctx.sharedSimSync.extrapWorld);
        ctx.lastGuestSyncStadiumId = stadiumId;
        ctx.lastGuestSyncPracticeMode = practiceMode;
        ctx.lastGuestSyncScoreLimit = scoreLimit;
        ctx.lastGuestSyncTimeLimitMinutes = timeLimitMinutes;
      } else {
        const configDirty =
          stadiumId !== ctx.lastGuestSyncStadiumId ||
          practiceMode !== ctx.lastGuestSyncPracticeMode;
        const limitsDirty =
          configDirty ||
          scoreLimit !== ctx.lastGuestSyncScoreLimit ||
          timeLimitMinutes !== ctx.lastGuestSyncTimeLimitMinutes;
        if (configDirty) {
          ctx.sharedSimSync.configure(stadiumId, gameUI.physicsModifiers, practiceMode);
          ctx.lastGuestSyncStadiumId = stadiumId;
          ctx.lastGuestSyncPracticeMode = practiceMode;
        }
        if (limitsDirty) {
          syncEngineMatchLimits(ctx.sharedSimSync.simWorld);
          syncEngineMatchLimits(ctx.sharedSimSync.extrapWorld);
          ctx.lastGuestSyncScoreLimit = scoreLimit;
          ctx.lastGuestSyncTimeLimitMinutes = timeLimitMinutes;
        }
      }
      ctx.sharedSimSync.onSnapshot(snap, performance.now());
    }
  };

  if (!isHostInitial && gameApp.networkClient) {
    gameApp.networkClient.onSnapshotDecoded = handleAuthoritativeSnapshot;
    if (!gameApp.networkClient.onGoalScorerIdChanged) {
      gameApp.networkClient.onGoalScorerIdChanged = (scorerId) => {
        gameUI.activeGoalScorerId = scorerId;
      };
    }
  }

  const simTicker = new SimulationTicker((now) => {
    const isModalOpen = gameUI.activeModal !== 'NONE' || gameUI.isHudEditorOpen;
    if (!wasModalOpen && isModalOpen) {
      inputController.releaseAndFlushHeldInputs();
    }
    wasModalOpen = isModalOpen;
    const localPkt = inputController.computeLocalPlayerInput(true);

    if (!gameUI.isHost) {
      if (gameApp.networkClient) {
        gameApp.networkClient.flushImpairment(now);
        if (!gameApp.networkClient.onSnapshotDecoded) {
          gameApp.networkClient.onSnapshotDecoded = handleAuthoritativeSnapshot;
        }
        ctx.clientTick = (ctx.clientTick + 1) >>> 0;
        const mask = localPkt.inputMask ?? 0;
        ctx.lastSentInputMask = mask;
        gameApp.networkClient.sendInput(
          mask,
          ctx.clientTick,
          localPkt.aimAngle,
          localPkt.aimThrottle
        );
      }
    } else if (ctx.engine) {
      syncEnginePlayers(ctx);
      syncEngineMatchLimits(ctx.engine);
      hostSimulationInputs.clear();
      hostSimulationInputs.set(gameUI.localPlayerId, localPkt);
      gameApp.popRemoteInputsForTick(hostSimulationInputs);
      if (gameUI.isTutorialMode) {
        engineTutorialController.beforePhysicsTick(hostSimulationInputs, gameUI.localPlayerId);
      }

      ctx.prevSnapshot = ctx.currSnapshot;
      ctx.engine.step(hostSimulationInputs);
      gameApp.consumeRemoteImpulses();
      if (gameUI.isTutorialMode) {
        engineTutorialController.afterPhysicsTick(1 / 60);
      }
      ctx.currSnapshot = ctx.engine.getState();

      const totalLen =
        BinaryProtocol.SNAPSHOT_HEADER_SIZE +
        ctx.currSnapshot.discs.length * BinaryProtocol.DISC_RECORD_SIZE;
      let cachedSnapBuf = hostSnapshotBuffers.get(totalLen);
      if (!cachedSnapBuf) {
        cachedSnapBuf = new ArrayBuffer(totalLen);
        hostSnapshotBuffers.set(totalLen, cachedSnapBuf);
      }
      const snapBuffer = BinaryProtocol.encodeSnapshot(ctx.currSnapshot, cachedSnapBuf);
      const isCriticalSnapshot =
        !ctx.prevSnapshot ||
        ctx.currSnapshot.phase !== ctx.prevSnapshot.phase ||
        ctx.currSnapshot.redScore !== ctx.prevSnapshot.redScore ||
        ctx.currSnapshot.blueScore !== ctx.prevSnapshot.blueScore ||
        ctx.currSnapshot.soundMask !== 0;
      gameApp.networkHost?.broadcastSnapshot(snapBuffer, { forceImmediate: isCriticalSnapshot });
    }
  });

  simTicker.start();

  return {
    simTicker,
    destroy: () => {
      simTicker.stop();
      if (gameApp.networkClient) {
        gameApp.networkClient.onSnapshotDecoded = undefined;
      }
    }
  };
}
