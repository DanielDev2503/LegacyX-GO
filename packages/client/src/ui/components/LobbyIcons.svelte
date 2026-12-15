<script lang="ts">
  export type LobbyIconName =
    | 'chat'
    | 'friends'
    | 'inbox'
    | 'settings'
    | 'inventory'
    | 'replays'
    | 'shop'
    | 'missions'
    | 'ranking'
    | 'club'
    | 'training'
    | 'campaign'
    | 'play';

  interface Props {
    name: LobbyIconName;
    size?: number;
    active?: boolean;
  }

  let { name, size = 20, active = false }: Props = $props();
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
    <path d="M3.2 19.2l1.8-4.5h8.4l1.8 4.5" fill="currentColor" fill-opacity={active ? 0.2 : 0.08} />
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
  {:else if name === 'settings'}
    <!-- Engranaje suave Lucide idéntico al HUD del partido -->
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  {:else if name === 'inventory'}
    <!-- Casillero táctico / maletín de equipamiento -->
    <path
      d="M8.5 6.5V4.4l1.2-1.2h4.6l1.2 1.2v2.1"
    />
    <polygon
      points="3.5,6.5 20.5,6.5 21.5,19.5 2.5,19.5"
      fill="currentColor"
      fill-opacity={active ? 0.25 : 0.1}
    />
    <line x1="3" y1="11.5" x2="21" y2="11.5" />
    <polygon points="12,9.3 14.1,11.5 12,13.7 9.9,11.5" fill="currentColor" fill-opacity="0.35" />
  {:else if name === 'replays'}
    <!-- Claqueta y visor cinematográfico de repeticiones -->
    <polygon points="3.5,5.5 20.5,5.5 20.5,9 3.5,9" fill="currentColor" fill-opacity={active ? 0.3 : 0.14} />
    <line x1="7.5" y1="5.5" x2="9.5" y2="9" />
    <line x1="13.5" y1="5.5" x2="15.5" y2="9" />
    <rect x="3.5" y="9" width="17" height="10.5" rx="1.8" fill="currentColor" fill-opacity={active ? 0.2 : 0.08} />
    <polygon points="10.2,11.6 15.2,14.2 10.2,16.8" fill="currentColor" fill-opacity="0.88" />
  {:else if name === 'shop'}
    <!-- Carrito Cyber-Pitch aerodinámico -->
    <polyline points="2.5,5 5.4,5 7.4,15 18.6,15 21,7.5 6.4,7.5" fill="currentColor" fill-opacity={active ? 0.24 : 0.1} />
    <line x1="10" y1="10.8" x2="17.2" y2="10.8" />
    <circle cx="8.8" cy="18.6" r="1.7" fill="currentColor" fill-opacity="0.3" />
    <circle cx="17.4" cy="18.6" r="1.7" fill="currentColor" fill-opacity="0.3" />
  {:else if name === 'missions'}
    <!-- Portapapeles de Objetivos y Checklist -->
    <rect x="5" y="4.5" width="14" height="16.5" rx="2" fill="currentColor" fill-opacity={active ? 0.24 : 0.1} />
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
    <polygon points="12,6.4 13,8.3 15,8.6 13.5,9.9 13.9,11.8 12,10.9 10.1,11.8 10.5,9.9 9,8.6 11,8.3" fill="currentColor" fill-opacity="0.7" />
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
    <rect x="3.2" y="5" width="17.6" height="12.5" rx="1.8" fill="currentColor" fill-opacity={active ? 0.22 : 0.08} />
    <line x1="12" y1="5" x2="12" y2="17.5" />
    <circle cx="12" cy="11.2" r="2.4" />
    <line x1="8" y1="20" x2="16" y2="20" />
  {:else if name === 'campaign'}
    <!-- Estandarte / copa de campaña -->
    <polygon points="5,4 19,4 19,19.5 12,15.2 5,19.5" fill="currentColor" fill-opacity={active ? 0.26 : 0.11} />
    <polygon points="12,7.2 13.4,10 16.5,10.4 14.2,12.5 14.8,15.5 12,14 9.2,15.5 9.8,12.5 7.5,10.4 10.6,10" fill="currentColor" fill-opacity="0.35" />
  {:else}
    <!-- Play / Estadio táctico + flecha de acción -->
    <rect x="2.8" y="4.8" width="18.4" height="14.4" rx="2.4" fill="currentColor" fill-opacity={active ? 0.22 : 0.1} />
    <line x1="12" y1="4.8" x2="12" y2="19.2" stroke-opacity="0.45" />
    <circle cx="12" cy="12" r="3.4" stroke-opacity="0.55" />
    <polygon points="9.8,8.8 15.8,12 9.8,15.2" fill="currentColor" fill-opacity="0.92" />
  {/if}
</svg>

<style>
  .lx-icon {
    display: block;
    flex-shrink: 0;
    transition: transform 0.16s ease, filter 0.16s ease;
  }

  .lx-icon.is-active {
    transform: scale(1.06);
  }
</style>
