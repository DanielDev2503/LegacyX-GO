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
    <!-- Engranaje octogonal técnico -->
    <path
      d="M12 2.8l2 1.2 2.3-.2 1.1 2 2 1.1-.2 2.3 1.2 2-1.2 2 .2 2.3-2 1.1-1.1 2-2.3-.2-2 1.2-2-1.2-2.3.2-1.1-2-2-1.1.2-2.3-1.2-2 1.2-2-.2-2.3 2-1.1 1.1-2 2.3.2z"
      fill="currentColor"
      fill-opacity={active ? 0.22 : 0.08}
    />
    <circle cx="12" cy="12" r="3.2" />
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
    <!-- Cámara cinematográfica de 2 carretes fiel al boceto -->
    <circle cx="8" cy="7.2" r="2.7" fill="currentColor" fill-opacity={active ? 0.26 : 0.1} />
    <circle cx="13.8" cy="7.6" r="2.3" fill="currentColor" fill-opacity={active ? 0.26 : 0.1} />
    <rect x="4" y="10.5" width="11.5" height="8" rx="1.6" fill="currentColor" fill-opacity={active ? 0.28 : 0.12} />
    <polygon points="15.5,12.5 21,9.8 21,18.8 15.5,16.5" fill="currentColor" fill-opacity={active ? 0.28 : 0.14} />
    <circle cx="9.6" cy="14.5" r="1.4" />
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
    <!-- Trofeo competitivo de liga -->
    <path
      d="M7 4.2h10v5.4c0 2.9-2.2 5.2-5 5.2s-5-2.3-5-5.2V4.2z"
      fill="currentColor"
      fill-opacity={active ? 0.28 : 0.12}
    />
    <path d="M7 5.8H4.2v2.4c0 1.6 1.2 2.8 2.8 2.8" />
    <path d="M17 5.8h2.8v2.4c0 1.6-1.2 2.8-2.8 2.8" />
    <line x1="12" y1="14.8" x2="12" y2="18.5" />
    <polygon points="8,18.5 16,18.5 17.5,20.8 6.5,20.8" fill="currentColor" fill-opacity="0.24" />
  {:else if name === 'club'}
    <!-- Escudo pentagonal heráldico fiel al boceto -->
    <polygon
      points="5,4.2 19,4.2 19,13.6 12,20.5 5,13.6"
      fill="currentColor"
      fill-opacity={active ? 0.28 : 0.12}
    />
    <polyline points="8.5,10.2 12,13.5 15.5,10.2" />
    <line x1="12" y1="6.8" x2="12" y2="13.2" />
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
    <!-- Play / Balón energético Cyber-Pitch -->
    <circle cx="12" cy="12" r="8.8" fill="currentColor" fill-opacity={active ? 0.26 : 0.12} />
    <polygon points="10,8.2 16.4,12 10,15.8" fill="currentColor" fill-opacity="0.9" />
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
