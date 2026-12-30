<script lang="ts">
  import { onMount } from 'svelte';
  import { gameUI } from '../state/gameUI.svelte.js';
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';
  import { tooltip } from '../actions/tooltip.js';
  import { gameApp } from '../../net/GameApp.js';
  import StadiumPreviewCanvas from '../components/StadiumPreviewCanvas.svelte';
  import ToggleSwitch from '../components/ToggleSwitch.svelte';
  import { resolveApiUrl } from '../../net/apiBase.js';
  import { i18nState } from '../../i18n/locale.svelte.js';
  import {
    resolveAnalyticsPlatform,
    resolveRoomMode,
    trackEvent
  } from '../../analytics/analytics.js';

  type GrecaptchaApi = {
    ready: (cb: () => void) => void;
    render: (
      el: HTMLElement,
      opts: {
        sitekey: string;
        theme?: 'dark' | 'light';
        callback?: (token: string) => void;
        'expired-callback'?: () => void;
        'error-callback'?: () => void;
      }
    ) => number;
    reset: (widgetId?: number) => void;
  };

  let roomName = $state(`${gameUI.nickname || 'Player'}'s room`);
  let playerCount = $state(12);
  let roomType = $state<'casual' | 'ranked'>('casual');
  let isPasswordProtected = $state(false);
  let roomPassword = $state('');
  let isPublic = $state(true);
  let teamsLocked = $state(true);
  let allowCaptainKitSwitch = $state(false);
  let selectedTimeMinutes = $state(4);
  let selectedGoalsLimit = $state(3);
  let selectedStadiumIndex = $state(0);
  let showAdvancedSettings = $state(false);
  let showCaptchaModal = $state(false);
  let isCreating = $state(false);
  let createError = $state<string | null>(null);

  const envSiteKey = (
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_RECAPTCHA_SITE_KEY ?? ''
  ).trim();
  let recaptchaSiteKey = $state(envSiteKey || gameApp.signaling.recaptchaSiteKey || '');
  let recaptchaHostEl = $state<HTMLDivElement | null>(null);
  let recaptchaWidgetId = $state<number | null>(null);
  let recaptchaToken = $state('');
  let recaptchaLoadError = $state<string | null>(null);
  let captchaError = $state<string | null>(null);
  let renderedSiteKey = '';
  let recaptchaAttemptNonce = $state(0);
  let configFetchPromise: Promise<void> | null = null;

  function getGrecaptcha(): GrecaptchaApi | null {
    if (typeof window === 'undefined') return null;
    const g = (window as unknown as { grecaptcha?: GrecaptchaApi }).grecaptcha;
    return g && typeof g.ready === 'function' && typeof g.render === 'function' ? g : null;
  }

  function waitForGrecaptchaReady(timeoutMs: number = 6000): Promise<void> {
    if (getGrecaptcha()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const startedAt = Date.now();
      const poll = setInterval(() => {
        if (getGrecaptcha()) {
          clearInterval(poll);
          resolve();
          return;
        }
        if (Date.now() - startedAt >= timeoutMs) {
          clearInterval(poll);
          reject(new Error('Tiempo agotado cargando Google reCAPTCHA.'));
        }
      }, 80);
    });
  }

  function loadRecaptchaScript(): Promise<void> {
    if (typeof document === 'undefined') return Promise.resolve();
    if (getGrecaptcha()) return Promise.resolve();

    const win = window as unknown as { __legacyxRecaptchaOnLoad?: () => void };
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-legacyx-recaptcha="true"]'
    );
    if (existing) {
      if (existing.dataset.loadFailed === 'true') {
        existing.remove();
      } else {
        return waitForGrecaptchaReady(6500);
      }
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve();
      };

      const prevCb = win.__legacyxRecaptchaOnLoad;
      win.__legacyxRecaptchaOnLoad = () => {
        prevCb?.();
        if (getGrecaptcha()) {
          done();
        } else {
          void waitForGrecaptchaReady(4000)
            .then(() => done())
            .catch((e) => done(e));
        }
      };

      const script = document.createElement('script');
      script.src = `https://www.google.com/recaptcha/api.js?onload=__legacyxRecaptchaOnLoad&render=explicit&hl=${i18nState.locale}`;
      script.async = true;
      script.defer = true;
      script.dataset.legacyxRecaptcha = 'true';
      script.onload = () => {
        if (getGrecaptcha()) {
          done();
        } else {
          void waitForGrecaptchaReady(4500)
            .then(() => done())
            .catch((e) => done(e));
        }
      };
      script.onerror = () => {
        script.dataset.loadFailed = 'true';
        script.remove();
        done(new Error('No se pudo cargar Google reCAPTCHA.'));
      };
      document.head.appendChild(script);
    });
  }

  function refreshPublicConfig(): Promise<void> {
    if (typeof fetch !== 'function') return Promise.resolve();
    const p = fetch(resolveApiUrl('/api/config/public'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const key = typeof data?.recaptchaSiteKey === 'string' ? data.recaptchaSiteKey.trim() : '';
        if (key) {
          recaptchaSiteKey = key;
          gameApp.signaling.recaptchaSiteKey = key;
        }
      })
      .catch(() => {});
    configFetchPromise = p;
    return p;
  }

  onMount(() => {
    void refreshPublicConfig();
  });

  let recaptchaIframeLoaded = $state(false);

  $effect(() => {
    const isOpen = showCaptchaModal;
    const key = recaptchaSiteKey.trim();
    const hostEl = recaptchaHostEl;
    void recaptchaAttemptNonce;
    if (!isOpen) {
      renderedSiteKey = '';
      recaptchaWidgetId = null;
      recaptchaIframeLoaded = false;
      return;
    }
    if (!key || !hostEl || renderedSiteKey === key) return;
    renderedSiteKey = key;
    recaptchaLoadError = null;
    recaptchaIframeLoaded = false;
    let cancelled = false;
    const watchdog = setTimeout(() => {
      if (cancelled || !showCaptchaModal) return;
      const frame = recaptchaHostEl?.querySelector('iframe');
      if (!frame) {
        recaptchaLoadError =
          'No se pudo mostrar Google reCAPTCHA (posible bloqueo de red o bloqueador de anuncios).';
      } else {
        recaptchaIframeLoaded = true;
      }
    }, 8000);

    void loadRecaptchaScript()
      .then(() => {
        if (cancelled) return;
        const g = getGrecaptcha();
        if (!g) {
          recaptchaLoadError = 'Google reCAPTCHA no disponible.';
          return;
        }
        g.ready(() => {
          if (cancelled || !recaptchaHostEl || !showCaptchaModal) return;
          try {
            recaptchaHostEl.innerHTML = '';
            recaptchaWidgetId = g.render(recaptchaHostEl, {
              sitekey: key,
              theme: gameUI.theme === 'light' ? 'light' : 'dark',
              callback: (token: string) => {
                recaptchaIframeLoaded = true;
                recaptchaLoadError = null;
                recaptchaToken = token;
                captchaError = null;
                void submitCreateRoom(token);
              },
              'expired-callback': () => {
                recaptchaToken = '';
                captchaError = 'El reCAPTCHA expiró. Márcalo de nuevo.';
              },
              'error-callback': () => {
                recaptchaToken = '';
                captchaError = 'Error al validar Google reCAPTCHA.';
              }
            });
            const frame = recaptchaHostEl.querySelector('iframe');
            if (frame) {
              recaptchaLoadError = null;
              if (frame.clientHeight >= 40) {
                recaptchaIframeLoaded = true;
              }
              frame.addEventListener(
                'load',
                () => {
                  recaptchaIframeLoaded = true;
                  recaptchaLoadError = null;
                },
                { once: true }
              );
            }
          } catch (err) {
            recaptchaLoadError =
              err instanceof Error ? err.message : 'Error inicializando Google reCAPTCHA.';
          }
        });
      })
      .catch((err) => {
        if (!cancelled) {
          recaptchaLoadError =
            err instanceof Error ? err.message : 'Error cargando Google reCAPTCHA.';
        }
      });

    return () => {
      cancelled = true;
      clearTimeout(watchdog);
    };
  });

  function retryRecaptchaWidget(): void {
    soundFX.playUIClick();
    renderedSiteKey = '';
    recaptchaWidgetId = null;
    recaptchaIframeLoaded = false;
    recaptchaLoadError = null;
    captchaError = null;
    recaptchaAttemptNonce += 1;
  }

  function closeCaptchaModal(): void {
    soundFX.playUIClick();
    showCaptchaModal = false;
    renderedSiteKey = '';
    recaptchaWidgetId = null;
    recaptchaToken = '';
  }

  function resetRecaptchaWidget(): void {
    recaptchaToken = '';
    const g = getGrecaptcha();
    if (g && recaptchaWidgetId !== null) {
      try {
        g.reset(recaptchaWidgetId);
      } catch {
        // Ignore reset failure
      }
    }
  }

  const stadiums = [
    { id: 'mediano', name: 'Mediano', dims: '1200x540', desc: 'Campo Clásico Estándar 3v3' },
    { id: 'AF 3v3', name: 'AF 3v3 Official', dims: '840x400', desc: 'Canónico Haxball 3v3' },
    { id: 'big', name: 'Big Pitch', dims: '1600x720', desc: 'Gran Estadio 4v4 / 5v5' },
    { id: 'small', name: 'Small Field', dims: '1000x460', desc: 'Cancha Reducida 1v1 / 2v2' },
    { id: '7v7', name: 'Profesional (7v7)', dims: '2100x940', desc: 'Estadio Profesional 7v7' },
    {
      id: '11v11',
      name: 'Mundialista (11v11)',
      dims: '2700x1200',
      desc: 'Estadio Mundialista 11v11'
    }
  ];

  const activePreviewStadiumId = $derived(
    gameUI.selectedStadiumId ||
      gameUI.activeStadiumName ||
      stadiums[selectedStadiumIndex]?.id ||
      'mediano'
  );

  $effect(() => {
    if (!userProfile.canCreateRanked && roomType === 'ranked') {
      roomType = 'casual';
    }
  });

  $effect(() => {
    if (gameUI.activeStadiumName) {
      const idx = stadiums.findIndex(
        (s) =>
          s.name === gameUI.activeStadiumName ||
          s.name.toLowerCase().includes(gameUI.activeStadiumName.toLowerCase())
      );
      if (idx !== -1) {
        selectedStadiumIndex = idx;
      }
    }
  });

  function decreasePlayers() {
    soundFX.playUIClick();
    if (playerCount > 2) playerCount -= 1;
  }

  function increasePlayers() {
    soundFX.playUIClick();
    if (playerCount < 30) playerCount += 1;
  }

  function handleTimeChange(e: Event) {
    soundFX.playUIClick();
    const nextVal = Math.max(0, Math.min(15, Number((e.currentTarget as HTMLSelectElement).value)));
    selectedTimeMinutes = nextVal;
    gameUI.timeLimitMinutes = nextVal;
  }

  function handleGoalsChange(e: Event) {
    soundFX.playUIClick();
    const nextVal = Math.max(0, Math.min(15, Number((e.currentTarget as HTMLSelectElement).value)));
    selectedGoalsLimit = nextVal;
    gameUI.scoreLimitGoals = nextVal;
  }

  function selectRoomType(next: 'casual' | 'ranked') {
    if (next === 'ranked' && !userProfile.canCreateRanked) return;
    soundFX.playUIClick();
    roomType = next;
  }

  function formatTimeLimit(val: number): string {
    return val === 0 ? '0 (Indefinido)' : `${val} min`;
  }

  function formatGoalsLimit(val: number): string {
    return val === 0 ? '0 (Sin límite)' : `${val} ${val === 1 ? 'gol' : 'goles'}`;
  }

  async function handleCreateRoom() {
    if (isCreating) return;
    soundFX.playUIClick();
    createError = null;
    captchaError = null;
    if (!recaptchaSiteKey.trim()) {
      await (configFetchPromise ?? refreshPublicConfig());
      if (!recaptchaSiteKey.trim() && gameApp.signaling.recaptchaSiteKey) {
        recaptchaSiteKey = gameApp.signaling.recaptchaSiteKey.trim();
      }
    }
    const activeSiteKey = recaptchaSiteKey.trim();
    if (activeSiteKey && !recaptchaToken) {
      showCaptchaModal = true;
      return;
    }
    void submitCreateRoom(recaptchaToken);
  }

  async function submitCreateRoom(tokenOverride: string = recaptchaToken) {
    if (isCreating) return;
    const activeSiteKey = recaptchaSiteKey.trim();
    if (activeSiteKey && !tokenOverride) {
      captchaError = 'Completa el reCAPTCHA ("No soy un robot") para crear la sala.';
      showCaptchaModal = true;
      return;
    }
    captchaError = null;

    isCreating = true;
    createError = null;
    const activeStadium =
      gameUI.selectedStadiumId || gameUI.activeStadiumName || stadiums[selectedStadiumIndex]!.id;
    const effectiveRoomType = userProfile.canCreateRanked ? roomType : 'casual';
    gameUI.timeLimitMinutes = selectedTimeMinutes;
    gameUI.scoreLimitGoals = selectedGoalsLimit;

    try {
      const success = await gameApp.createRoom({
        name: roomName.trim() || `${gameUI.nickname || 'Player'}'s room`,
        stadium: activeStadium || 'mediano',
        isPublic: isPublic && !isPasswordProtected,
        password: isPasswordProtected ? roomPassword : undefined,
        maxPlayers: Math.max(2, Math.min(30, playerCount || 12)),
        timeLimit: selectedTimeMinutes,
        scoreLimit: selectedGoalsLimit,
        teamsLocked,
        allowCaptainKitSwitch,
        roomType: effectiveRoomType,
        captchaToken: tokenOverride || undefined
      });
      if (success) {
        trackEvent('create_room', {
          mode: resolveRoomMode(Math.max(2, Math.min(30, playerCount || 12))),
          is_private: !(isPublic && !isPasswordProtected),
          stadium: activeStadium || 'mediano',
          room_type: effectiveRoomType,
          platform: resolveAnalyticsPlatform()
        });
        showCaptchaModal = false;
        gameUI.allowCaptainKitSwitch = allowCaptainKitSwitch;
        gameUI.currentScreen = 'IN_GAME';
        gameUI.activeModal = 'TEAM_SELECT';
      } else {
        const err = gameApp.lastJoinError || 'No se pudo crear la sala.';
        createError = err;
        if (showCaptchaModal) {
          captchaError = err;
        }
        resetRecaptchaWidget();
      }
    } catch {
      createError = 'Error al crear la sala.';
      if (showCaptchaModal) {
        captchaError = createError;
      }
      resetRecaptchaWidget();
    } finally {
      isCreating = false;
    }
  }
</script>

<div class="creator-root">
  <header class="top-header">
    <button
      type="button"
      class="nav-pill-btn"
      onmouseenter={() => soundFX.playUIHover()}
      onclick={() => gameUI.navigateTo('LOBBY')}
      title="Volver"
    >
      <svg
        class="back-arrow-svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
      >
        <line x1="19" y1="12" x2="5" y2="12"></line>
        <polyline points="12 19 5 12 12 5"></polyline>
      </svg>
      <span>{i18nState.lobby.back}</span>
    </button>
  </header>

  <main class="creator-card">
    <div class="card-header">
      <div class="title-with-bar">
        <div class="accent-bar"></div>
        <div>
          <h1 class="card-title">{i18nState.lobby.roomCreatorTitle}</h1>
          <p class="card-subtitle">
            {i18nState.lobby.roomCreatorMode} · {i18nState.lobby.roomCreatorStadium}
          </p>
        </div>
      </div>
    </div>

    {#if createError}
      <div class="creator-err-banner">{createError}</div>
    {/if}

    <div class="columns-grid">
      <!-- LEFT COLUMN -->
      <div class="config-column">
        <div class="column-header">
          <span class="column-title">AJUSTES DE LA SALA</span>
        </div>

        <!-- Selector Tipo de Sala: Casual | Clasificatoria (Ranked) -->
        <div class="config-section">
          <div class="block-header">
            <span class="block-label">TIPO DE SALA</span>
          </div>
          <div class="room-type-grid">
            <button
              type="button"
              class="type-btn"
              class:selected={roomType === 'casual'}
              onclick={() => selectRoomType('casual')}
            >
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
              >
                <circle cx="12" cy="12" r="9"></circle>
                <polygon points="10 8 16 12 10 16 10 8"></polygon>
              </svg>
              <span>Casual</span>
            </button>

            <button
              type="button"
              class="type-btn ranked-opt"
              class:selected={roomType === 'ranked'}
              disabled={!userProfile.canCreateRanked}
              title={userProfile.canCreateRanked
                ? 'Partida oficial con actualización de ELO y estadísticas globales'
                : 'Solo cuentas con rol Representante o Superadmin pueden abrir salas Clasificatorias'}
              onclick={() => selectRoomType('ranked')}
            >
              {#if userProfile.canCreateRanked}
                <svg
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <path
                    d="M12 2l2.9 6.1L22 9.2l-5 4.8 1.2 6.9L12 17.7 5.8 20.9 7 14 2 9.2l7.1-1.1L12 2z"
                  ></path>
                </svg>
              {:else}
                <svg
                  viewBox="0 0 24 24"
                  width="13"
                  height="13"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
              {/if}
              <span>Clasificatoria (Ranked)</span>
            </button>
          </div>
          {#if !userProfile.canCreateRanked}
            <span class="ranked-lock-hint">Clasificatoria requiere cuenta con rol autorizado</span>
          {/if}
        </div>

        <div class="section-divider"></div>

        <!-- Nombre y contraseña -->
        <div class="config-section">
          <div class="input-block">
            <div class="block-header">
              <label class="block-label" for="room-name">NOMBRE DE LA SALA</label>
              <span class="block-hint">({roomName.length}/50)</span>
            </div>
            <input
              id="room-name"
              type="text"
              class="styled-input"
              maxlength="50"
              placeholder="Ej: Torneo Nocturno 3v3..."
              bind:value={roomName}
            />
          </div>

          <div class="param-row">
            <div class="toggle-row">
              <label class="toggle-label" for="rc-password-toggle" id="rc-password-toggle-label">
                <svg
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="#00e5ff"
                  stroke-width="2"
                  aria-hidden="true"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
                <span>Proteger con contraseña</span>
              </label>
              <ToggleSwitch
                id="rc-password-toggle"
                bind:checked={isPasswordProtected}
                labelledBy="rc-password-toggle-label"
                onchange={() => soundFX.playUIClick()}
              />
            </div>

            {#if isPasswordProtected}
              <input
                id="room-password"
                type="text"
                class="styled-sub-input"
                aria-label="Contraseña de la sala"
                placeholder="Ingresa la clave de acceso..."
                bind:value={roomPassword}
              />
            {/if}
          </div>
        </div>

        <div class="section-divider"></div>

        <!-- Límite de jugadores (hasta 30) -->
        <div class="config-section">
          <div class="param-row">
            <div class="param-label-row">
              <span class="param-name"
                >Límite de jugadores <small class="param-sub">(con suplentes)</small></span
              >
            </div>
            <div class="stepper-box">
              <button type="button" class="stepper-btn" onclick={decreasePlayers}>−</button>
              <div class="stepper-display">
                <span class="stepper-num">{playerCount}</span>
                <span class="stepper-sub">Máximo 30 jugadores</span>
              </div>
              <button type="button" class="stepper-btn" onclick={increasePlayers}>+</button>
            </div>
          </div>
        </div>
      </div>

      <!-- RIGHT COLUMN: ESTADIO -->
      <div class="config-column">
        <div class="column-header">
          <span class="column-title">TERRENO DE JUEGO</span>
        </div>

        <div class="stadium-section">
          <div class="param-label-row">
            <span class="param-name">Escoger estadio</span>
          </div>

          <div
            class="stadium-preview-box"
            tabindex="0"
            role="button"
            onmouseenter={() => soundFX.playUIHover()}
            onclick={() => {
              soundFX.playUIClick();
              gameUI.openModal('STADIUM_SELECTOR');
            }}
            onkeydown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                soundFX.playUIClick();
                gameUI.openModal('STADIUM_SELECTOR');
              }
            }}
            title="Click para cambiar de estadio"
          >
            <StadiumPreviewCanvas stadiumId={activePreviewStadiumId} />

            <div class="stadium-overlay">
              <span class="stadium-name"
                >{gameUI.activeStadiumName || stadiums[selectedStadiumIndex]!.name}</span
              >
              <span class="stadium-action-text">Click para cambiar de estadio</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          class="advanced-toggle-btn"
          data-testid="btn-room-advanced-modal"
          aria-expanded={showAdvancedSettings}
          onclick={() => {
            soundFX.playUIClick();
            showAdvancedSettings = true;
          }}
        >
          <span class="adv-left">
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="#00e5ff"
              stroke-width="2"
              aria-hidden="true"
            >
              <line x1="4" y1="21" x2="4" y2="14"></line>
              <line x1="4" y1="10" x2="4" y2="3"></line>
              <line x1="12" y1="21" x2="12" y2="12"></line>
              <line x1="12" y1="8" x2="12" y2="3"></line>
              <line x1="20" y1="21" x2="20" y2="16"></line>
              <line x1="20" y1="12" x2="20" y2="3"></line>
            </svg>
            <span class="adv-title">Más ajustes de sala</span>
          </span>
          <span class="adv-summary-pill">
            {formatTimeLimit(selectedTimeMinutes)} · {formatGoalsLimit(selectedGoalsLimit)} · {isPublic
              ? 'Pública'
              : 'Privada'}
          </span>
          <span class="adv-chevron" aria-hidden="true">›</span>
        </button>
      </div>
    </div>

    <div class="footer-cta">
      <button
        type="button"
        class="launch-btn"
        data-testid="btn-launch-create-room"
        disabled={isCreating}
        onmouseenter={() => soundFX.playUIHover()}
        onclick={handleCreateRoom}
      >
        <span
          >{isCreating
            ? 'CREANDO...'
            : roomType === 'ranked'
              ? 'CREAR SALA CLASIFICATORIA'
              : 'CREAR SALA'}</span
        >
      </button>
    </div>
  </main>

  {#if showAdvancedSettings}
    <div
      class="rc-modal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) showAdvancedSettings = false;
      }}
    >
      <div
        class="rc-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Más ajustes de sala"
        data-testid="room-advanced-modal"
      >
        <header class="rc-modal-head">
          <div class="rc-modal-title-wrap">
            <span class="rc-modal-kicker">CONFIGURACIÓN AVANZADA</span>
            <h3>Más ajustes de sala</h3>
          </div>
          <button
            type="button"
            class="rc-modal-close"
            aria-label="Cerrar ajustes avanzados"
            onclick={() => {
              soundFX.playUIClick();
              showAdvancedSettings = false;
            }}
          >
            ✕
          </button>
        </header>

        <div class="rc-modal-body">
          <div class="param-row">
            <div class="toggle-row">
              <div class="label-with-tooltip">
                <label class="toggle-label" for="rc-public-toggle" id="rc-public-toggle-label">
                  <svg
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="#00e5ff"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="2" y1="12" x2="22" y2="12"></line>
                    <path
                      d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"
                    ></path>
                  </svg>
                  <span>Mostrar en lista pública</span>
                </label>
                <div
                  class="info-tooltip-wrapper"
                  tabindex="0"
                  role="button"
                  aria-label="Información sobre visibilidad en lista pública"
                  use:tooltip={'Si se desactiva, la sala no aparecerá en la lista pública y solo se podrá acceder por su ID.'}
                >
                  <svg
                    class="info-help-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                  >
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="16" x2="12" y2="12"></line>
                    <line x1="12" y1="8" x2="12.01" y2="8"></line>
                  </svg>
                </div>
              </div>
              <ToggleSwitch
                id="rc-public-toggle"
                bind:checked={isPublic}
                labelledBy="rc-public-toggle-label"
                onchange={() => soundFX.playUIClick()}
              />
            </div>
          </div>

          <div class="rules-grid">
            <div class="rule-select-box" title="Tiempo de partido">
              <svg
                class="rule-svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9"></circle>
                <polyline points="12 7 12 12 15 15"></polyline>
              </svg>
              <select
                id="room-time-limit"
                class="rule-select"
                aria-label="Tiempo de partido"
                value={selectedTimeMinutes}
                onchange={handleTimeChange}
              >
                {#each Array.from({ length: 16 }, (_, i) => i) as t}
                  <option value={t}>{formatTimeLimit(t)}</option>
                {/each}
              </select>
              <span class="rule-arrow" aria-hidden="true">▾</span>
            </div>

            <div class="rule-select-box" title="Límite de goles">
              <svg
                class="rule-svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9"></circle>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
              <select
                id="room-goals-limit"
                class="rule-select"
                aria-label="Límite de goles"
                value={selectedGoalsLimit}
                onchange={handleGoalsChange}
              >
                {#each Array.from({ length: 16 }, (_, i) => i) as g}
                  <option value={g}>{formatGoalsLimit(g)}</option>
                {/each}
              </select>
              <span class="rule-arrow" aria-hidden="true">▾</span>
            </div>

            <button
              type="button"
              class="rule-btn lock-teams-btn"
              class:active-locked={teamsLocked}
              onclick={() => {
                soundFX.playUIClick();
                teamsLocked = !teamsLocked;
              }}
            >
              <span class="lock-label">
                <svg
                  viewBox="0 0 24 24"
                  width="13"
                  height="13"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.2"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2"></rect>
                  {#if teamsLocked}
                    <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                  {:else}
                    <path d="M7 11V7a5 5 0 0 1 9.9-1"></path>
                  {/if}
                </svg>
                <span>{teamsLocked ? 'Equipos Bloq.' : 'Equipos Libres'}</span>
              </span>
              <span class="lock-tag">{teamsLocked ? 'SOLO ADMINS' : 'TODOS'}</span>
            </button>

            <button
              type="button"
              class="rule-btn lock-teams-btn"
              class:active-locked={!allowCaptainKitSwitch}
              onclick={() => {
                soundFX.playUIClick();
                allowCaptainKitSwitch = !allowCaptainKitSwitch;
              }}
            >
              <span class="lock-label">
                <svg
                  viewBox="0 0 24 24"
                  width="13"
                  height="13"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <path
                    d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"
                  ></path>
                </svg>
                <span>{allowCaptainKitSwitch ? 'Kits Libres' : 'Kits Bloq.'}</span>
              </span>
              <span class="lock-tag">{allowCaptainKitSwitch ? 'CAPITANES' : 'BLOQUEADO'}</span>
            </button>

            <button
              type="button"
              class="rule-btn highlight"
              onclick={() => {
                showAdvancedSettings = false;
                gameUI.openModal('PHYSICS_MODIFIERS');
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
              >
                <line x1="4" y1="21" x2="4" y2="14"></line>
                <line x1="4" y1="10" x2="4" y2="3"></line>
                <line x1="12" y1="21" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12" y2="3"></line>
                <line x1="20" y1="21" x2="20" y2="16"></line>
                <line x1="20" y1="12" x2="20" y2="3"></line>
              </svg>
              <span>Modifiers Físicos</span>
            </button>
          </div>
        </div>

        <footer class="rc-modal-foot">
          <button
            type="button"
            class="rc-done-btn"
            onclick={() => {
              soundFX.playUIClick();
              showAdvancedSettings = false;
            }}
          >
            Guardar ajustes
          </button>
        </footer>
      </div>
    </div>
  {/if}

  {#if showCaptchaModal}
    <div
      class="rc-modal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget && !isCreating) closeCaptchaModal();
      }}
    >
      <div
        class="rc-modal-card is-captcha"
        role="dialog"
        aria-modal="true"
        aria-label="Verificación Google reCAPTCHA v2"
        data-testid="room-captcha-modal"
      >
        <header class="rc-modal-head">
          <div class="rc-modal-title-wrap">
            <span class="rc-modal-kicker">VERIFICACIÓN DE SEGURIDAD</span>
            <h3>Completa Google reCAPTCHA</h3>
          </div>
          <button
            type="button"
            class="rc-modal-close"
            disabled={isCreating}
            aria-label="Cancelar verificación"
            onclick={closeCaptchaModal}
          >
            ✕
          </button>
        </header>

        <div class="rc-modal-body is-center">
          {#if recaptchaSiteKey.trim()}
            <div class="recaptcha-widget-row">
              {#if !recaptchaIframeLoaded && !recaptchaLoadError}
                <span class="recaptcha-loading-note"
                  >Cargando casilla de seguridad de Google...</span
                >
              {/if}
              <div
                bind:this={recaptchaHostEl}
                class="recaptcha-box"
                data-testid="google-recaptcha-widget"
              ></div>
            </div>
            {#if recaptchaLoadError}
              <p class="captcha-error-text" role="alert">{recaptchaLoadError}</p>
              <button type="button" class="rc-retry-btn" onclick={retryRecaptchaWidget}>
                Reintentar casilla reCAPTCHA
              </button>
            {/if}
          {:else}
            <div class="recaptcha-dev-pill">
              <span class="dev-dot" aria-hidden="true"></span>
              <span>Google reCAPTCHA v2 en modo desarrollo local.</span>
            </div>
          {/if}

          {#if captchaError}
            <p class="captcha-error-text" role="alert">{captchaError}</p>
          {/if}
        </div>

        <footer class="rc-modal-foot is-split">
          <button
            type="button"
            class="rc-cancel-btn"
            disabled={isCreating}
            onclick={closeCaptchaModal}
          >
            Cancelar
          </button>
          <button
            type="button"
            class="rc-done-btn"
            disabled={isCreating || (Boolean(recaptchaSiteKey.trim()) && !recaptchaToken)}
            onclick={() => submitCreateRoom(recaptchaToken)}
          >
            {isCreating ? 'Creando...' : 'Abrir Sala'}
          </button>
        </footer>
      </div>
    </div>
  {/if}
</div>

<style>
  .creator-root {
    position: fixed;
    inset: 0;
    z-index: 10;
    width: 100%;
    height: 100dvh;
    overflow-y: auto;
    overflow-x: hidden;
    background-color: #0b111e;
    background: radial-gradient(circle at 50% 20%, #111a2e 0%, #070b14 100%);
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 10px;
    padding: 12px 18px;
    box-sizing: border-box;
    pointer-events: auto;
    user-select: none;
  }

  .top-header {
    display: flex;
    align-items: center;
    flex-shrink: 0;
  }

  .nav-pill-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0.95rem;
    background: #0a101a;
    border: 1px solid rgba(0, 229, 255, 0.35);
    border-radius: 9999px;
    color: #67e8f9;
    font-family: 'Chivo', sans-serif;
    font-size: 0.82rem;
    font-weight: 700;
    cursor: pointer;
  }

  .nav-pill-btn:hover {
    border-color: #00e5ff;
    color: #ffffff;
  }

  .back-arrow-svg {
    width: 1rem;
    height: 1rem;
  }

  .creator-card {
    width: min(94vw, 820px);
    max-width: 100%;
    min-width: 0;
    max-height: calc(100dvh - 68px);
    overflow-y: auto;
    overflow-x: hidden;
    background: #0a101a;
    border: 1px solid #00e5ff;
    border-radius: 8px;
    box-shadow: 0 18px 44px rgba(0, 0, 0, 0.65);
    padding: 16px 18px;
    margin: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-sizing: border-box;
  }

  .creator-err-banner {
    padding: 8px 12px;
    border-radius: 6px;
    background: #2b1118;
    border: 1px solid #ff4757;
    color: #ff98a3;
    font-size: 12px;
  }

  .card-header {
    border-bottom: 1px solid rgba(0, 229, 255, 0.16);
    padding-bottom: 10px;
  }

  .title-with-bar {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .accent-bar {
    width: 4px;
    height: 28px;
    background: #00e5ff;
    border-radius: 2px;
  }

  .card-title {
    margin: 0;
    font-family: 'Space Grotesk', sans-serif;
    font-size: 18px;
    font-weight: 800;
    color: #c3f5ff;
  }

  .card-subtitle {
    margin: 2px 0 0;
    font-size: 11.5px;
    color: #8fa0b5;
  }

  .columns-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }

  @media (max-width: 720px) {
    .columns-grid {
      grid-template-columns: 1fr;
    }
  }

  .config-column {
    background: #101827;
    border: 1px solid rgba(0, 229, 255, 0.18);
    border-radius: 8px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }

  .column-header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    padding-bottom: 7px;
  }

  .column-title {
    font-family: 'Space Grotesk', sans-serif;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #00e5ff;
  }

  .config-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .section-divider {
    height: 1px;
    background: rgba(255, 255, 255, 0.08);
  }

  .block-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .block-label {
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    font-weight: 700;
    color: #ffffff;
  }

  .room-type-grid {
    display: grid;
    grid-template-columns: 1fr 1.25fr;
    gap: 8px;
  }

  .type-btn {
    height: 36px;
    border-radius: 6px;
    border: 1px solid #263850;
    background: #0a101b;
    color: #9cb0ca;
    font-family: 'Space Grotesk', sans-serif;
    font-size: 11.5px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    cursor: pointer;
  }

  .type-btn.selected {
    border-color: #00e5ff;
    background: rgba(0, 229, 255, 0.16);
    color: #00e5ff;
  }

  .type-btn.ranked-opt.selected {
    border-color: #ffd700;
    background: rgba(255, 215, 0, 0.16);
    color: #ffd700;
  }

  .type-btn:disabled {
    opacity: 0.42;
    cursor: not-allowed;
  }

  .block-hint {
    font-family: 'JetBrains Mono', monospace;
    font-size: 10px;
    color: rgba(0, 229, 255, 0.7);
  }

  .styled-input,
  .styled-sub-input {
    width: 100%;
    height: 38px;
    padding: 0 12px;
    background: #09101c;
    border: 1px solid rgba(0, 229, 255, 0.3);
    border-radius: 6px;
    color: #00e5ff;
    font-family: 'Chivo', sans-serif;
    font-size: 13.5px;
    font-weight: 700;
    box-sizing: border-box;
  }

  .styled-input:focus-visible,
  .styled-sub-input:focus-visible,
  .rule-select-box:has(.rule-select:focus-visible),
  .launch-btn:focus-visible {
    border-color: var(--focus-ring-color, #00e5ff);
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }

  .param-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .param-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .param-name {
    font-size: 12px;
    font-weight: 700;
    color: #e2e8f0;
  }

  .toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .toggle-label {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 12.5px;
    color: #dbe7f5;
    cursor: pointer;
  }

  .label-with-tooltip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .info-help-icon {
    width: 14px;
    height: 14px;
    color: #67e8f9;
  }

  .stepper-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #09101c;
    border: 1px solid rgba(0, 229, 255, 0.28);
    border-radius: 6px;
    padding: 4px;
  }

  .stepper-btn {
    width: 34px;
    height: 32px;
    border-radius: 4px;
    border: 1px solid rgba(0, 229, 255, 0.25);
    background: #121e31;
    color: #00e5ff;
    font-size: 16px;
    font-weight: 800;
    cursor: pointer;
  }

  .stepper-display {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .stepper-num {
    font-family: 'JetBrains Mono', monospace;
    font-size: 15px;
    font-weight: 800;
    color: #ffffff;
  }

  .stepper-sub {
    font-size: 10px;
    color: #7d92b0;
  }

  .rules-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .rule-select-box {
    position: relative;
    display: flex;
    align-items: center;
    height: 38px;
    background: #09101c;
    border: 1px solid rgba(0, 229, 255, 0.28);
    border-radius: 6px;
    padding: 0 10px;
    gap: 6px;
  }
  @supports not selector(:has(*)) {
    .rule-select-box:focus-within {
      border-color: var(--focus-ring-color, #00e5ff);
      outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
      outline-offset: var(--focus-ring-offset, 2px);
      box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
    }
  }

  .rule-svg {
    width: 14px;
    height: 14px;
    color: #00e5ff;
    flex-shrink: 0;
  }

  .rule-select {
    flex: 1;
    background: #09101c;
    border: none;
    color: #ffffff;
    font-family: 'Space Grotesk', sans-serif;
    font-size: 12px;
    font-weight: 700;
    appearance: none;
    cursor: pointer;
  }

  .rule-select:focus-visible {
    outline: var(--focus-ring-width, 2px) solid transparent;
  }

  .rule-arrow {
    color: #00e5ff;
    font-size: 11px;
    pointer-events: none;
  }

  .rule-btn {
    height: 42px;
    border-radius: 6px;
    border: 1px solid rgba(0, 229, 255, 0.28);
    background: #09101c;
    color: #dbe7f5;
    padding: 4px 10px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    cursor: pointer;
  }

  .rule-btn.active-locked {
    border-color: #ffd700;
    color: #ffd700;
  }

  .lock-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11.5px;
    font-weight: 700;
  }

  .lock-tag {
    font-family: 'JetBrains Mono', monospace;
    font-size: 9px;
    opacity: 0.78;
  }

  .rule-btn.highlight {
    grid-column: span 2;
    flex-direction: row;
    gap: 7px;
    border-color: #00e5ff;
    color: #00e5ff;
    font-weight: 800;
    font-size: 12px;
  }

  .stadium-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .stadium-preview-box {
    position: relative;
    height: 152px;
    border-radius: 6px;
    border: 1px solid rgba(0, 229, 255, 0.35);
    overflow: hidden;
    cursor: pointer;
  }

  .stadium-overlay {
    position: absolute;
    inset: auto 0 0 0;
    padding: 6px 10px;
    background: linear-gradient(180deg, rgba(5, 8, 17, 0) 0%, rgba(5, 8, 17, 0.92) 100%);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .stadium-name {
    font-family: 'Space Grotesk', sans-serif;
    font-size: 12.5px;
    font-weight: 800;
    color: #ffffff;
  }

  .stadium-action-text {
    font-size: 10.5px;
    color: #00e5ff;
  }

  .advanced-toggle-btn {
    width: 100%;
    padding: 10px 14px;
    border: none;
    background: transparent;
    color: #e2e8f0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    cursor: pointer;
    text-align: left;
    transition: background 0.14s ease;
  }

  .advanced-toggle-btn:hover {
    background: rgba(0, 229, 255, 0.06);
  }

  .adv-left {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .adv-title {
    font-family: 'Space Grotesk', sans-serif;
    font-size: 12px;
    font-weight: 800;
    color: #c3f5ff;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .adv-summary-pill {
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.25);
    color: #94a3b8;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10px;
    font-weight: 600;
  }

  .recaptcha-widget-row {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 78px;
  }

  .recaptcha-loading-note {
    font-size: 0.74rem;
    font-weight: 700;
    color: #94a3b8;
  }

  .recaptcha-box {
    min-height: 78px;
  }

  .recaptcha-dev-pill {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 11px;
    border-radius: 6px;
    background: rgba(0, 229, 255, 0.08);
    border: 1px solid rgba(0, 229, 255, 0.28);
    color: #bae6fd;
    font-size: 11px;
    line-height: 1.35;
  }

  .dev-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #22c55e;
    flex-shrink: 0;
  }

  .captcha-error-text {
    margin: 0;
    font-size: 11.5px;
    font-weight: 700;
    color: #ff6b7a;
    line-height: 1.35;
  }

  .ranked-lock-hint {
    font-size: 0.68rem;
    color: #94a3b8;
    margin-top: 2px;
  }

  .param-sub {
    font-size: 0.68rem;
    color: #64748b;
    font-weight: 600;
  }

  .adv-chevron {
    font-size: 1rem;
    font-weight: 800;
    color: #00e5ff;
    margin-left: 4px;
  }

  .rc-retry-btn {
    padding: 6px 12px;
    border-radius: 7px;
    border: 1px solid rgba(0, 229, 255, 0.45);
    background: rgba(0, 229, 255, 0.14);
    color: #00e5ff;
    font-size: 0.74rem;
    font-weight: 800;
    cursor: pointer;
  }

  .footer-cta {
    display: flex;
  }

  .launch-btn {
    width: 100%;
    height: 44px;
    border: none;
    border-radius: 6px;
    background: #00e5ff;
    color: #050811;
    font-family: 'Space Grotesk', sans-serif;
    font-size: 14px;
    font-weight: 800;
    letter-spacing: 0.06em;
    cursor: pointer;
  }

  .launch-btn:hover:not(:disabled) {
    filter: brightness(1.1);
  }
  .rc-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 120;
    background: rgba(3, 7, 15, 0.86);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px;
  }

  .rc-modal-card {
    width: min(460px, 100%);
    max-height: 92dvh;
    background: rgba(10, 16, 28, 0.98);
    border: 1px solid rgba(56, 189, 248, 0.45);
    border-radius: 14px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    color: #f8fafc;
    box-shadow: 0 20px 56px rgba(0, 0, 0, 0.78);
    overflow-y: auto;
  }

  .rc-modal-card.is-captcha {
    width: min(390px, 100%);
    border-color: rgba(0, 229, 255, 0.6);
  }

  .rc-modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .rc-modal-kicker {
    display: block;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #00e5ff;
  }

  .rc-modal-head h3 {
    margin: 2px 0 0;
    font-size: 0.96rem;
    font-weight: 900;
  }

  .rc-modal-close {
    width: 30px;
    height: 30px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.32);
    background: rgba(15, 23, 42, 0.92);
    color: #cbd5e1;
    cursor: pointer;
    font-weight: 800;
  }

  .rc-modal-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .rc-modal-body.is-center {
    align-items: center;
    text-align: center;
    padding: 6px 0;
  }

  .rc-modal-foot {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .rc-modal-foot.is-split {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .rc-done-btn,
  .rc-cancel-btn {
    padding: 9px 14px;
    border-radius: 9px;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
    border: 1px solid transparent;
  }

  .rc-done-btn {
    background: linear-gradient(135deg, #00e5ff, #10b981);
    color: #04101a;
  }

  .rc-done-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .rc-cancel-btn {
    background: rgba(15, 23, 42, 0.92);
    border-color: rgba(148, 163, 184, 0.3);
    color: #cbd5e1;
  }

  /* ===== Mobile Landscape & Touch Adaptation (Fit 100% on 667x375 without scroll) ===== */
  @media (max-height: 540px), (max-width: 960px) {
    .creator-root {
      padding: max(4px, env(safe-area-inset-top, 4px)) max(8px, env(safe-area-inset-right, 8px))
        max(4px, env(safe-area-inset-bottom, 4px)) max(8px, env(safe-area-inset-left, 8px));
      gap: 4px;
      justify-content: center;
      overflow: hidden;
    }

    .top-header {
      margin: 0;
    }

    .nav-pill-btn {
      padding: 0.24rem 0.62rem;
      font-size: 0.72rem;
    }

    .creator-card {
      width: min(98vw, 760px);
      max-height: calc(100dvh - 42px);
      overflow-y: auto;
      padding: 7px 10px;
      margin: 0 auto;
      gap: 5px;
    }

    .ranked-lock-hint,
    .param-sub {
      display: none;
    }

    .config-column {
      padding: 6px 8px;
      gap: 5px;
    }

    .column-header,
    .card-subtitle,
    .section-divider,
    .stepper-sub,
    .stadium-action-text {
      display: none;
    }

    .card-header {
      padding-bottom: 3px;
    }

    .accent-bar {
      height: 16px;
    }

    .card-title {
      font-size: 13px;
    }

    .columns-grid {
      grid-template-columns: 1.15fr 0.85fr;
      gap: 7px;
    }

    .config-section {
      gap: 4px;
    }

    .block-label,
    .param-name,
    .toggle-label {
      font-size: 10.5px;
    }

    .type-btn {
      height: 28px;
      font-size: 11px;
    }

    .styled-input,
    .styled-sub-input {
      height: 28px;
      padding: 0 8px;
      font-size: 11.5px;
    }

    .stepper-box {
      padding: 2px 6px;
      height: 30px;
    }

    .stepper-btn {
      width: 24px;
      height: 24px;
      font-size: 13px;
    }

    .stepper-num {
      font-size: 13px;
    }

    .stadium-preview-box {
      height: 82px;
    }

    .advanced-toggle-btn {
      padding: 5px 8px;
      font-size: 11px;
    }

    .adv-summary-pill {
      display: none;
    }

    .launch-btn {
      min-height: 34px;
      height: 34px;
      font-size: 12px;
    }
  }

  @media (max-width: 560px) {
    .columns-grid {
      grid-template-columns: 1fr;
    }
    .stadium-preview-box {
      height: 76px;
    }
    .rules-grid {
      grid-template-columns: 1fr;
    }
    .rule-btn.highlight {
      grid-column: span 1;
    }
  }
</style>
