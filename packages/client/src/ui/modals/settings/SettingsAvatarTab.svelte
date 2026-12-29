<script lang="ts">
  import { gameUI } from '../../state/gameUI.svelte.js';
  import { userProfile } from '../../state/userProfile.svelte.js';
  import { soundFX } from '../../../audio/SoundFX.js';
  import { EMOJI_CATALOG } from '../../utils/constants.js';
  import { tooltip } from '../../actions/tooltip.js';
  import EmojiPickerPopover from '../../components/EmojiPickerPopover.svelte';
  import GuestLockCard from './GuestLockCard.svelte';

  let initialsInput = $state(gameUI.avatarMode === 'letters' ? gameUI.avatarValue : '10');
  let selectedEmoji = $state(gameUI.avatarMode === 'emoji' ? gameUI.avatarValue : '⚽');
  let avatarFormat = $state<'letters' | 'emoji'>(gameUI.avatarMode);
  let newTriggerWord = $state('');
  let newTriggerEmoji = $state<string>(EMOJI_CATALOG[0] || '⚽');
  const EMOJI_PALETTE = EMOJI_CATALOG;

  function setAvatarMode(mode: 'letters' | 'emoji') {
    soundFX.playUIClick();
    avatarFormat = mode;
    gameUI.avatarMode = mode;
    if (mode === 'letters') {
      const clean =
        initialsInput.trim().toUpperCase().slice(0, 2) ||
        (gameUI.nickname ? gameUI.nickname.trim().slice(0, 2).toUpperCase() : '10');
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
      const clean =
        initialsInput ||
        (gameUI.nickname ? gameUI.nickname.trim().slice(0, 2).toUpperCase() : '10');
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

  function addEmoteTrigger() {
    const word = newTriggerWord
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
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
</script>

<div class="tab-pane">
  <div class="section-header-row">
    <h3 class="section-heading">Avatar y emotes</h3>
  </div>

  <div class="settings-scroll-area">
    {#if !userProfile.isAuthenticated}
      <GuestLockCard
        sectionLabel="Avatar y emotes"
        description="Inicia sesión o crea una cuenta para configurar tu avatar en cancha y tus disparadores de emotes rápidos."
      />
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
                use:tooltip={'Al escribir un comando (ej. gol), verás el emote flotante sobre el disco y el texto se ocultará del feed de chat.'}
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
          <span class="triggers-subtitle"
            >Comandos de texto que invocan globos animados en cancha</span
          >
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
                          const clean = (e.currentTarget as HTMLInputElement).value
                            .trim()
                            .toLowerCase()
                            .replace(/[^a-z0-9]/g, '');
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
