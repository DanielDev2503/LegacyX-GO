<script lang="ts">
  import { untrack } from 'svelte';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import { createStadium, type GameStateSnapshot, type StadiumId } from '@legacyx/core';
  import { GameRenderer } from '../../renderer/GameRenderer.js';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { userProfile, type UserReplayRow } from '../state/userProfile.svelte.js';
  import MatchScoreboard from '../components/MatchScoreboard.svelte';
  import KitPatternBadge from '../components/KitPatternBadge.svelte';
  import {
    matchRecorder,
    type LxrChatEntry,
    type LxrReplayFile,
    type LxrReplayV2,
    type LxrReplayV3
  } from '../../recorder/MatchRecorder.svelte.js';
  import {
    applyReplayRendererConfig,
    applyReplayRendererKits,
    buildReplayPlayerInfos,
    computeReplayEffectiveZoom,
    deriveReplayHudTimelineState,
    exportReplayToWebm,
    getActiveReplayKitsAtTime,
    getVisibleReplayChat,
    isReplayTimerWarning,
    REPLAY_STAGE_HEIGHT,
    REPLAY_STAGE_WIDTH,
    resolveReplayOverlayView,
    sampleReplayFrame,
    triggerWebmDownload
  } from '../../recorder/ReplayHudCompositor.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import ReplayShareControls from '../components/ReplayShareControls.svelte';
  import ReplayAuthGate from './ReplayAuthGate.svelte';
  import { formatReplayClockSec } from '../../recorder/replayShareApi.js';

  const {
    publicMode = false,
    publicReplayMeta = null,
    onPlayGame
  }: {
    publicMode?: boolean;
    publicReplayMeta?: {
      id: string;
      name: string;
      stadiumId: string;
      durationSeconds: number;
      redScore: number;
      blueScore: number;
      redAcronym: string;
      blueAcronym: string;
    } | null;
    onPlayGame?: () => void;
  } = $props();
  let viewMode = $state<'list' | 'player'>('list');
  const activeViewMode = $derived<'list' | 'player'>(publicMode ? 'player' : viewMode);
  let stageWrapEl = $state<HTMLDivElement | null>(null);
  let replayCanvas = $state<HTMLCanvasElement | null>(null);
  let isPlaying = $state(true);
  let playbackSpeed = $state<0.5 | 1 | 2>(1);
  let currentTimeSec = $state(0);
  let followRecorder = $state(true);
  let stageWidth = $state(960);
  let stageHeight = $state(540);
  let loadError = $state<string | null>(null);
  let statusMessage = $state<string | null>(null);
  let isActionLoading = $state(false);
  let exportingReplayId = $state<string | null>(null);
  let exportProgress = $state<number>(0);
  let activeCloudReplayId = $state<string | null>(null);
  const effectiveCloudReplayId = $derived(
    publicReplayMeta?.id ?? activeCloudReplayId ?? matchRecorder.activeCloudReplayId ?? null
  );
  // Renombrado y confirmación de borrado inline (sin window.confirm)
  let renamingReplayId = $state<string | null>(null);
  let renamingNameValue = $state('');
  let confirmDeleteId = $state<string | null>(null);
  const activeReplay = $derived<LxrReplayFile | null>(matchRecorder.lastReplayData);
  const activeReplayV3 = $derived<LxrReplayV3 | null>(
    activeReplay && activeReplay.magic === 'LXR3' ? (activeReplay as LxrReplayV3) : null
  );
  const activeReplayV2 = $derived<LxrReplayV2 | null>(
    activeReplay && activeReplay.magic === 'LXR2' ? (activeReplay as LxrReplayV2) : null
  );
  const activeCamMeta = $derived(activeReplayV3 ?? activeReplayV2);
  const canFollowRecorder = $derived(activeCamMeta?.recordingPlayerId != null);
  const totalDuration = $derived(
    activeReplay && activeReplay.durationSeconds > 0
      ? activeReplay.durationSeconds
      : activeReplay && activeReplay.frames.length > 0
        ? Math.max(0.5, activeReplay.frames[activeReplay.frames.length - 1]!.t)
        : 0
  );

  let currentFrameSnapshot = $state<GameStateSnapshot | null>(null);

  const hudScale = $derived(Math.max(0.25, stageWidth / REPLAY_STAGE_WIDTH));

  const timelineHud = $derived(
    activeReplay && activeReplay.frames.length > 0
      ? deriveReplayHudTimelineState(
          activeReplay,
          currentFrameSnapshot
            ? { t: currentTimeSec, snapshot: currentFrameSnapshot }
            : activeReplay.frames[0]!,
          currentTimeSec
        )
      : null
  );

  const hudRedKit = $derived(
    timelineHud?.redKit ?? activeReplay?.redKit ?? { tag: 'RED', primaryColor: '#ef4444' }
  );
  const hudBlueKit = $derived(
    timelineHud?.blueKit ?? activeReplay?.blueKit ?? { tag: 'BLUE', primaryColor: '#3b82f6' }
  );
  const redAcronym = $derived(timelineHud?.redAcronym ?? 'RED');
  const blueAcronym = $derived(timelineHud?.blueAcronym ?? 'BLUE');
  const redColor = $derived(timelineHud?.redColor ?? '#ef4444');
  const blueColor = $derived(timelineHud?.blueColor ?? '#3b82f6');

  const hudMatchTimer = $derived(
    timelineHud?.matchTimer ??
      currentFrameSnapshot?.matchTimer ??
      activeCamMeta?.timeLimitSeconds ??
      0
  );
  const hudPhase = $derived(timelineHud?.phase ?? currentFrameSnapshot?.phase ?? 2);
  const hudIsGoldenGoal = $derived(
    timelineHud?.isGoldenGoal ?? Boolean(currentFrameSnapshot?.isGoldenGoal)
  );
  const hudIsWarning = $derived(
    timelineHud?.isWarning30s ??
      isReplayTimerWarning(
        hudMatchTimer,
        hudPhase,
        hudIsGoldenGoal,
        timelineHud?.timeLimitSeconds ?? activeCamMeta?.timeLimitSeconds ?? 0
      )
  );
  const hudRedScore = $derived(
    timelineHud?.redScore ?? currentFrameSnapshot?.redScore ?? activeReplay?.redScore ?? 0
  );
  const hudBlueScore = $derived(
    timelineHud?.blueScore ?? currentFrameSnapshot?.blueScore ?? activeReplay?.blueScore ?? 0
  );

  const hudRoomType = $derived(timelineHud?.roomType ?? 'casual');
  const hudScoreboardDesign = $derived(timelineHud?.scoreboardDesign ?? 'original');
  const hudChatOpacity = $derived(timelineHud?.chatOpacity ?? 0.95);
  const hudTelemetry = $derived(timelineHud?.telemetry ?? { pingMs: 0, fps: 60 });
  const hudSlidingEvents = $derived(timelineHud?.slidingEvents ?? []);
  const hudUiOverlay = $derived(
    timelineHud?.uiOverlay ?? {
      overlay: 'NONE',
      activeSlide: 'GAME',
      isPaused: false,
      postMatchStats: null
    }
  );
  const hudOverlayView = $derived(resolveReplayOverlayView(hudUiOverlay));
  const hudShowExtended = $derived(timelineHud?.showExtendedHud ?? false);
  const hudStatsPlayers = $derived(
    Array.isArray(hudUiOverlay.postMatchStats?.players)
      ? (hudUiOverlay.postMatchStats.players as Array<Record<string, unknown>>).slice(0, 6)
      : []
  );

  const visibleChat = $derived<LxrChatEntry[]>(
    getVisibleReplayChat(timelineHud?.chatMessages, currentTimeSec).slice(-3)
  );
  const activeBanner = $derived(timelineHud?.activeBanner ?? null);

  // Cargar lista de repeticiones en la nube al montar o al cambiar autenticación
  $effect(() => {
    if (!publicMode && userProfile.isAuthenticated) {
      untrack(() => {
        void userProfile.fetchUserReplays();
      });
    }
  });

  // Abrir directamente en modo reproductor cuando viene de LobbyReplaysView, PublicReplayPage o de "Cargar .lxr"
  $effect(() => {
    if (
      (publicMode || matchRecorder.pendingPlayerOpen) &&
      activeReplay &&
      activeReplay.frames.length > 0
    ) {
      untrack(() => {
        matchRecorder.pendingPlayerOpen = false;
        activeCloudReplayId = publicReplayMeta?.id ?? matchRecorder.activeCloudReplayId ?? null;
        currentTimeSec = 0;
        currentFrameSnapshot = activeReplay.frames[0]?.snapshot ?? null;
        followRecorder =
          (activeReplay.magic === 'LXR2' || activeReplay.magic === 'LXR3') &&
          (activeReplay as LxrReplayV2 | LxrReplayV3).recordingPlayerId != null;
        isPlaying = true;
        loadError = null;
        statusMessage = null;
        viewMode = 'player';
      });
    }
  });

  async function handleLocalReplayFilePicked(e: Event): Promise<void> {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    soundFX.playUIClick();
    isActionLoading = true;
    loadError = null;
    try {
      const replay = await matchRecorder.loadReplayFile(file);
      currentTimeSec = 0;
      currentFrameSnapshot = replay.frames[0]?.snapshot ?? null;
      followRecorder =
        (replay.magic === 'LXR2' || replay.magic === 'LXR3') &&
        (replay as LxrReplayV2 | LxrReplayV3).recordingPlayerId != null;
      isPlaying = true;
      viewMode = 'player';
    } catch (err: unknown) {
      loadError = err instanceof Error ? err.message : 'Archivo .lxr inválido.';
    } finally {
      isActionLoading = false;
    }
  }

  const formatSec = (sec: number): string => formatReplayClockSec(sec, false);
  const formatHudClock = (sec: number): string => formatReplayClockSec(sec, true);

  function closeModal(): void {
    isPlaying = false;
    gameUI.closeOverlay();
  }

  function goToGatekeeper(): void {
    soundFX.playUIClick();
    closeModal();
    gameUI.navigateTo('GATEKEEPER');
  }

  function handleBackToList(): void {
    soundFX.playUIClick();
    isPlaying = false;
    if (matchRecorder.openedFromInlineList) {
      matchRecorder.openedFromInlineList = false;
      closeModal();
      return;
    }
    viewMode = 'list';
    loadError = null;
    if (userProfile.isAuthenticated) {
      void userProfile.fetchUserReplays();
    }
  }

  function handleWindowKeyDown(e: KeyboardEvent): void {
    if (e.code === 'Escape') {
      if (publicMode) return;
      e.preventDefault();
      if (confirmDeleteId) {
        confirmDeleteId = null;
      } else if (renamingReplayId) {
        renamingReplayId = null;
      } else if (viewMode === 'player') {
        handleBackToList();
      } else {
        closeModal();
      }
    } else if (e.code === 'Space' && viewMode === 'player') {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag !== 'INPUT' && tag !== 'BUTTON') {
        e.preventDefault();
        togglePlay();
      }
    }
  }

  function togglePlay(): void {
    if (!activeReplay || activeReplay.frames.length === 0) return;
    if (currentTimeSec >= totalDuration) {
      currentTimeSec = 0;
    }
    isPlaying = !isPlaying;
  }

  function seekTo(sec: number): void {
    currentTimeSec = Math.max(0, Math.min(totalDuration, sec));
  }

  async function handleWatchCloudReplay(item: UserReplayRow): Promise<void> {
    if (isActionLoading || exportingReplayId) return;
    soundFX.playUIClick();
    isActionLoading = true;
    loadError = null;
    confirmDeleteId = null;
    statusMessage = `Cargando "${item.name}"...`;
    try {
      const replay = await userProfile.downloadUserReplay(item.storage_path);
      matchRecorder.loadReplayData(replay);
      matchRecorder.activeCloudReplayId = item.id;
      activeCloudReplayId = item.id;
      currentTimeSec = 0;
      currentFrameSnapshot = replay.frames[0]?.snapshot ?? null;
      followRecorder =
        (replay.magic === 'LXR2' || replay.magic === 'LXR3') &&
        (replay as LxrReplayV2 | LxrReplayV3).recordingPlayerId != null;
      isPlaying = true;
      statusMessage = null;
      viewMode = 'player';
    } catch (err: unknown) {
      loadError = err instanceof Error ? err.message : 'No se pudo cargar la repetición.';
      statusMessage = null;
    } finally {
      isActionLoading = false;
    }
  }

  async function runWebmExport(
    replay: LxrReplayFile,
    rowId: string,
    aspect: '16:9' | '9:16' = '16:9'
  ): Promise<void> {
    exportingReplayId = rowId;
    exportProgress = 0;
    loadError = null;
    statusMessage =
      aspect === '9:16'
        ? 'Renderizando clip vertical 9:16 (TikTok / Reels / Shorts)...'
        : 'Renderizando video WebM con HUD 16:9...';
    try {
      const result = await exportReplayToWebm(
        replay,
        (pct) => {
          exportProgress = pct;
        },
        { followRecorder: aspect === '16:9', aspect }
      );
      triggerWebmDownload(result);
      statusMessage = `Video listo: ${result.filename}`;
      setTimeout(() => {
        if (statusMessage?.startsWith('Video listo:')) {
          statusMessage = null;
        }
      }, 4000);
    } catch (err: unknown) {
      loadError = err instanceof Error ? err.message : 'No se pudo exportar el video WebM.';
      statusMessage = null;
    } finally {
      exportingReplayId = null;
      exportProgress = 0;
    }
  }

  async function handleExportCloudVideo(item: UserReplayRow): Promise<void> {
    if (isActionLoading || exportingReplayId) return;
    soundFX.playUIClick();
    exportingReplayId = item.id;
    exportProgress = 0;
    loadError = null;
    statusMessage = `Descargando "${item.name}" para exportar a video...`;
    try {
      const replay = await userProfile.downloadUserReplay(item.storage_path);
      await runWebmExport(replay, item.id);
    } catch (err: unknown) {
      loadError = err instanceof Error ? err.message : 'Error preparando exportación a video.';
      statusMessage = null;
      exportingReplayId = null;
      exportProgress = 0;
    }
  }

  function startRenaming(item: UserReplayRow): void {
    soundFX.playUIClick();
    confirmDeleteId = null;
    renamingReplayId = item.id;
    renamingNameValue = item.name;
  }

  async function confirmRename(id: string): Promise<void> {
    soundFX.playUIClick();
    const clean = renamingNameValue.trim();
    if (!clean) return;
    isActionLoading = true;
    loadError = null;
    try {
      await userProfile.renameUserReplay(id, clean);
      renamingReplayId = null;
    } catch (err: unknown) {
      loadError = err instanceof Error ? err.message : 'Error al renombrar la repetición.';
    } finally {
      isActionLoading = false;
    }
  }

  function cancelRename(): void {
    renamingReplayId = null;
  }

  function requestDelete(id: string): void {
    soundFX.playUIClick();
    renamingReplayId = null;
    confirmDeleteId = id;
  }

  async function confirmDelete(item: UserReplayRow): Promise<void> {
    soundFX.playUIClick();
    isActionLoading = true;
    loadError = null;
    try {
      await userProfile.deleteUserReplay(item.id, item.storage_path);
      confirmDeleteId = null;
    } catch (err: unknown) {
      loadError = err instanceof Error ? err.message : 'Error al eliminar la repetición.';
    } finally {
      isActionLoading = false;
    }
  }

  $effect(() => {
    const canvas = replayCanvas;
    const stageEl = stageWrapEl;
    const replay = activeReplay;
    if (viewMode !== 'player' || !canvas || !stageEl || !replay || replay.frames.length === 0)
      return;

    return untrack(() => {
      const v3 = replay.magic === 'LXR3' ? (replay as LxrReplayV3) : null;
      const v2 = replay.magic === 'LXR2' ? (replay as LxrReplayV2) : null;
      const camMeta = v3 ?? v2;
      const stadium = createStadium((replay.stadiumId || 'mediano') as StadiumId);
      const playerInfos = buildReplayPlayerInfos(replay);
      const renderer = new GameRenderer(canvas, {
        stadium,
        playerInfos,
        theme: v3?.theme === 'light' ? 'light' : 'dark'
      } as ConstructorParameters<typeof GameRenderer>[1]);

      applyReplayRendererConfig(renderer, replay, currentTimeSec);

      const recordedZoom = camMeta?.cameraZoom ?? 1;
      const recordedW = camMeta?.viewportWidth ?? REPLAY_STAGE_WIDTH;
      const recordedH = camMeta?.viewportHeight ?? REPLAY_STAGE_HEIGHT;
      const followId = camMeta?.recordingPlayerId ?? null;
      let lastKitSig = JSON.stringify(getActiveReplayKitsAtTime(replay, currentTimeSec));

      renderer.minimapEnabled = false;
      let effectiveZoom = computeReplayEffectiveZoom(
        recordedZoom,
        recordedW,
        recordedH,
        stageWidth,
        stageHeight
      );

      const syncSize = () => {
        const rect = stageEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          stageWidth = Math.round(rect.width);
          stageHeight = Math.round(rect.height);
          renderer.resize(stageWidth, stageHeight);
          renderer.minimapEnabled = false;
          effectiveZoom = computeReplayEffectiveZoom(
            recordedZoom,
            recordedW,
            recordedH,
            stageWidth,
            stageHeight
          );
        }
      };

      syncSize();
      window.addEventListener('resize', syncSize);
      const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
      observer?.observe(stageEl);

      let lastFrameTime = performance.now();
      let rafId = 0;
      let prevTickTimeSec = -1;
      const firedExplosionKeys = new Set<string>();
      const replayEmotesMap = new Map<number, { emoji: string; progress: number }>();
      const replayEmoteLatestT = new Map<number, number>();
      const initialDiscRenderer = (
        renderer as unknown as { discRenderer?: Record<string, unknown> }
      ).discRenderer;
      const fallbackBallRadius =
        typeof initialDiscRenderer?.ballRadius === 'number' && initialDiscRenderer.ballRadius > 0
          ? initialDiscRenderer.ballRadius
          : undefined;
      const fallbackPlayerRadius =
        typeof initialDiscRenderer?.playerRadius === 'number' &&
        initialDiscRenderer.playerRadius > 0
          ? initialDiscRenderer.playerRadius
          : undefined;

      const applyDiscRadii = (
        snap: GameStateSnapshot,
        ballR: number | undefined,
        playerR: number | undefined
      ): GameStateSnapshot => {
        if (ballR === undefined && playerR === undefined) {
          return snap.phase === undefined ? { ...snap, phase: 2 } : snap;
        }
        return {
          ...snap,
          phase: snap.phase ?? 2,
          discs: snap.discs.map((d) => {
            const isBall = d.team === 0 || (d.id === 0 && d.team !== 1 && d.team !== 2);
            const r = isBall ? ballR : playerR;
            return r !== undefined ? { ...d, radius: r } : d;
          })
        };
      };

      const syncReplayEmotesAndModifiers = (f0Snapshot: GameStateSnapshot, tSec: number) => {
        const timelineState = deriveReplayHudTimelineState(
          replay,
          { t: tSec, snapshot: f0Snapshot },
          tSec
        ) as unknown as Record<string, unknown> | undefined;

        // 1. Sync active emotes for pitch bubble rendering during replay playback
        replayEmotesMap.clear();
        replayEmoteLatestT.clear();
        const tlEmotes = timelineState?.activeEmotes;
        if (tlEmotes instanceof Map && tlEmotes.size > 0) {
          for (const [pid, info] of tlEmotes.entries()) {
            if (info && typeof info.emoji === 'string') {
              replayEmotesMap.set(Number(pid), {
                emoji: info.emoji,
                progress: typeof info.progress === 'number' ? info.progress : 0
              });
            }
          }
        } else if (Array.isArray(tlEmotes) && tlEmotes.length > 0) {
          for (const item of tlEmotes) {
            if (item && typeof item.playerId === 'number' && typeof item.emoji === 'string') {
              replayEmotesMap.set(item.playerId, {
                emoji: item.emoji,
                progress: typeof item.progress === 'number' ? item.progress : 0
              });
            }
          }
        } else if (v3?.hudEvents?.length) {
          for (const ev of v3.hudEvents) {
            if (ev.type !== 'emote' || ev.t > tSec) continue;
            const durSec = Math.max(0.1, (ev.payload.durationMs ?? 2200) / 1000);
            const elapsed = tSec - ev.t;
            if (
              elapsed >= 0 &&
              elapsed <= durSec &&
              ev.t >= (replayEmoteLatestT.get(ev.payload.playerId) ?? -1)
            ) {
              replayEmoteLatestT.set(ev.payload.playerId, ev.t);
              replayEmotesMap.set(ev.payload.playerId, {
                emoji: ev.payload.emoji,
                progress: Math.max(0, Math.min(1, elapsed / durSec))
              });
            }
          }
        }

        // 2. Resolve ballRadius & playerRadius (initial metadata + modifiers_updated timeline events)
        let ballRadius: number | undefined =
          v3?.meta?.ballRadius ?? v3?.modifiers?.ballRadius ?? v3?.ballRadius;
        let playerRadius: number | undefined =
          v3?.meta?.playerRadius ?? v3?.modifiers?.playerRadius ?? v3?.playerRadius;

        if (v3?.hudEvents?.length) {
          let latestModT = -1;
          for (const ev of v3.hudEvents) {
            if (ev.type !== 'modifiers_updated' || ev.t > tSec || ev.t < latestModT) continue;
            latestModT = ev.t;
            if (typeof ev.payload.ballRadius === 'number' && ev.payload.ballRadius > 0) {
              ballRadius = ev.payload.ballRadius;
            }
            if (typeof ev.payload.playerRadius === 'number' && ev.payload.playerRadius > 0) {
              playerRadius = ev.payload.playerRadius;
            }
          }
        }

        if (
          typeof timelineState?.ballRadius === 'number' &&
          Number.isFinite(timelineState.ballRadius) &&
          timelineState.ballRadius > 0
        ) {
          ballRadius = timelineState.ballRadius;
        }
        if (
          typeof timelineState?.playerRadius === 'number' &&
          Number.isFinite(timelineState.playerRadius) &&
          timelineState.playerRadius > 0
        ) {
          playerRadius = timelineState.playerRadius;
        }

        const discRenderer = (renderer as unknown as { discRenderer?: Record<string, unknown> })
          .discRenderer;
        if (discRenderer) {
          if (discRenderer.replayEmotes instanceof Map) {
            discRenderer.replayEmotes.clear();
            for (const [pid, info] of replayEmotesMap.entries()) {
              discRenderer.replayEmotes.set(pid, info);
            }
          } else {
            discRenderer.replayEmotes = replayEmotesMap;
          }
          if (ballRadius !== undefined) {
            discRenderer.ballRadius = ballRadius;
          } else if (fallbackBallRadius !== undefined) {
            discRenderer.ballRadius = fallbackBallRadius;
          }
          if (playerRadius !== undefined) {
            discRenderer.playerRadius = playerRadius;
          } else if (fallbackPlayerRadius !== undefined) {
            discRenderer.playerRadius = fallbackPlayerRadius;
          }
        }

        return { ballRadius, playerRadius };
      };

      const tickLoop = (now: number) => {
        const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
        lastFrameTime = now;

        if (isPlaying && totalDuration > 0) {
          const nextT = currentTimeSec + dt * playbackSpeed;
          if (nextT >= totalDuration) {
            currentTimeSec = totalDuration;
            isPlaying = false;
          } else {
            currentTimeSec = nextT;
          }
        }

        const activeKits = getActiveReplayKitsAtTime(replay, currentTimeSec);
        const kitSig = JSON.stringify(activeKits);
        if (kitSig !== lastKitSig) {
          lastKitSig = kitSig;
          applyReplayRendererKits(renderer, replay, activeKits);
        }

        const { f0, f1, alpha } = sampleReplayFrame(replay.frames, currentTimeSec);
        currentFrameSnapshot = f0.snapshot;

        if (currentTimeSec + 0.05 < prevTickTimeSec) {
          firedExplosionKeys.clear();
        }
        prevTickTimeSec = currentTimeSec;

        if (v3?.hudEvents?.length) {
          for (let idx = 0; idx < v3.hudEvents.length; idx++) {
            const ev = v3.hudEvents[idx]!;
            if (ev.type !== 'goal_explosion') continue;
            const key = `${idx}:${ev.t}`;
            if (
              ev.t <= currentTimeSec &&
              currentTimeSec - ev.t <= 0.35 &&
              !firedExplosionKeys.has(key)
            ) {
              firedExplosionKeys.add(key);
              renderer.triggerGoalExplosion(
                ev.payload.x,
                ev.payload.y,
                ev.payload.skinId || 'explosion_cyber_wave',
                ev.payload.scorerPlayerId ?? undefined,
                followRecorder && followId != null ? followId : undefined
              );
            }
          }
        } else if (Array.isArray(replay.goals) && replay.goals.length > 0) {
          const ball = f0.snapshot.discs.find((d) => d.team === 0 || d.id === 0);
          if (ball) {
            for (let gIdx = 0; gIdx < replay.goals.length; gIdx++) {
              const g = replay.goals[gIdx]!;
              const key = `legacy:${gIdx}:${g.t}`;
              if (
                g.t <= currentTimeSec &&
                currentTimeSec - g.t <= 0.35 &&
                !firedExplosionKeys.has(key)
              ) {
                firedExplosionKeys.add(key);
                renderer.triggerGoalExplosion(
                  ball.x,
                  ball.y,
                  'explosion_cyber_wave',
                  undefined,
                  undefined
                );
              }
            }
          }
        }

        const { ballRadius, playerRadius } = syncReplayEmotesAndModifiers(
          f0.snapshot,
          currentTimeSec
        );
        const renderF0 = applyDiscRadii(f0.snapshot, ballRadius, playerRadius);
        const renderF1 = applyDiscRadii(f1.snapshot, ballRadius, playerRadius);

        const useRecorderCam = followRecorder && followId != null;
        renderer.focusBallOnly = !useRecorderCam;
        renderer.camera.setZoom(effectiveZoom);
        renderer.scale = effectiveZoom;
        renderer.render(renderF0, renderF1, alpha, useRecorderCam ? followId! : undefined);

        rafId = requestAnimationFrame(tickLoop);
      };

      rafId = requestAnimationFrame(tickLoop);

      return () => {
        cancelAnimationFrame(rafId);
        observer?.disconnect();
        window.removeEventListener('resize', syncSize);
        renderer.destroy();
      };
    });
  });
</script>

<svelte:window onkeydown={handleWindowKeyDown} />

<div
  class="modal-backdrop"
  role="dialog"
  aria-modal="true"
  aria-label="Visor de Repeticiones en la Nube"
>
  <div class="replay-shell">
    <header class="replay-header">
      <div class="header-left">
        {#if activeViewMode === 'player' && !publicMode}
          <button
            type="button"
            class="cyber-btn ghost"
            onclick={handleBackToList}
            title="Volver a la lista"
            aria-label="Volver a la lista"
          >
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polyline points="15 18 9 12 15 6"></polyline>
            </svg>
            <span>Volver</span>
          </button>
        {/if}
        <div class="header-title">
          <svg
            class="icon-cyan"
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
          <div>
            <h2>
              {activeViewMode === 'list'
                ? 'MIS REPETICIONES EN LA NUBE'
                : publicReplayMeta?.name || activeReplay?.roomName || 'REPRODUCTOR 16:9'}
            </h2>
            <p class="subtitle">
              {#if activeViewMode === 'list'}
                Grabaciones guardadas automáticamente en tu cuenta (GZIP Lossless)
              {:else if activeReplay}
                Estadio {(publicReplayMeta?.stadiumId || activeReplay.stadiumId).toUpperCase()} · {publicReplayMeta?.redScore ??
                  activeReplay.redScore} - {publicReplayMeta?.blueScore ?? activeReplay.blueScore}
                {#if activeCamMeta?.recordingPlayerName}
                  · Cámara: {activeCamMeta.recordingPlayerName}
                {/if}
              {/if}
            </p>
          </div>
        </div>
      </div>

      <div class="header-actions">
        {#if activeViewMode === 'player' && activeReplay}
          {#if canFollowRecorder}
            <button
              type="button"
              class="cyber-btn"
              class:active-cam={followRecorder}
              title={followRecorder
                ? `Siguiendo a ${activeCamMeta?.recordingPlayerName || 'Jugador'}`
                : 'Siguiendo al Balón'}
              onclick={() => {
                soundFX.playUIClick();
                followRecorder = !followRecorder;
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M23 7l-7 5 7 5V7z"></path>
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>
              </svg>
              <span
                >{followRecorder ? activeCamMeta?.recordingPlayerName || 'Jugador' : 'Balón'}</span
              >
            </button>
          {/if}

          {#if effectiveCloudReplayId}
            <ReplayShareControls
              replayId={effectiveCloudReplayId}
              isPublic={publicMode ||
                Boolean(
                  userProfile.userReplays.find((r) => r.id === effectiveCloudReplayId)?.is_public
                )}
              {publicMode}
              variant="header"
              onStatus={(msg) => (statusMessage = msg)}
              onError={(msg) => (loadError = msg)}
            />
          {/if}
          {#if publicMode}
            <button
              type="button"
              class="cyber-btn accent"
              data-testid="btn-public-player-play-now"
              onclick={() => {
                soundFX.playUIClick();
                onPlayGame?.();
              }}><span>Jugar LegacyX-GO</span></button
            >
          {/if}

          <button
            type="button"
            class="cyber-btn accent"
            disabled={Boolean(exportingReplayId)}
            title="Exportar video .webm 16:9"
            onclick={() => runWebmExport(activeReplay, 'player-export', '16:9')}
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            <span>
              {exportingReplayId === 'player-export' ? `${exportProgress}%` : 'Video .webm'}
            </span>
          </button>

          <button
            type="button"
            class="cyber-btn accent"
            disabled={Boolean(exportingReplayId)}
            title="Exportar clip vertical 9:16 para TikTok / Reels / Shorts"
            data-testid="btn-export-9x16"
            onclick={() => runWebmExport(activeReplay, 'player-export-9x16', '9:16')}
          >
            <span>
              {exportingReplayId === 'player-export-9x16' ? `${exportProgress}%` : '9:16 Shorts'}
            </span>
          </button>
        {:else if activeViewMode === 'list' && userProfile.isAuthenticated}
          <button
            type="button"
            class="icon-action refresh"
            class:spinning={userProfile.isLoadingReplays}
            disabled={userProfile.isLoadingReplays}
            title="Actualizar lista"
            aria-label="Actualizar lista"
            onclick={() => {
              soundFX.playUIClick();
              void userProfile.fetchUserReplays();
            }}
          >
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              stroke-width="2.1"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polyline points="23 4 23 10 17 10"></polyline>
              <polyline points="1 20 1 14 7 14"></polyline>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
            </svg>
          </button>
        {/if}

        {#if !publicMode}
          <button type="button" class="close-btn" onclick={closeModal} aria-label="Cerrar">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
            >
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        {/if}
      </div>
    </header>

    {#if loadError}
      <div class="banner error-banner">{loadError}</div>
    {/if}
    {#if userProfile.authError}
      <div class="banner error-banner">{userProfile.authError}</div>
    {/if}
    {#if statusMessage}
      <div class="banner info-banner">
        <span>{statusMessage}</span>
        {#if exportingReplayId}
          <div class="export-progress-track">
            <div class="export-progress-fill" style:width="{exportProgress}%"></div>
          </div>
        {/if}
      </div>
    {/if}

    {#if activeViewMode === 'list'}
      <div class="cloud-replays-container">
        {#if !userProfile.isAuthenticated}
          <ReplayAuthGate
            onLocalFilePicked={handleLocalReplayFilePicked}
            onGoToGatekeeper={goToGatekeeper}
          />
        {:else}
          <div class="quota-bar" class:quota-alert={userProfile.userReplays.length >= 9}>
            <div class="quota-info">
              <span class="quota-label">CUOTA EN LA NUBE:</span>
              <span class="quota-num">{userProfile.userReplays.length} / 10</span>
              <span class="quota-type">LXR2 · GZIP</span>
            </div>
            {#if userProfile.userReplays.length >= 9}
              <div class="quota-warn-text">
                Casi lleno ({userProfile.userReplays.length}/10): al grabar otra partida se rotará
                la más antigua.
              </div>
            {/if}
          </div>

          {#if userProfile.isLoadingReplays}
            <div class="cloud-loading">
              <span class="spinner"></span>
              <span>Cargando repeticiones guardadas...</span>
            </div>
          {:else if userProfile.userReplays.length === 0}
            <ReplayAuthGate mode="empty" />
          {:else}
            <div class="replays-table-wrap custom-scrollbar">
              <table class="replays-table">
                <thead>
                  <tr>
                    <th>NOMBRE</th>
                    <th>MARCADOR</th>
                    <th>ESTADIO</th>
                    <th>DURACIÓN</th>
                    <th>PESO</th>
                    <th>FECHA</th>
                    <th class="th-actions">ACCIONES</th>
                  </tr>
                </thead>
                <tbody>
                  {#each userProfile.userReplays as replay (replay.id)}
                    <tr>
                      <td class="td-name">
                        {#if renamingReplayId === replay.id}
                          <div class="rename-inline">
                            <input
                              type="text"
                              bind:value={renamingNameValue}
                              maxlength="60"
                              class="rename-input"
                              onkeydown={(e) => {
                                if (e.key === 'Enter') void confirmRename(replay.id);
                                if (e.key === 'Escape') cancelRename();
                              }}
                            />
                            <button
                              type="button"
                              class="icon-action confirm-save"
                              title="Guardar nombre"
                              aria-label="Guardar nombre"
                              disabled={isActionLoading}
                              onclick={() => confirmRename(replay.id)}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2.4"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              >
                                <polyline points="20 6 9 17 4 12"></polyline>
                              </svg>
                            </button>
                            <button
                              type="button"
                              class="icon-action ghost"
                              title="Cancelar"
                              aria-label="Cancelar"
                              onclick={cancelRename}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2.4"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              >
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          </div>
                        {:else}
                          <div class="name-display">
                            <span class="bold text-light">{replay.name}</span>
                            <button
                              type="button"
                              class="icon-action rename"
                              title="Renombrar"
                              aria-label="Renombrar"
                              disabled={isActionLoading || Boolean(exportingReplayId)}
                              onclick={() => startRenaming(replay)}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                width="13"
                                height="13"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              >
                                <path d="M12 20h9"></path>
                                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"
                                ></path>
                              </svg>
                            </button>
                          </div>
                        {/if}
                      </td>
                      <td class="td-score">
                        <span class="tag-red-mini">{replay.red_acronym}</span>
                        <span class="score-num">{replay.red_score}</span>
                        <span class="score-sep">-</span>
                        <span class="score-num">{replay.blue_score}</span>
                        <span class="tag-blue-mini">{replay.blue_acronym}</span>
                      </td>
                      <td class="td-stadium">{replay.stadium_id.toUpperCase()}</td>
                      <td class="td-duration">{formatSec(replay.duration_seconds)}</td>
                      <td class="td-size">{(replay.file_size_bytes / 1024).toFixed(1)} KB</td>
                      <td class="td-date"
                        >{i18nState.formatDateTime(replay.created_at, { dateStyle: 'short' })}</td
                      >
                      <td class="td-actions">
                        {#if confirmDeleteId === replay.id}
                          <div class="delete-confirm-inline">
                            <span class="confirm-label">¿Eliminar?</span>
                            <button
                              type="button"
                              class="icon-action danger"
                              title="Confirmar eliminación"
                              aria-label="Confirmar eliminación"
                              disabled={isActionLoading}
                              onclick={() => confirmDelete(replay)}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2.5"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              >
                                <polyline points="20 6 9 17 4 12"></polyline>
                              </svg>
                            </button>
                            <button
                              type="button"
                              class="icon-action ghost"
                              title="Cancelar eliminación"
                              aria-label="Cancelar eliminación"
                              disabled={isActionLoading}
                              onclick={() => {
                                confirmDeleteId = null;
                              }}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2.5"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              >
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          </div>
                        {:else}
                          <div class="action-icon-group">
                            <button
                              type="button"
                              class="icon-action play"
                              title="Reproducir repetición"
                              aria-label="Reproducir repetición"
                              disabled={isActionLoading || Boolean(exportingReplayId)}
                              onclick={() => handleWatchCloudReplay(replay)}
                            >
                              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                                <polygon points="6 4 20 12 6 20 6 4"></polygon>
                              </svg>
                            </button>
                            <ReplayShareControls
                              replayId={replay.id}
                              replayName={replay.name}
                              isPublic={Boolean(replay.is_public)}
                              disabled={isActionLoading || Boolean(exportingReplayId)}
                              variant="icon"
                              onStatus={(msg) => (statusMessage = msg)}
                              onError={(msg) => (loadError = msg)}
                            />
                            <button
                              type="button"
                              class="icon-action video"
                              class:exporting={exportingReplayId === replay.id}
                              title={exportingReplayId === replay.id
                                ? `Exportando ${exportProgress}%`
                                : 'Exportar video .webm'}
                              aria-label={exportingReplayId === replay.id
                                ? `Exportando ${exportProgress}%`
                                : 'Exportar video .webm'}
                              disabled={isActionLoading || Boolean(exportingReplayId)}
                              onclick={() => handleExportCloudVideo(replay)}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              >
                                <rect x="2" y="4" width="20" height="16" rx="2.5"></rect>
                                <path d="M12 8v6"></path>
                                <polyline points="9.5 11.5 12 14 14.5 11.5"></polyline>
                              </svg>
                              {#if exportingReplayId === replay.id}
                                <span class="export-pct-pill">{exportProgress}%</span>
                              {/if}
                            </button>
                            <button
                              type="button"
                              class="icon-action danger"
                              title="Eliminar repetición"
                              aria-label="Eliminar repetición"
                              disabled={isActionLoading || Boolean(exportingReplayId)}
                              onclick={() => requestDelete(replay.id)}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              >
                                <polyline points="3 6 5 6 21 6"></polyline>
                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                                <path d="M10 11v6"></path>
                                <path d="M14 11v6"></path>
                                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
                              </svg>
                            </button>
                          </div>
                        {/if}
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        {/if}
      </div>
    {:else}
      <!-- REPRODUCTOR 16:9 CON HUD PROPORCIONAL -->
      <div class="player-viewport">
        {#if activeReplay && activeReplay.frames.length > 0}
          <div class="stage-16-9" bind:this={stageWrapEl}>
            <canvas bind:this={replayCanvas} class="replay-canvas"></canvas>

            <!-- Capa HUD proporcional 1280x720 escalada -->
            <div class="hud-logical-layer" style:transform="scale({hudScale})">
              <!-- Room Card Top-Left (.is-ranked yellow on Ranked) -->
              <div class="hud-room-card" class:is-ranked={hudRoomType === 'ranked'}>
                <span class="room-dot"></span>
                <span class="room-label">{activeReplay.roomName}</span>
                {#if hudRoomType === 'ranked'}
                  <span class="room-ranked-pill">RANKED</span>
                {/if}
              </div>

              <!-- Scoreboard Top-Center (<MatchScoreboard /> + 30s warning + Golden Goal metallic ball SVG) -->
              <div class="hud-scoreboard-wrap" class:warning-pulse={hudIsWarning}>
                <MatchScoreboard
                  design={hudScoreboardDesign}
                  redScore={hudRedScore}
                  blueScore={hudBlueScore}
                  clockText={formatHudClock(hudMatchTimer)}
                  redKit={hudRedKit}
                  blueKit={hudBlueKit}
                  isWarning30s={hudIsWarning}
                  isGoldenGoal={false}
                />

                {#if hudIsGoldenGoal}
                  <svg
                    class="replay-golden-goal-ball"
                    viewBox="0 0 28 28"
                    role="img"
                    aria-label="Balón dorado"
                  >
                    <defs>
                      <radialGradient
                        id="replay-gold-ball-grad"
                        cx="35%"
                        cy="32%"
                        r="72%"
                        fx="33%"
                        fy="30%"
                      >
                        <stop offset="0%" stop-color="#FEF9C3"></stop>
                        <stop offset="30%" stop-color="#FACC15"></stop>
                        <stop offset="65%" stop-color="#CA8A04"></stop>
                        <stop offset="100%" stop-color="#713F12"></stop>
                      </radialGradient>
                      <clipPath id="replay-gold-ball-clip">
                        <circle cx="14" cy="14" r="11.5"></circle>
                      </clipPath>
                    </defs>
                    <circle
                      cx="14"
                      cy="14"
                      r="12"
                      fill="url(#replay-gold-ball-grad)"
                      stroke="#854D0E"
                      stroke-width="1"
                    ></circle>
                    <g clip-path="url(#replay-gold-ball-clip)">
                      <path
                        d="M14 9.8 L14 4.2 M18 12.7 L23.2 10.9 M16.5 17.4 L19.6 22 M11.5 17.4 L8.4 22 M10 12.7 L4.8 10.9"
                        stroke="#854D0E"
                        stroke-width="0.95"
                        stroke-linecap="round"
                        fill="none"
                      ></path>
                      <polygon points="14,9.8 18,12.7 16.5,17.4 11.5,17.4 10,12.7" fill="#451A03"
                      ></polygon>
                      <polygon points="11.4,2.2 16.6,2.2 14,5.2" fill="#451A03"></polygon>
                      <polygon points="24.5,8.4 25.5,13.6 22,11.1" fill="#451A03"></polygon>
                      <polygon points="22.1,20.8 18.6,24.8 19.2,20.8" fill="#451A03"></polygon>
                      <polygon points="5.9,20.8 9.4,24.8 8.8,20.8" fill="#451A03"></polygon>
                      <polygon points="3.5,8.4 2.5,13.6 6,11.1" fill="#451A03"></polygon>
                    </g>
                    <circle cx="10.4" cy="8.8" r="1.7" fill="#FEF9C3" opacity="0.45"></circle>
                  </svg>
                {/if}
              </div>

              <!-- Top-Right HUD Capsule Mirror -->
              {#if hudShowExtended}
                <div class="hud-top-right-card" aria-hidden="true">
                  <span class="hud-icon-pill">
                    <svg
                      viewBox="0 0 24 24"
                      width="13"
                      height="13"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <polygon points="5 3 19 12 5 21 5 3"></polygon>
                    </svg>
                  </span>
                  <span class="hud-rec-pill">
                    <span class="rec-dot"></span>
                    <span>REC</span>
                  </span>
                  <span class="hud-icon-pill">
                    <svg
                      viewBox="0 0 24 24"
                      width="13"
                      height="13"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                    </svg>
                  </span>
                  <span class="hud-icon-pill">
                    <svg
                      viewBox="0 0 24 24"
                      width="13"
                      height="13"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <line x1="3" y1="6" x2="21" y2="6"></line>
                      <line x1="3" y1="12" x2="21" y2="12"></line>
                      <line x1="3" y1="18" x2="21" y2="18"></line>
                    </svg>
                  </span>
                  <span class="hud-icon-pill">
                    <svg
                      viewBox="0 0 24 24"
                      width="13"
                      height="13"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <circle cx="12" cy="12" r="3"></circle>
                      <path
                        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                      ></path>
                    </svg>
                  </span>
                </div>
              {/if}

              <!-- Sliding Score Event Cards -->
              {#if hudSlidingEvents.length > 0}
                <div class="hud-sliding-event-container" role="status" aria-live="polite">
                  {#each hudSlidingEvents as ev (`${ev.t}-${ev.kind}-${ev.playerName}`)}
                    <div class="hud-sliding-event-card" style="--event-color: {ev.accentColor};">
                      <span class="event-badge">{ev.label || ev.kind}</span>
                      <span class="event-points">{ev.pointsText}</span>
                    </div>
                  {/each}
                </div>
              {/if}

              <!-- Center Banners -->
              {#if activeBanner && activeBanner.kind !== 'NONE'}
                <div class="hud-center-banner kind-{activeBanner.kind.toLowerCase()}">
                  {#if activeBanner.kind === 'GOAL_REPLAY'}
                    <div class="goal-replay-pill">
                      <span class="goal-replay-dot"></span>
                      <span>{activeBanner.label || 'REPETICIÓN DEL GOL'}</span>
                    </div>
                  {:else if activeBanner.kind === 'COUNTDOWN'}
                    <div class="banner-card countdown">
                      <span class="countdown-num">
                        {activeBanner.count && activeBanner.count > 0
                          ? activeBanner.count
                          : activeBanner.label || '¡YA!'}
                      </span>
                    </div>
                  {:else if activeBanner.kind === 'PAUSED'}
                    <div class="banner-card paused">
                      <span
                        >{activeBanner.isResume
                          ? 'REANUDANDO'
                          : activeBanner.label || 'PARTIDO EN PAUSA'}</span
                      >
                    </div>
                  {:else if activeBanner.kind === 'VS'}
                    <div class="banner-card vs vs-rich">
                      <KitPatternBadge
                        kit={hudRedKit}
                        label={redAcronym}
                        fallbackColor={redColor}
                      />
                      <span class="vs-label">{activeBanner.label || 'VS'}</span>
                      <KitPatternBadge
                        kit={hudBlueKit}
                        label={blueAcronym}
                        fallbackColor={blueColor}
                      />
                    </div>
                  {:else if activeBanner.kind === 'GOAL'}
                    <div
                      class="banner-card goal"
                      class:red={activeBanner.scoringTeam === 'red'}
                      class:blue={activeBanner.scoringTeam === 'blue'}
                    >
                      <div class="goal-title-row">
                        <KitPatternBadge
                          kit={activeBanner.scoringTeam === 'blue' ? hudBlueKit : hudRedKit}
                          label={activeBanner.scoringTeam === 'blue' ? blueAcronym : redAcronym}
                          compact={true}
                          fallbackColor={activeBanner.scoringTeam === 'blue' ? blueColor : redColor}
                        />
                        <div class="goal-heading">
                          {activeBanner.isOwnGoal ? '¡AUTOGOL!' : '¡GOOOL!'}
                        </div>
                      </div>
                      <div class="goal-scorer">
                        {activeBanner.scorerName || 'Jugador'}
                        {#if activeBanner.assisterName}
                          <span class="goal-assist">(Asist: {activeBanner.assisterName})</span>
                        {/if}
                      </div>
                      {#if typeof activeBanner.speedKmh === 'number' && activeBanner.speedKmh > 0}
                        <div class="goal-telemetry">
                          <span class="tele-chip speed"
                            >{Math.round(activeBanner.speedKmh)} km/h</span
                          >
                        </div>
                      {/if}
                    </div>
                  {:else if activeBanner.kind === 'VICTORY'}
                    <div class="banner-card victory">
                      <div class="victory-title">
                        {activeBanner.winner === 'draw'
                          ? 'EMPATE FINAL'
                          : activeBanner.winner === 'red'
                            ? `VICTORIA ${redAcronym}`
                            : `VICTORIA ${blueAcronym}`}
                      </div>
                      <div class="victory-score">
                        {activeBanner.redScore ?? hudRedScore} - {activeBanner.blueScore ??
                          hudBlueScore}
                      </div>
                    </div>
                  {/if}
                </div>
              {/if}

              <!-- Open Menu / Post-Match Stats Timeline Overlay -->
              {#if hudOverlayView === 'STATS'}
                <div class="hud-ui-overlay-panel stats">
                  <div class="ui-panel-title">ESTADÍSTICAS DEL PARTIDO</div>
                  <div class="ui-panel-teams">
                    <KitPatternBadge
                      kit={hudRedKit}
                      label={`${redAcronym} ${hudRedScore}`}
                      fallbackColor={redColor}
                    />
                    <KitPatternBadge
                      kit={hudBlueKit}
                      label={`${hudBlueScore} ${blueAcronym}`}
                      fallbackColor={blueColor}
                    />
                  </div>
                  {#if typeof hudUiOverlay.postMatchStats?.mvpName === 'string'}
                    <div class="ui-mvp-badge">MVP: {hudUiOverlay.postMatchStats.mvpName}</div>
                  {/if}
                  {#if hudStatsPlayers.length > 0}
                    <div class="ui-stats-rows">
                      {#each hudStatsPlayers as row, idx (`${row.nickname}-${idx}`)}
                        <div class="ui-stat-row">
                          <span class="stat-name" class:blue={row.team === 'blue'}
                            >{String(row.nickname || 'Jugador')}</span
                          >
                          <span class="stat-vals"
                            >G:{Number(row.goals ?? 0)} · A:{Number(row.assists ?? 0)} · {Number(
                              row.points ?? row.score ?? 0
                            )} pts</span
                          >
                        </div>
                      {/each}
                    </div>
                  {/if}
                </div>
              {:else if hudOverlayView === 'MENU'}
                <div class="hud-ui-overlay-panel menu">
                  <div class="ui-panel-title">MENÚ DE SALA</div>
                  <div class="ui-panel-teams">
                    <KitPatternBadge
                      kit={hudRedKit}
                      label={`${redAcronym} (${hudRedScore})`}
                      fallbackColor={redColor}
                    />
                    <KitPatternBadge
                      kit={hudBlueKit}
                      label={`${blueAcronym} (${hudBlueScore})`}
                      fallbackColor={blueColor}
                    />
                  </div>
                  <div class="ui-menu-status">
                    {hudUiOverlay.isPaused ? 'Partido en pausa' : activeReplay.roomName}
                  </div>
                </div>
              {/if}

              <!-- Bottom-Left Telemetry Corner (Ping / FPS) -->
              {#if hudShowExtended}
                <div class="hud-telemetry-corner">
                  <span class="tel-dot"></span>
                  <span class="tel-lbl">Ping:</span>
                  <span
                    class="tel-val"
                    class:good={hudTelemetry.pingMs <= 65}
                    class:warn={hudTelemetry.pingMs > 65 && hudTelemetry.pingMs <= 130}
                    class:bad={hudTelemetry.pingMs > 130}>{hudTelemetry.pingMs} ms</span
                  >
                  <span class="tel-sep">|</span>
                  <span class="tel-lbl">FPS:</span>
                  <span class="tel-fps">{hudTelemetry.fps}</span>
                </div>
              {/if}

              <!-- Chat Bottom-Left (respecting recorded chatOpacity) -->
              {#if visibleChat.length > 0}
                <div
                  class="hud-chat-overlay"
                  class:above-telemetry={hudShowExtended}
                  style:opacity={hudChatOpacity}
                >
                  {#each visibleChat as msg, i (`${msg.t}-${i}-${msg.text}`)}
                    <div class="hud-chat-line kind-{msg.kind}">
                      {#if msg.sender}
                        <span
                          class="chat-sender"
                          class:red={msg.senderTeam === 'RED'}
                          class:blue={msg.senderTeam === 'BLUE'}
                        >
                          {msg.sender}:
                        </span>
                      {/if}
                      <span class="chat-body">{msg.text}</span>
                    </div>
                  {/each}
                </div>
              {/if}
            </div>
          </div>

          <footer class="controls-bar">
            <button
              type="button"
              class="play-btn"
              onclick={togglePlay}
              aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
            >
              {#if isPlaying}
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16"></rect>
                  <rect x="14" y="4" width="4" height="16"></rect>
                </svg>
              {:else}
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                  <polygon points="5 3 19 12 5 21 5 3"></polygon>
                </svg>
              {/if}
            </button>

            <span class="time-readout"
              >{formatSec(currentTimeSec)} / {formatSec(totalDuration)}</span
            >

            <div class="timeline-wrap">
              <input
                type="range"
                min="0"
                max={totalDuration || 1}
                step="0.02"
                value={currentTimeSec}
                oninput={(e) => seekTo(Number((e.currentTarget as HTMLInputElement).value))}
                class="timeline-slider"
              />
              {#each activeReplay.goals as goal, gIdx (`${goal.t}-${gIdx}`)}
                {@const pct =
                  totalDuration > 0
                    ? Math.min(99.5, Math.max(0.5, (goal.t / totalDuration) * 100))
                    : 0}
                <button
                  type="button"
                  class="goal-marker"
                  class:red={goal.scoringTeam === 'red'}
                  class:blue={goal.scoringTeam === 'blue'}
                  style:left="{pct}%"
                  title={`Gol ${goal.scorerName} (${formatSec(goal.t)}) — ${goal.redScore}-${goal.blueScore}`}
                  onclick={() => seekTo(Math.max(0, goal.t - 1.5))}
                ></button>
              {/each}
            </div>

            <div class="speed-group" role="group" aria-label="Velocidad de reproducción">
              {#each [0.5, 1, 2] as spd}
                <button
                  type="button"
                  class="speed-chip"
                  class:active={playbackSpeed === spd}
                  onclick={() => (playbackSpeed = spd as 0.5 | 1 | 2)}
                >
                  {spd}x
                </button>
              {/each}
            </div>
          </footer>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 900;
    background: rgba(5, 8, 15, 0.9);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    pointer-events: auto;
  }

  .replay-shell {
    width: min(1240px, 100%);
    height: min(860px, 94vh);
    background: linear-gradient(160deg, #0b111e 0%, #070b14 100%);
    border: 1px solid rgba(56, 189, 248, 0.28);
    border-radius: 16px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: #e2e8f0;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
    pointer-events: auto;
  }

  .replay-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 18px;
    background: rgba(15, 23, 42, 0.85);
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
    flex-shrink: 0;
  }

  .header-left {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .header-title {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .header-title h2 {
    margin: 0;
    font-size: 0.98rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: #f8fafc;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .subtitle {
    margin: 2px 0 0;
    font-size: 0.76rem;
    color: #94a3b8;
  }

  .icon-cyan {
    color: #38bdf8;
    flex-shrink: 0;
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .cyber-btn {
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(15, 23, 42, 0.9);
    color: #e2e8f0;
    font-size: 0.78rem;
    font-weight: 700;
    padding: 8px 12px;
    border-radius: 9px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    transition:
      background 0.15s ease,
      border-color 0.15s ease;
  }

  .cyber-btn:hover:not(:disabled) {
    border-color: rgba(56, 189, 248, 0.65);
    background: rgba(30, 41, 59, 0.95);
  }

  .cyber-btn.accent {
    background: linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%);
    border-color: #38bdf8;
    color: #ffffff;
  }

  .cyber-btn.active-cam {
    border-color: #22d3ee;
    color: #67e8f9;
    background: rgba(8, 51, 68, 0.75);
  }

  .cyber-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .close-btn {
    width: 34px;
    height: 34px;
    border-radius: 9px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.8);
    color: #cbd5e1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .close-btn:hover {
    border-color: #ef4444;
    color: #fca5a5;
  }

  .banner {
    padding: 9px 18px;
    font-size: 0.8rem;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-shrink: 0;
  }

  .error-banner {
    background: rgba(127, 29, 29, 0.45);
    color: #fecaca;
    border-bottom: 1px solid rgba(248, 113, 113, 0.4);
  }

  .info-banner {
    background: rgba(12, 74, 110, 0.45);
    color: #bae6fd;
    border-bottom: 1px solid rgba(56, 189, 248, 0.35);
  }

  .export-progress-track {
    width: 180px;
    height: 6px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.9);
    overflow: hidden;
  }

  .export-progress-fill {
    height: 100%;
    background: #38bdf8;
    transition: width 0.1s linear;
  }

  .cloud-replays-container {
    flex: 1;
    min-height: 0;
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .cloud-loading {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 12px;
    padding: 32px;
    border: 1px dashed rgba(148, 163, 184, 0.24);
    border-radius: 14px;
    background: rgba(15, 23, 42, 0.45);
  }

  .quota-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.8);
    border: 1px solid rgba(148, 163, 184, 0.18);
    font-size: 0.8rem;
  }

  .quota-bar.quota-alert {
    border-color: rgba(245, 158, 11, 0.55);
    background: rgba(69, 26, 3, 0.45);
  }

  .quota-info {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .quota-label {
    color: #94a3b8;
    font-weight: 700;
  }

  .quota-num {
    color: #38bdf8;
    font-weight: 800;
  }

  .quota-type {
    color: var(--ui-text-secondary-dark, #94a3b8);
    font-size: 0.72rem;
  }

  .quota-warn-text {
    color: #fcd34d;
    font-weight: 600;
  }

  .spinner {
    width: 24px;
    height: 24px;
    border: 3px solid rgba(56, 189, 248, 0.2);
    border-top-color: #38bdf8;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .replays-table-wrap {
    flex: 1;
    min-height: 0;
    overflow: auto;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    border: 1px solid rgba(148, 163, 184, 0.16);
    border-radius: 12px;
    background: rgba(10, 15, 28, 0.75);
  }

  .replays-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.82rem;
  }

  .replays-table th {
    position: sticky;
    top: 0;
    background: #0f172a;
    color: #94a3b8;
    font-size: 0.71rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-align: left;
    padding: 11px 12px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  }

  .replays-table td {
    padding: 10px 12px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.08);
    vertical-align: middle;
  }

  .replays-table tbody tr:hover {
    background: rgba(30, 41, 59, 0.35);
  }

  .th-actions,
  .td-actions {
    text-align: right;
    white-space: nowrap;
  }

  .name-display,
  .rename-inline,
  .delete-confirm-inline {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .bold {
    font-weight: 700;
  }

  .text-light {
    color: #f8fafc;
  }

  .rename-input {
    background: #0f172a;
    border: 1px solid #38bdf8;
    color: #f8fafc;
    border-radius: 6px;
    padding: 4px 8px;
    font-size: 0.8rem;
    width: 180px;
  }

  .tag-red-mini,
  .tag-blue-mini {
    display: inline-block;
    font-size: 0.68rem;
    font-weight: 800;
    padding: 2px 6px;
    border-radius: 4px;
  }

  .tag-red-mini {
    background: rgba(239, 68, 68, 0.22);
    color: #fca5a5;
  }

  .tag-blue-mini {
    background: rgba(59, 130, 246, 0.22);
    color: #93c5fd;
  }

  .score-num {
    font-weight: 800;
    margin: 0 3px;
    color: #f8fafc;
  }

  .score-sep {
    color: var(--ui-text-secondary-dark, #94a3b8);
  }

  .action-icon-group {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
  }

  .icon-action {
    width: 31px;
    height: 31px;
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.88);
    color: #cbd5e1;
    border-radius: 8px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 0;
    transition:
      transform 0.14s ease,
      border-color 0.14s ease,
      box-shadow 0.14s ease,
      background 0.14s ease,
      color 0.14s ease;
  }

  .icon-action:hover:not(:disabled) {
    transform: translateY(-1px);
  }

  .icon-action.play {
    background: rgba(14, 165, 233, 0.16);
    border-color: rgba(56, 189, 248, 0.5);
    color: #7dd3fc;
  }

  .icon-action.play:hover:not(:disabled) {
    background: rgba(14, 165, 233, 0.28);
    border-color: #38bdf8;
    box-shadow: 0 0 12px rgba(56, 189, 248, 0.38);
    color: #e0f2fe;
  }

  .icon-action.video {
    background: rgba(16, 185, 129, 0.14);
    border-color: rgba(52, 211, 153, 0.45);
    color: #6ee7b7;
  }

  .icon-action.video.exporting {
    width: auto;
    padding: 0 9px;
  }

  .icon-action.video:hover:not(:disabled) {
    background: rgba(16, 185, 129, 0.26);
    border-color: #34d399;
    box-shadow: 0 0 12px rgba(52, 211, 153, 0.35);
    color: #d1fae5;
  }

  .export-pct-pill {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 800;
    color: #a7f3d0;
  }

  .icon-action.rename,
  .icon-action.refresh {
    width: 28px;
    height: 28px;
    color: #94a3b8;
    border-color: rgba(148, 163, 184, 0.26);
    background: rgba(15, 23, 42, 0.72);
  }

  .icon-action.refresh {
    width: 34px;
    height: 34px;
    border-radius: 9px;
  }

  .icon-action.refresh.spinning svg {
    animation: spin 0.8s linear infinite;
  }

  .icon-action.rename:hover:not(:disabled),
  .icon-action.refresh:hover:not(:disabled) {
    color: #7dd3fc;
    border-color: rgba(56, 189, 248, 0.65);
    box-shadow: 0 0 10px rgba(56, 189, 248, 0.24);
  }

  .icon-action.confirm-save {
    width: 28px;
    height: 28px;
    background: rgba(14, 165, 233, 0.2);
    border-color: rgba(56, 189, 248, 0.6);
    color: #7dd3fc;
  }

  .icon-action.confirm-save:hover:not(:disabled) {
    border-color: #38bdf8;
    box-shadow: 0 0 10px rgba(56, 189, 248, 0.35);
  }

  .icon-action.ghost {
    width: 28px;
    height: 28px;
    color: #94a3b8;
  }

  .icon-action.ghost:hover:not(:disabled) {
    color: #f8fafc;
    border-color: rgba(148, 163, 184, 0.6);
  }

  .icon-action.danger {
    background: rgba(244, 63, 94, 0.14);
    border-color: rgba(251, 113, 133, 0.45);
    color: #fda4af;
  }

  .icon-action.danger:hover:not(:disabled) {
    background: rgba(244, 63, 94, 0.26);
    border-color: #fb7185;
    box-shadow: 0 0 12px rgba(244, 63, 94, 0.38);
    color: #ffe4e6;
  }

  .confirm-label {
    font-size: 0.72rem;
    color: #fda4af;
    font-weight: 700;
  }

  .icon-action:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  /* REPRODUCTOR 16:9 PROPORCIONAL */
  .player-viewport {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 12px 16px 14px;
    gap: 10px;
    background: #04070d;
  }

  .stage-16-9 {
    position: relative;
    margin: auto;
    width: 100%;
    max-height: 100%;
    aspect-ratio: 16 / 9;
    max-width: calc((100vh - 190px) * 16 / 9);
    background: #090d16;
    border: 1px solid rgba(56, 189, 248, 0.25);
    border-radius: 10px;
    overflow: hidden;
  }

  .replay-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }

  .hud-logical-layer {
    position: absolute;
    top: 0;
    left: 0;
    width: 1280px;
    height: 720px;
    transform-origin: top left;
    pointer-events: none;
    user-select: none;
  }

  .hud-room-card {
    position: absolute;
    top: 10px;
    left: 16px;
    height: 40px;
    padding: 0 14px;
    border-radius: 12px;
    background: rgba(11, 15, 25, 0.86);
    border: 1px solid rgba(148, 163, 184, 0.25);
    display: inline-flex;
    align-items: center;
    gap: 9px;
  }

  .hud-room-card.is-ranked {
    background: rgba(66, 32, 6, 0.92);
    border: 1.5px solid #ffd700;
    box-shadow: 0 0 14px rgba(234, 179, 8, 0.3);
  }

  .hud-room-card.is-ranked .room-dot {
    background: #facc15;
    box-shadow: 0 0 8px #ffd700;
  }

  .hud-room-card.is-ranked .room-label {
    color: #fef08a;
  }

  .room-ranked-pill {
    font-size: 9px;
    font-weight: 900;
    letter-spacing: 0.06em;
    color: #fde047;
    background: rgba(234, 179, 8, 0.22);
    border: 1px solid #ffd700;
    border-radius: 5px;
    padding: 2px 6px;
  }

  .room-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #38bdf8;
    box-shadow: 0 0 8px #38bdf8;
  }

  .room-label {
    font-size: 13px;
    font-weight: 700;
    color: #e2e8f0;
    max-width: 240px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hud-scoreboard-wrap {
    position: absolute;
    top: 8px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .hud-scoreboard-wrap.warning-pulse {
    filter: drop-shadow(0 0 14px rgba(239, 68, 68, 0.72));
  }

  .hud-top-right-card {
    position: absolute;
    top: 10px;
    right: 16px;
    height: 38px;
    padding: 0 10px;
    border-radius: 12px;
    background: rgba(11, 15, 25, 0.86);
    border: 1px solid rgba(148, 163, 184, 0.25);
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }

  .hud-icon-pill {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: #38bdf8;
    background: rgba(15, 23, 42, 0.75);
    border: 1px solid rgba(148, 163, 184, 0.22);
  }

  .hud-rec-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    padding: 0 8px;
    border-radius: 7px;
    background: rgba(239, 68, 68, 0.18);
    border: 1px solid rgba(248, 113, 113, 0.45);
    color: #fecaca;
    font-size: 10px;
    font-weight: 800;
  }

  .rec-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #ef4444;
  }

  .hud-sliding-event-container {
    position: absolute;
    top: 66px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
  }

  .hud-sliding-event-card {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 4px 14px;
    border-radius: 999px;
    background: rgba(9, 13, 22, 0.88);
    border: 1.5px solid var(--event-color, #38bdf8);
    font-size: 11px;
    font-weight: 800;
  }

  .event-badge {
    color: #f8fafc;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .event-points {
    color: var(--event-color, #38bdf8);
  }

  .goal-replay-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 16px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.92);
    border: 1.5px solid #fbbf24;
    color: #fef08a;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.05em;
  }

  .goal-replay-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #fbbf24;
  }

  .vs-rich {
    display: inline-flex;
    align-items: center;
    gap: 14px;
  }

  .vs-label {
    font-size: 18px;
    font-weight: 900;
    color: #38bdf8;
    letter-spacing: 0.08em;
  }

  .goal-title-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }

  .hud-ui-overlay-panel {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -46%);
    min-width: 340px;
    max-width: 520px;
    padding: 16px 20px;
    border-radius: 14px;
    background: rgba(10, 15, 28, 0.92);
    border: 1.5px solid rgba(56, 189, 248, 0.55);
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
  }

  .ui-panel-title {
    font-size: 14px;
    font-weight: 900;
    letter-spacing: 0.06em;
    color: #38bdf8;
  }

  .ui-panel-teams {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .ui-mvp-badge {
    padding: 4px 12px;
    border-radius: 8px;
    background: rgba(234, 179, 8, 0.18);
    border: 1px solid #facc15;
    color: #fde047;
    font-size: 12px;
    font-weight: 800;
  }

  .ui-stats-rows {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .ui-stat-row {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    color: #e2e8f0;
  }

  .stat-name {
    font-weight: 700;
    color: #f87171;
  }

  .stat-name.blue {
    color: #60a5fa;
  }

  .ui-menu-status {
    font-size: 12px;
    font-weight: 600;
    color: #cbd5e1;
  }

  .hud-telemetry-corner {
    position: absolute;
    left: 16px;
    bottom: 10px;
    height: 26px;
    padding: 0 10px;
    border-radius: 8px;
    background: rgba(9, 13, 22, 0.8);
    border: 1px solid rgba(148, 163, 184, 0.22);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 11px;
    font-weight: 700;
  }

  .tel-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #22c55e;
  }

  .tel-lbl {
    color: #94a3b8;
  }

  .tel-val.good {
    color: #4ade80;
  }

  .tel-val.warn {
    color: #fbbf24;
  }

  .tel-val.bad {
    color: #f87171;
  }

  .tel-sep {
    color: #475569;
  }

  .tel-fps {
    color: #38bdf8;
  }

  .hud-chat-overlay.above-telemetry {
    bottom: 44px;
  }

  .replay-golden-goal-ball {
    position: absolute;
    left: calc(100% + 12px);
    top: 50%;
    transform: translateY(-50%);
    width: 28px;
    height: 28px;
    overflow: visible;
    filter: drop-shadow(0 0 8px rgba(250, 204, 21, 0.85))
      drop-shadow(0 0 16px rgba(202, 138, 4, 0.5));
    animation: replayGoldBallPulse 1.5s ease-in-out infinite alternate;
  }

  @keyframes replayGoldBallPulse {
    from {
      filter: drop-shadow(0 0 6px rgba(250, 204, 21, 0.6))
        drop-shadow(0 0 12px rgba(202, 138, 4, 0.35));
    }
    to {
      filter: drop-shadow(0 0 12px rgba(254, 249, 195, 0.95))
        drop-shadow(0 0 22px rgba(250, 204, 21, 0.8));
    }
  }

  .hud-center-banner {
    position: absolute;
    top: 175px;
    left: 50%;
    transform: translateX(-50%);
  }

  .banner-card {
    padding: 14px 28px;
    border-radius: 16px;
    background: rgba(11, 15, 25, 0.92);
    border: 1.6px solid rgba(56, 189, 248, 0.65);
    text-align: center;
    min-width: 240px;
  }

  .banner-card.countdown .countdown-num {
    font-size: 42px;
    font-weight: 900;
    color: #38bdf8;
  }

  .banner-card.paused {
    border-color: #f59e0b;
    background: rgba(28, 22, 8, 0.92);
    color: #fde68a;
    font-size: 20px;
    font-weight: 800;
  }

  .banner-card.vs {
    color: #f8fafc;
    font-size: 22px;
    font-weight: 900;
  }

  .banner-card.goal.red {
    border-color: #ef4444;
  }

  .banner-card.goal.blue {
    border-color: #3b82f6;
  }

  .goal-heading {
    font-size: 28px;
    font-weight: 900;
    color: #f8fafc;
  }

  .banner-card.goal.red .goal-heading {
    color: #f87171;
  }

  .banner-card.goal.blue .goal-heading {
    color: #60a5fa;
  }

  .goal-scorer {
    font-size: 16px;
    font-weight: 700;
    color: #f8fafc;
    margin-top: 4px;
  }

  .goal-assist {
    font-size: 13px;
    color: #94a3b8;
    margin-left: 4px;
  }

  .goal-telemetry {
    margin-top: 10px;
    display: flex;
    justify-content: center;
    gap: 8px;
  }

  .tele-chip {
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 800;
    border: 1px solid rgba(148, 163, 184, 0.4);
    background: rgba(15, 23, 42, 0.95);
    color: #e2e8f0;
  }

  .banner-card.victory {
    border-color: #fbbf24;
  }

  .victory-title {
    font-size: 24px;
    font-weight: 900;
    color: #fbbf24;
  }

  .victory-score {
    font-size: 18px;
    font-weight: 800;
    color: #f8fafc;
    margin-top: 4px;
  }

  .hud-chat-overlay {
    position: absolute;
    left: 16px;
    bottom: 16px;
    width: 390px;
    max-height: 68px;
    padding: 5px 10px;
    border-radius: 9px;
    background: rgba(9, 13, 22, 0.72);
    border: 1px solid rgba(148, 163, 184, 0.2);
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 11px;
    line-height: 1.25;
    overflow: hidden;
  }

  .hud-chat-line {
    font-size: 11px;
    line-height: 1.25;
    color: #f1f5f9;
  }

  .hud-chat-line.kind-goal {
    color: #fef08a;
    font-weight: 600;
  }

  .chat-sender {
    font-weight: 700;
    color: #cbd5e1;
    margin-right: 4px;
  }

  .chat-sender.red {
    color: #f87171;
  }

  .chat-sender.blue {
    color: #60a5fa;
  }

  /* Controles inferiores del reproductor */
  .controls-bar {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.16);
    flex-shrink: 0;
  }

  .play-btn {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    border: 1px solid #38bdf8;
    background: rgba(14, 165, 233, 0.2);
    color: #7dd3fc;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .time-readout {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.78rem;
    color: #cbd5e1;
    min-width: 96px;
  }

  .timeline-wrap {
    position: relative;
    flex: 1;
    display: flex;
    align-items: center;
  }

  .timeline-slider {
    width: 100%;
    touch-action: pan-x;
    accent-color: #38bdf8;
    cursor: pointer;
  }

  .goal-marker {
    position: absolute;
    top: -4px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1px solid #ffffff;
    transform: translateX(-50%);
    cursor: pointer;
    padding: 0;
  }

  .goal-marker.red {
    background: #ef4444;
  }

  .goal-marker.blue {
    background: #3b82f6;
  }

  .speed-group {
    display: inline-flex;
    gap: 4px;
  }

  .speed-chip {
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(15, 23, 42, 0.85);
    color: #94a3b8;
    font-size: 0.72rem;
    font-weight: 700;
    padding: 4px 8px;
    border-radius: 6px;
    cursor: pointer;
  }

  .speed-chip.active {
    border-color: #38bdf8;
    background: rgba(14, 165, 233, 0.24);
    color: #e0f2fe;
  }

  /* Responsive — Mobile Landscape & Compact Touch Viewports */
  @media (max-height: 520px), (max-width: 960px) {
    .modal-backdrop {
      padding: max(6px, env(safe-area-inset-top, 6px)) max(10px, env(safe-area-inset-right, 10px))
        max(6px, env(safe-area-inset-bottom, 6px)) max(10px, env(safe-area-inset-left, 10px));
    }

    .replay-shell {
      width: 100%;
      height: calc(
        100dvh - 12px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)
      );
      max-height: 98dvh;
      border-radius: 10px;
    }

    .replay-header {
      padding: 8px 12px;
      gap: 8px;
    }

    .header-title h2 {
      font-size: 0.85rem;
    }

    .subtitle {
      font-size: 0.68rem;
    }

    .cyber-btn {
      padding: 6px 10px;
      font-size: 0.72rem;
    }

    .close-btn,
    .icon-action.refresh {
      width: 30px;
      height: 30px;
    }

    .banner {
      padding: 6px 12px;
      font-size: 0.74rem;
    }

    .cloud-replays-container {
      padding: 10px 12px;
      gap: 8px;
      touch-action: pan-y;
      -webkit-overflow-scrolling: touch;
    }

    .quota-bar {
      padding: 6px 10px;
      font-size: 0.74rem;
      flex-wrap: wrap;
      gap: 6px;
    }

    .replays-table-wrap {
      touch-action: pan-y;
      -webkit-overflow-scrolling: touch;
    }

    .replays-table {
      font-size: 0.76rem;
    }

    .replays-table th,
    .replays-table td {
      padding: 7px 8px;
    }

    .player-viewport {
      padding: 6px 10px 8px;
      gap: 6px;
    }

    .controls-bar {
      padding: 5px 10px;
      gap: 8px;
      border-radius: 8px;
    }

    .play-btn {
      width: 30px;
      height: 30px;
    }

    .time-readout {
      font-size: 0.72rem;
      min-width: 82px;
    }

    .timeline-slider {
      touch-action: pan-x;
    }

    .speed-chip {
      padding: 4px 7px;
      font-size: 0.68rem;
    }
  }
</style>
