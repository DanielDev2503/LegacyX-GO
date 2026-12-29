<script lang="ts">
  export type LobbyIconName =
    | 'chat'
    | 'friends'
    | 'inbox'
    | 'music_on'
    | 'music_off'
    | 'settings'
    | 'inventory'
    | 'replays'
    | 'shop'
    | 'missions'
    | 'ranking'
    | 'club'
    | 'training'
    | 'campaign'
    | 'play'
    | 'search'
    | 'bolt'
    | 'refresh'
    | 'plus'
    | 'upload'
    | 'download'
    | 'edit'
    | 'trash'
    | 'play_triangle'
    | 'trophy_elo'
    | 'ball_goals'
    | 'boot_assists'
    | 'glove_saves'
    | 'crown'
    | 'exit_door'
    | 'sliders'
    | 'bot_practice'
    | 'tutorial_target'
    | 'cat_frame'
    | 'cat_tag'
    | 'cat_avatar'
    | 'cat_ball'
    | 'cat_turbo'
    | 'cat_magnus'
    | 'cat_explosion'
    | 'cat_pitch';

  interface Props {
    name: LobbyIconName;
    size?: number;
    active?: boolean;
  }

  const { name, size = 20, active = false }: Props = $props();
</script>

<svg
  class="lx-icon"
  class:is-active={active}
  viewBox="0 0 24 24"
  width={size}
  height={size}
  fill="none"
  stroke="currentColor"
  stroke-width="1.85"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === 'chat'}
    <!-- Burbuja biselada Cyber-Pitch con pulso táctico -->
    <polygon
      points="3,5 21,5 21,16.5 13,16.5 8,20.5 8,16.5 3,16.5"
      fill="currentColor"
      fill-opacity={active ? 0.24 : 0.1}
    />
    <line x1="7.5" y1="9.5" x2="16.5" y2="9.5" />
    <line x1="7.5" y1="12.75" x2="13.5" y2="12.75" />
  {:else if name === 'friends'}
    <!-- Dos jugadores tácticos con hombro diagonal -->
    <circle cx="9.2" cy="7.5" r="3.1" fill="currentColor" fill-opacity={active ? 0.24 : 0.1} />
    <path
      d="M3.2 19.2l1.8-4.5h8.4l1.8 4.5"
      fill="currentColor"
      fill-opacity={active ? 0.2 : 0.08}
    />
    <circle cx="17" cy="8.4" r="2.3" />
    <path d="M15.8 13.5h3.2l1.8 4.2" />
  {:else if name === 'inbox'}
    <!-- Buzón táctico con sobre angular y sello -->
    <polygon
      points="3,5.5 21,5.5 21,18.5 3,18.5"
      fill="currentColor"
      fill-opacity={active ? 0.22 : 0.09}
    />
    <polyline points="3.6,6.4 12,13.4 20.4,6.4" />
    <line x1="3.6" y1="17.5" x2="8.8" y2="12.4" />
    <line x1="20.4" y1="17.5" x2="15.2" y2="12.4" />
  {:else if name === 'music_on'}
    <path d="M9 17.5V6.5l10-2v11" />
    <circle cx="6.8" cy="17.5" r="2.4" fill="currentColor" fill-opacity={active ? 0.36 : 0.16} />
    <circle cx="16.8" cy="15.5" r="2.4" fill="currentColor" fill-opacity={active ? 0.36 : 0.16} />
  {:else if name === 'music_off'}
    <path d="M9 14V6.5l10-2v9" stroke-opacity="0.6" />
    <circle cx="6.8" cy="17.5" r="2.2" stroke-opacity="0.65" />
    <circle cx="16.8" cy="15.5" r="2.2" stroke-opacity="0.65" />
    <line x1="3.5" y1="3.5" x2="20.5" y2="20.5" />
  {:else if name === 'settings'}
    <!-- Engranaje suave Lucide idéntico al HUD del partido -->
    <circle cx="12" cy="12" r="3" />
    <path
      d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"
    />
  {:else if name === 'inventory'}
    <!-- Casillero táctico / maletín de equipamiento -->
    <path d="M8.5 6.5V4.4l1.2-1.2h4.6l1.2 1.2v2.1" />
    <polygon
      points="3.5,6.5 20.5,6.5 21.5,19.5 2.5,19.5"
      fill="currentColor"
      fill-opacity={active ? 0.25 : 0.1}
    />
    <line x1="3" y1="11.5" x2="21" y2="11.5" />
    <polygon points="12,9.3 14.1,11.5 12,13.7 9.9,11.5" fill="currentColor" fill-opacity="0.35" />
  {:else if name === 'replays'}
    <!-- Claqueta y visor cinematográfico de repeticiones -->
    <polygon
      points="3.5,5.5 20.5,5.5 20.5,9 3.5,9"
      fill="currentColor"
      fill-opacity={active ? 0.3 : 0.14}
    />
    <line x1="7.5" y1="5.5" x2="9.5" y2="9" />
    <line x1="13.5" y1="5.5" x2="15.5" y2="9" />
    <rect
      x="3.5"
      y="9"
      width="17"
      height="10.5"
      rx="1.8"
      fill="currentColor"
      fill-opacity={active ? 0.2 : 0.08}
    />
    <polygon points="10.2,11.6 15.2,14.2 10.2,16.8" fill="currentColor" fill-opacity="0.88" />
  {:else if name === 'shop'}
    <!-- Carrito Cyber-Pitch aerodinámico -->
    <polyline
      points="2.5,5 5.4,5 7.4,15 18.6,15 21,7.5 6.4,7.5"
      fill="currentColor"
      fill-opacity={active ? 0.24 : 0.1}
    />
    <line x1="10" y1="10.8" x2="17.2" y2="10.8" />
    <circle cx="8.8" cy="18.6" r="1.7" fill="currentColor" fill-opacity="0.3" />
    <circle cx="17.4" cy="18.6" r="1.7" fill="currentColor" fill-opacity="0.3" />
  {:else if name === 'missions'}
    <!-- Portapapeles de Objetivos y Checklist -->
    <rect
      x="5"
      y="4.5"
      width="14"
      height="16.5"
      rx="2"
      fill="currentColor"
      fill-opacity={active ? 0.24 : 0.1}
    />
    <path d="M9 4.5V3.2h6v1.3" />
    <rect x="8.5" y="2.8" width="7" height="2.6" rx="0.8" />
    <polyline points="8.2,10.2 9.8,11.8 12.6,9" />
    <line x1="14.2" y1="10.8" x2="16.4" y2="10.8" />
    <polyline points="8.2,15.2 9.8,16.8 12.6,14" />
    <line x1="14.2" y1="15.8" x2="16.4" y2="15.8" />
  {:else if name === 'ranking'}
    <!-- Trofeo competitivo de liga con corona y estrella -->
    <path
      d="M6.8 4.2h10.4v5.6c0 3-2.3 5.4-5.2 5.4S6.8 12.8 6.8 9.8V4.2z"
      fill="currentColor"
      fill-opacity={active ? 0.28 : 0.13}
    />
    <path d="M6.8 5.6H4v2.3c0 1.6 1.2 2.9 2.8 2.9" />
    <path d="M17.2 5.6H20v2.3c0 1.6-1.2 2.9-2.8 2.9" />
    <polygon
      points="12,6.4 13,8.3 15,8.6 13.5,9.9 13.9,11.8 12,10.9 10.1,11.8 10.5,9.9 9,8.6 11,8.3"
      fill="currentColor"
      fill-opacity="0.7"
    />
    <line x1="12" y1="15.2" x2="12" y2="18.6" />
    <polygon points="7.6,18.6 16.4,18.6 17.8,21 6.2,21" fill="currentColor" fill-opacity="0.26" />
  {:else if name === 'club'}
    <!-- Escudo heráldico de club con corona superior y emblema -->
    <polyline points="7.5,5.2 9.5,3 12,4.8 14.5,3 16.5,5.2" />
    <polygon
      points="4.8,5.4 19.2,5.4 19.2,13.8 12,21 4.8,13.8"
      fill="currentColor"
      fill-opacity={active ? 0.28 : 0.12}
    />
    <polygon points="12,8.4 15.2,12 12,15.6 8.8,12" fill="currentColor" fill-opacity="0.34" />
    <line x1="12" y1="8.4" x2="12" y2="15.6" />
  {:else if name === 'training'}
    <!-- Silbato / marcador táctico de entrenamiento -->
    <rect
      x="3.2"
      y="5"
      width="17.6"
      height="12.5"
      rx="1.8"
      fill="currentColor"
      fill-opacity={active ? 0.22 : 0.08}
    />
    <line x1="12" y1="5" x2="12" y2="17.5" />
    <circle cx="12" cy="11.2" r="2.4" />
    <line x1="8" y1="20" x2="16" y2="20" />
  {:else if name === 'campaign'}
    <!-- Estandarte / copa de campaña -->
    <polygon
      points="5,4 19,4 19,19.5 12,15.2 5,19.5"
      fill="currentColor"
      fill-opacity={active ? 0.26 : 0.11}
    />
    <polygon
      points="12,7.2 13.4,10 16.5,10.4 14.2,12.5 14.8,15.5 12,14 9.2,15.5 9.8,12.5 7.5,10.4 10.6,10"
      fill="currentColor"
      fill-opacity="0.35"
    />
  {:else if name === 'search'}
    <circle cx="10.5" cy="10.5" r="6" fill="currentColor" fill-opacity={active ? 0.2 : 0.06} />
    <line x1="15" y1="15" x2="20.2" y2="20.2" />
  {:else if name === 'bolt'}
    <polygon
      points="13.2,2.5 5.8,13 11.4,13 10.4,21.5 18.2,10.8 12.6,10.8"
      fill="currentColor"
      fill-opacity={active ? 0.32 : 0.14}
    />
  {:else if name === 'refresh'}
    <path d="M20 7.5a8.5 8.5 0 0 0-14.8-2.3L3.5 7" />
    <polyline points="3.5,3.2 3.5,7 7.3,7" />
    <path d="M4 16.5a8.5 8.5 0 0 0 14.8 2.3l1.7-1.8" />
    <polyline points="20.5,20.8 20.5,17 16.7,17" />
  {:else if name === 'plus'}
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  {:else if name === 'upload'}
    <path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
    <polyline points="7.5,9.5 12,5 16.5,9.5" />
    <line x1="12" y1="5" x2="12" y2="15.5" />
  {:else if name === 'download'}
    <path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
    <polyline points="7.5,10.5 12,15 16.5,10.5" />
    <line x1="12" y1="4.5" x2="12" y2="15" />
  {:else if name === 'edit'}
    <path
      d="M4 16.8V20h3.2L18.4 8.8l-3.2-3.2L4 16.8z"
      fill="currentColor"
      fill-opacity={active ? 0.24 : 0.1}
    />
    <line x1="13.8" y1="7" x2="17" y2="10.2" />
  {:else if name === 'trash'}
    <polyline points="4.5,6.5 19.5,6.5" />
    <path d="M9.5 6.5V4.4h5v2.1" />
    <polygon
      points="6.2,6.5 17.8,6.5 16.8,19.8 7.2,19.8"
      fill="currentColor"
      fill-opacity={active ? 0.22 : 0.08}
    />
    <line x1="10.2" y1="10.2" x2="10.2" y2="16.2" />
    <line x1="13.8" y1="10.2" x2="13.8" y2="16.2" />
  {:else if name === 'play_triangle'}
    <polygon points="7,4.8 19.2,12 7,19.2" fill="currentColor" fill-opacity="0.88" />
  {:else if name === 'trophy_elo'}
    <path
      d="M7 4h10v5.5a5 5 0 0 1-10 0V4z"
      fill="currentColor"
      fill-opacity={active ? 0.3 : 0.14}
    />
    <path d="M7 5.5H4.2v2.2c0 1.5 1.2 2.7 2.8 2.7" />
    <path d="M17 5.5h2.8v2.2c0 1.5-1.2 2.7-2.8 2.7" />
    <line x1="12" y1="14.5" x2="12" y2="18.5" />
    <polygon points="8,18.5 16,18.5 17.4,20.8 6.6,20.8" fill="currentColor" fill-opacity="0.28" />
  {:else if name === 'ball_goals'}
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity={active ? 0.24 : 0.1} />
    <polygon
      points="12,8.4 15.2,10.7 14,14.4 10,14.4 8.8,10.7"
      fill="currentColor"
      fill-opacity="0.45"
    />
    <line x1="12" y1="3.6" x2="12" y2="8.4" />
    <line x1="15.2" y1="10.7" x2="19.8" y2="9.2" />
    <line x1="8.8" y1="10.7" x2="4.2" y2="9.2" />
    <line x1="14" y1="14.4" x2="16.8" y2="18.6" />
    <line x1="10" y1="14.4" x2="7.2" y2="18.6" />
  {:else if name === 'boot_assists'}
    <path
      d="M4.5 15.5V9.5l3.8 1.5L11 7.2l2.4 2.5 5.2 2.2c1.2.5 1.9 1.3 1.9 2.6v1H4.5z"
      fill="currentColor"
      fill-opacity={active ? 0.28 : 0.12}
    />
    <line x1="6.5" y1="18.2" x2="6.5" y2="16" />
    <line x1="11.5" y1="18.2" x2="11.5" y2="16" />
    <line x1="16.8" y1="18.2" x2="16.8" y2="16" />
  {:else if name === 'glove_saves'}
    <path
      d="M7.2 14.5V7.8a1.2 1.2 0 0 1 2.4 0v3.2V5.4a1.2 1.2 0 0 1 2.4 0v5.6V6a1.2 1.2 0 0 1 2.4 0v5.2V8.2a1.2 1.2 0 0 1 2.4 0v6.8c0 2.9-2.1 5-5 5H11c-2.6 0-4.4-1.6-4.8-4l-.6-3.2a1.2 1.2 0 0 1 2.2-.8z"
      fill="currentColor"
      fill-opacity={active ? 0.26 : 0.12}
    />
  {:else if name === 'crown'}
    <path
      d="M3.5 18.2h17v1.8h-17v-1.8zm0-2l2.1-8.8 4.2 3.8L12 4.8l2.2 6.4 4.2-3.8 2.1 8.8H3.5z"
      fill="currentColor"
      fill-opacity={active ? 0.42 : 0.2}
    />
  {:else if name === 'exit_door'}
    <path d="M10 4.5H5.8A1.8 1.8 0 0 0 4 6.3v11.4a1.8 1.8 0 0 0 1.8 1.8H10" />
    <polyline points="15,8 19.5,12 15,16" />
    <line x1="9.2" y1="12" x2="19" y2="12" />
  {:else if name === 'sliders'}
    <line x1="4" y1="7" x2="20" y2="7" />
    <circle cx="9" cy="7" r="2.2" fill="currentColor" fill-opacity="0.3" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <circle cx="15.5" cy="12" r="2.2" fill="currentColor" fill-opacity="0.3" />
    <line x1="4" y1="17" x2="20" y2="17" />
    <circle cx="11" cy="17" r="2.2" fill="currentColor" fill-opacity="0.3" />
  {:else if name === 'bot_practice'}
    <rect
      x="3.5"
      y="4.5"
      width="17"
      height="12.5"
      rx="2.2"
      fill="currentColor"
      fill-opacity={active ? 0.24 : 0.1}
    />
    <line x1="12" y1="4.5" x2="12" y2="17" stroke-opacity="0.55" />
    <circle cx="8.2" cy="10.8" r="1.8" fill="currentColor" fill-opacity="0.45" />
    <circle cx="15.8" cy="10.8" r="1.8" />
    <line x1="7.5" y1="20" x2="16.5" y2="20" />
  {:else if name === 'tutorial_target'}
    <circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity={active ? 0.2 : 0.08} />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    <line x1="12" y1="2.8" x2="12" y2="5.5" />
    <line x1="12" y1="18.5" x2="12" y2="21.2" />
    <line x1="2.8" y1="12" x2="5.5" y2="12" />
    <line x1="18.5" y1="12" x2="21.2" y2="12" />
  {:else if name === 'cat_frame'}
    <polygon
      points="12,3 20.5,7.8 20.5,16.2 12,21 3.5,16.2 3.5,7.8"
      fill="currentColor"
      fill-opacity={active ? 0.24 : 0.1}
    />
    <circle cx="12" cy="12" r="4.2" />
  {:else if name === 'cat_tag'}
    <path
      d="M4 12.2V5.5h6.7l8.8 8.8-6.7 6.7L4 12.2z"
      fill="currentColor"
      fill-opacity={active ? 0.24 : 0.1}
    />
    <circle cx="8.2" cy="9.2" r="1.3" fill="currentColor" />
  {:else if name === 'cat_avatar'}
    <circle cx="12" cy="8.5" r="3.4" fill="currentColor" fill-opacity={active ? 0.26 : 0.12} />
    <path d="M5.5 19.2c1.1-3.3 3.4-5 6.5-5s5.4 1.7 6.5 5" />
  {:else if name === 'cat_ball'}
    <circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity={active ? 0.24 : 0.1} />
    <polygon points="12,8.5 15,10.8 13.8,14.2 10.2,14.2 9,10.8" />
  {:else if name === 'cat_turbo'}
    <polygon
      points="13.5,3 6,13 11.4,13 10.2,21 18,10.5 12.6,10.5"
      fill="currentColor"
      fill-opacity={active ? 0.3 : 0.12}
    />
  {:else if name === 'cat_magnus'}
    <path d="M4.5 17.5c2.2-6.8 6.8-10.2 14-10.5" />
    <polyline points="14.5,4.2 18.8,7 15.2,10.6" />
    <circle cx="6.2" cy="17.5" r="2.2" fill="currentColor" fill-opacity="0.32" />
  {:else if name === 'cat_explosion'}
    <polygon
      points="12,3 14.4,8.2 20,6.8 16.2,11.6 21,15.5 15.2,16 14.5,21 11.5,16.5 6,19 8.4,13.8 3.5,10.8 9,9.2"
      fill="currentColor"
      fill-opacity={active ? 0.28 : 0.12}
    />
  {:else if name === 'cat_pitch'}
    <rect
      x="3"
      y="5"
      width="18"
      height="14"
      rx="1.6"
      fill="currentColor"
      fill-opacity={active ? 0.22 : 0.08}
    />
    <line x1="12" y1="5" x2="12" y2="19" />
    <circle cx="12" cy="12" r="2.8" />
    <rect x="3" y="8.8" width="3" height="6.4" />
    <rect x="18" y="8.8" width="3" height="6.4" />
  {:else}
    <!-- Play / Estadio táctico + flecha de acción -->
    <rect
      x="2.8"
      y="4.8"
      width="18.4"
      height="14.4"
      rx="2.4"
      fill="currentColor"
      fill-opacity={active ? 0.22 : 0.1}
    />
    <line x1="12" y1="4.8" x2="12" y2="19.2" stroke-opacity="0.45" />
    <circle cx="12" cy="12" r="3.4" stroke-opacity="0.55" />
    <polygon points="9.8,8.8 15.8,12 9.8,15.2" fill="currentColor" fill-opacity="0.92" />
  {/if}
</svg>

<style>
  .lx-icon {
    display: block;
    flex-shrink: 0;
    transition:
      transform 0.16s ease,
      filter 0.16s ease;
  }

  .lx-icon.is-active {
    transform: scale(1.06);
  }
</style>
