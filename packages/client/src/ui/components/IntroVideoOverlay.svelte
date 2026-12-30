<script lang="ts">
  import { onMount } from 'svelte';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { resolveApiUrl } from '../../net/apiBase.js';

  const { onFinish }: { onFinish: () => void } = $props();

  const FALLBACK_INTRO_URL = '/media/intro/Neon_lines_drawing_sports_arena_5df3ac64_1080p.mp4';
  const DARK_POSTER_SVG =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'%3E%3Crect width='1' height='1' fill='%2302050b'/%3E%3C/svg%3E";

  function shouldSkipIntroAutoPlay(): boolean {
    if (typeof navigator !== 'undefined') {
      const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
      if (nav.connection?.saveData) {
        return true;
      }
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)')?.matches) {
          return true;
        }
      } catch {
        // Ignore matchMedia errors
      }
    }
    return false;
  }

  function abortVideoDownload(video: HTMLVideoElement | null): void {
    if (!video) return;
    try {
      video.pause();
    } catch {
      // Ignore pause errors on teardown
    }
    try {
      video.removeAttribute('src');
      if (typeof video.load === 'function') {
        video.load();
      }
    } catch {
      // Ignore teardown errors on partial media mocks
    }
  }

  const skipAutoPlay = shouldSkipIntroAutoPlay();

  let videoEl = $state<HTMLVideoElement | null>(null);
  let introUrl = $state<string>(skipAutoPlay ? '' : FALLBACK_INTRO_URL);
  let isFinished = $state<boolean>(false);
  let isVideoReady = $state<boolean>(false);

  let ghostCleanupTimer: number | null = null;

  function swallowPostSkipPointerEvents(): void {
    if (typeof window === 'undefined') return;
    if (ghostCleanupTimer) {
      window.clearTimeout(ghostCleanupTimer);
      ghostCleanupTimer = null;
    }
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      if (
        typeof (e as Event & { stopImmediatePropagation?: () => void }).stopImmediatePropagation ===
        'function'
      ) {
        e.stopImmediatePropagation();
      }
    };
    const eventNames = ['click', 'pointerup', 'touchend', 'mousedown'] as const;
    for (const name of eventNames) {
      window.addEventListener(name, swallow, true);
    }
    ghostCleanupTimer = window.setTimeout(() => {
      ghostCleanupTimer = null;
      for (const name of eventNames) {
        window.removeEventListener(name, swallow, true);
      }
    }, 280);
  }

  function finishIntro(fromUserInteraction = false) {
    if (isFinished) return;
    isFinished = true;
    if (fromUserInteraction) {
      swallowPostSkipPointerEvents();
    }
    introUrl = '';
    abortVideoDownload(videoEl);
    onFinish();
  }

  function handleSkipTap(e: Event) {
    e.preventDefault();
    e.stopPropagation();
    finishIntro(true);
  }

  onMount(() => {
    if (skipAutoPlay) {
      finishIntro(false);
      return;
    }

    let active = true;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      finishIntro(true);
    };
    window.addEventListener('keydown', handleKeyDown);

    // Avoid blocking app startup if the video buffers slowly (> 1.2s)
    const safetyTimeout = window.setTimeout(() => {
      if (active && (!videoEl || videoEl.readyState < 2)) {
        finishIntro(false);
      }
    }, 1200);

    const startPlayback = async () => {
      try {
        if (typeof fetch === 'function') {
          const res = await fetch(resolveApiUrl('/api/media/list'));
          if (res.ok) {
            const data = await res.json();
            if (!active || isFinished) return;
            if (
              Array.isArray(data?.intros) &&
              data.intros.length > 0 &&
              typeof data.intros[0]?.url === 'string'
            ) {
              introUrl = data.intros[0].url;
            }
          }
        }
      } catch {
        // Use fallback intro path
      }

      if (!active || isFinished || !videoEl) return;
      try {
        videoEl.muted = false;
        videoEl.volume = gameUI.settings.isMuted
          ? 0
          : Math.max(0, Math.min(1, gameUI.settings.masterVolume));
        await videoEl.play();
      } catch {
        try {
          if (!active || isFinished || !videoEl) return;
          videoEl.muted = true;
          await videoEl.play();
        } catch {
          finishIntro(false);
        }
      }
    };

    void startPlayback();

    return () => {
      active = false;
      window.clearTimeout(safetyTimeout);
      window.removeEventListener('keydown', handleKeyDown);
      if (!isFinished) {
        abortVideoDownload(videoEl);
      }
    };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="intro-overlay"
  data-testid="intro-video-overlay"
  role="dialog"
  tabindex="-1"
  aria-label="Intro de LegacyX-GO"
  onpointerdown={handleSkipTap}
  ontouchstart={handleSkipTap}
  onclick={handleSkipTap}
  onkeydown={(e) => {
    e.preventDefault();
    finishIntro(true);
  }}
>
  <!-- svelte-ignore a11y_media_has_caption -->
  <video
    bind:this={videoEl}
    src={introUrl || undefined}
    poster={DARK_POSTER_SVG}
    class="intro-video"
    class:is-ready={isVideoReady}
    autoplay={!skipAutoPlay}
    playsinline
    preload="metadata"
    onloadeddata={() => (isVideoReady = true)}
    onplaying={() => (isVideoReady = true)}
    onended={() => finishIntro(false)}
    onerror={() => finishIntro(false)}
  ></video>

  <button
    type="button"
    class="intro-skip-pill"
    aria-label="Saltar"
    onpointerdown={handleSkipTap}
    ontouchstart={handleSkipTap}
    onclick={handleSkipTap}
  >
    Saltar
  </button>
</div>

<style>
  .intro-overlay {
    position: fixed;
    inset: 0;
    z-index: 9500;
    background: #02050b;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    cursor: pointer;
    pointer-events: auto;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  .intro-video {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    background: #02050b;
    opacity: 0;
    transition: opacity 0.2s ease;
    pointer-events: auto;
  }

  .intro-video.is-ready {
    opacity: 1;
  }

  .intro-video::-webkit-media-controls,
  .intro-video::-webkit-media-controls-panel,
  .intro-video::-webkit-media-controls-play-button,
  .intro-video::-webkit-media-controls-start-playback-button,
  .intro-video::-webkit-media-controls-enclosure {
    display: none !important;
    -webkit-appearance: none;
    opacity: 0 !important;
  }

  .intro-skip-pill {
    position: fixed;
    right: max(18px, env(safe-area-inset-right, 18px));
    bottom: max(18px, env(safe-area-inset-bottom, 18px));
    z-index: 9501;
    padding: 6px 14px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    background: rgba(5, 8, 17, 0.72);
    color: #e2e8f0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
    pointer-events: auto;
    touch-action: manipulation;
  }
</style>
