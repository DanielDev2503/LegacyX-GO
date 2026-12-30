<script module>
  let nextAvatarUid = 0;
</script>

<script lang="ts">
  import { getAvatarPresetById } from '../config/avatarPresets.js';
  import { getFrameById } from '../config/cosmeticsCatalog.js';

  interface Props {
    avatarUrl?: string | null;
    avatarPresetId?: string | null;
    fallbackText?: string;
    frameId?: string | null;
    level?: number;
    prestige?: number;
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
    showLevelBadge?: boolean;
    animate?: boolean;
    clickable?: boolean;
    onclick?: (e: MouseEvent) => void;
    ariaLabel?: string;
  }

  const {
    avatarUrl = null,
    avatarPresetId = 'preset_cyber_01',
    fallbackText = 'LX',
    frameId = 'frame_default',
    level = 1,
    prestige = 0,
    size = 'md',
    showLevelBadge = false,
    animate = true,
    clickable = false,
    onclick = undefined,
    ariaLabel = 'Avatar del jugador'
  }: Props = $props();

  const uid = ++nextAvatarUid;

  let imgFailed = $state(false);
  let lastUrl = $state<string | null>(null);

  $effect(() => {
    if (avatarUrl !== lastUrl) {
      lastUrl = avatarUrl ?? null;
      imgFailed = false;
    }
  });

  const preset = $derived(getAvatarPresetById(avatarPresetId));
  const frame = $derived(getFrameById(frameId));
  const showCustomImg = $derived(Boolean(avatarUrl && !imgFailed));
  const sizePx = $derived(
    size === 'xs' ? 24 : size === 'sm' ? 32 : size === 'md' ? 42 : size === 'lg' ? 60 : 88
  );
  const badgeLabel = $derived(prestige > 0 ? `P${prestige}·${level}` : `${level}`);
  const monogram = $derived(
    fallbackText && !avatarPresetId ? fallbackText.slice(0, 2).toUpperCase() : preset.badgeText
  );
</script>

{#snippet avatarBody()}
  <span class="avatar-stack size-{size}" class:has-badge={showLevelBadge}>
    <span
      class="avatar-shell size-{size}"
      class:is-animated={animate && frame.animated}
      class:is-legendary={frame.rarity === 'legendary' || frame.rarity === 'event'}
      style:--frame-color={frame.accentColor}
      style:--frame-secondary={frame.secondaryColor || frame.accentColor}
      style:--avatar-size="{sizePx}px"
    >
      <span class="avatar-inner">
        {#if showCustomImg}
          <img
            src={avatarUrl!}
            alt={ariaLabel}
            class="avatar-img"
            onerror={() => {
              imgFailed = true;
            }}
          />
        {:else}
          <svg viewBox="0 0 64 64" class="avatar-svg" aria-hidden="true">
            <defs>
              <radialGradient id="avBg-{uid}" cx="35%" cy="28%" r="75%">
                <stop offset="0%" stop-color={preset.accent} stop-opacity="0.28" />
                <stop offset="48%" stop-color={preset.bgStart} />
                <stop offset="100%" stop-color={preset.bgEnd} />
              </radialGradient>
              <linearGradient id="avEm-{uid}" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="0.92" />
                <stop offset="45%" stop-color={preset.accent} />
                <stop offset="100%" stop-color={preset.secondaryAccent} />
              </linearGradient>
            </defs>

            <!-- Base radial depth + cyber pitch ring -->
            <rect width="64" height="64" rx="32" fill="url(#avBg-{uid})" />
            <circle
              cx="32"
              cy="32"
              r="27"
              fill="none"
              stroke={preset.accent}
              stroke-opacity="0.22"
              stroke-width="1"
              stroke-dasharray="3 2.5"
            />
            <circle
              cx="32"
              cy="32"
              r="22"
              fill="none"
              stroke={preset.secondaryAccent}
              stroke-opacity="0.26"
              stroke-width="1"
            />
            <line
              x1="8"
              y1="32"
              x2="56"
              y2="32"
              stroke={preset.accent}
              stroke-opacity="0.14"
              stroke-width="1"
            />
            <line
              x1="32"
              y1="8"
              x2="32"
              y2="56"
              stroke={preset.accent}
              stroke-opacity="0.14"
              stroke-width="1"
            />

            <!-- Bespoke Multi-Layer Emblem per Preset Motif -->
            {#if preset.motif === 'striker'}
              <polygon
                points="32,8 52,22 46,50 32,56 18,50 12,22"
                fill={preset.accent}
                fill-opacity="0.12"
                stroke={preset.accent}
                stroke-width="1.6"
              />
              <path
                d="M16 25 L32 15 L48 25 L43 32 L32 25 L21 32 Z"
                fill="url(#avEm-{uid})"
                fill-opacity="0.45"
                stroke={preset.accent}
                stroke-width="1.5"
              />
              <path
                d="M22 45 L32 37 L42 45"
                fill="none"
                stroke="#ffffff"
                stroke-opacity="0.7"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            {:else if preset.motif === 'keeper'}
              <path
                d="M15 17 L32 10 L49 17 L47 38 L32 54 L17 38 Z"
                fill={preset.accent}
                fill-opacity="0.16"
                stroke="url(#avEm-{uid})"
                stroke-width="2"
              />
              <path
                d="M21 22 L32 16 L43 22 L41 36 L32 47 L23 36 Z"
                fill={preset.bgEnd}
                fill-opacity="0.75"
                stroke={preset.secondaryAccent}
                stroke-opacity="0.65"
                stroke-width="1.2"
              />
              <circle cx="15" cy="17" r="2" fill="#ffffff" />
              <circle cx="49" cy="17" r="2" fill="#ffffff" />
            {:else if preset.motif === 'captain'}
              <path
                d="M14 43 L16 20 L25 29 L32 13 L39 29 L48 20 L50 43 Z"
                fill="url(#avEm-{uid})"
                fill-opacity="0.34"
                stroke={preset.accent}
                stroke-width="1.9"
                stroke-linejoin="round"
              />
              <path
                d="M16 47 Q32 53 48 47"
                fill="none"
                stroke={preset.secondaryAccent}
                stroke-width="2.4"
                stroke-linecap="round"
              />
              <polygon points="32,10 35,14 32,18 29,14" fill="#ffffff" />
              <circle cx="16" cy="19" r="2" fill={preset.secondaryAccent} />
              <circle cx="48" cy="19" r="2" fill={preset.secondaryAccent} />
            {:else if preset.motif === 'wing'}
              <path
                d="M8 20 L26 24 L20 35 L9 32 Z M56 20 L38 24 L44 35 L55 32 Z"
                fill="url(#avEm-{uid})"
                fill-opacity="0.4"
                stroke={preset.accent}
                stroke-width="1.6"
              />
              <path
                d="M13 42 L25 36 L32 14 L39 36 L51 42 L32 51 Z"
                fill={preset.secondaryAccent}
                fill-opacity="0.18"
                stroke="#ffffff"
                stroke-opacity="0.65"
                stroke-width="1.3"
              />
            {:else if preset.motif === 'droid'}
              <rect
                x="14"
                y="15"
                width="36"
                height="34"
                rx="9"
                fill={preset.accent}
                fill-opacity="0.14"
                stroke="url(#avEm-{uid})"
                stroke-width="1.8"
              />
              <path
                d="M17 26 L27 26 L30 22 L34 22 L37 26 L47 26"
                fill="none"
                stroke="#ffffff"
                stroke-opacity="0.7"
                stroke-width="1.5"
              />
              <circle cx="21" cy="21" r="2.2" fill={preset.secondaryAccent} />
              <circle cx="43" cy="21" r="2.2" fill={preset.secondaryAccent} />
              <line
                x1="22"
                y1="45"
                x2="42"
                y2="45"
                stroke={preset.accent}
                stroke-width="2"
                stroke-linecap="round"
              />
            {:else if preset.motif === 'volt'}
              <polygon
                points="35,9 20,33 30,33 27,54 45,28 34,28"
                fill="url(#avEm-{uid})"
                fill-opacity="0.38"
                stroke={preset.accent}
                stroke-width="1.8"
                stroke-linejoin="round"
              />
              <circle cx="15" cy="19" r="2.3" fill={preset.secondaryAccent} />
              <circle cx="49" cy="45" r="2.3" fill={preset.secondaryAccent} />
              <path
                d="M14 41 Q10 32 15 22 M50 23 Q54 32 49 42"
                fill="none"
                stroke={preset.secondaryAccent}
                stroke-opacity="0.6"
                stroke-width="1.5"
              />
            {:else if preset.motif === 'phantom'}
              <path
                d="M16 46 L18 22 L32 11 L46 22 L48 46 L38 40 L32 48 L26 40 Z"
                fill={preset.accent}
                fill-opacity="0.18"
                stroke={preset.accent}
                stroke-width="1.8"
              />
              <polygon points="21,24 30,27 23,30" fill="#ffffff" fill-opacity="0.85" />
              <polygon points="43,24 34,27 41,30" fill="#ffffff" fill-opacity="0.85" />
            {:else if preset.motif === 'hawk'}
              <path
                d="M10 18 L24 20 L32 10 L40 20 L54 18 L46 34 L32 52 L18 34 Z"
                fill="url(#avEm-{uid})"
                fill-opacity="0.28"
                stroke={preset.accent}
                stroke-width="1.8"
                stroke-linejoin="round"
              />
              <path
                d="M19 25 L32 19 L45 25 L32 44 Z"
                fill={preset.bgEnd}
                fill-opacity="0.7"
                stroke={preset.secondaryAccent}
                stroke-width="1.2"
              />
            {:else if preset.motif === 'nova'}
              <ellipse
                cx="32"
                cy="32"
                rx="23"
                ry="9"
                transform="rotate(-28 32 32)"
                fill="none"
                stroke={preset.secondaryAccent}
                stroke-width="1.8"
                stroke-opacity="0.75"
              />
              <ellipse
                cx="32"
                cy="32"
                rx="23"
                ry="9"
                transform="rotate(28 32 32)"
                fill="none"
                stroke={preset.accent}
                stroke-width="1.8"
                stroke-opacity="0.75"
              />
              <polygon
                points="32,12 37,27 52,32 37,37 32,52 27,37 12,32 27,27"
                fill="url(#avEm-{uid})"
                fill-opacity="0.34"
                stroke="#ffffff"
                stroke-opacity="0.7"
                stroke-width="1.2"
              />
            {:else}
              <!-- legend -->
              <polygon
                points="32,9 51,21 47,45 32,55 17,45 13,21"
                fill="url(#avEm-{uid})"
                fill-opacity="0.24"
                stroke={preset.accent}
                stroke-width="2"
              />
              <path
                d="M13 38 Q16 50 30 53 M51 38 Q48 50 34 53"
                fill="none"
                stroke={preset.secondaryAccent}
                stroke-width="2.4"
                stroke-linecap="round"
              />
              <polygon
                points="32,12 35,19 42,19 36,23 38,30 32,26 26,30 28,23 22,19 29,19"
                fill="#ffffff"
                fill-opacity="0.35"
              />
            {/if}

            <!-- Upper Specular Gloss Arc -->
            <path
              d="M14 17 A24 24 0 0 1 50 17"
              fill="none"
              stroke="#ffffff"
              stroke-opacity="0.32"
              stroke-width="2"
              stroke-linecap="round"
            />

            <!-- Integrated Crisp Monogram Plate -->
            <rect
              x="18"
              y="24"
              width="28"
              height="16"
              rx="8"
              fill="#050a14"
              fill-opacity="0.78"
              stroke={preset.accent}
              stroke-opacity="0.6"
              stroke-width="1"
            />
            <text
              x="32"
              y="33.5"
              text-anchor="middle"
              dominant-baseline="middle"
              fill="#f8fafc"
              font-family="'Space Grotesk', system-ui, sans-serif"
              font-size="11.5"
              font-weight="900"
              letter-spacing="0.04em"
            >
              {monogram}
            </text>
          </svg>
        {/if}
      </span>

      <!-- Intricate Ornate SVG Frame Overlay -->
      <svg
        viewBox="-24 -24 148 148"
        class="avatar-frame-svg"
        class:frame-spin={frame.id === 'frame_prestige_prism' ||
          frame.id === 'frame_curve_master' ||
          frame.id === 'frame_solar_flare'}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="frMain-{uid}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.9" />
            <stop offset="32%" stop-color={frame.accentColor} />
            <stop offset="100%" stop-color={frame.secondaryColor || frame.accentColor} />
          </linearGradient>
          <linearGradient id="frDark-{uid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#1e293b" />
            <stop offset="100%" stop-color="#070d18" />
          </linearGradient>
        </defs>

        <!-- Base Metallic Bevel Ring -->
        <circle
          cx="50"
          cy="50"
          r="50.5"
          fill="none"
          stroke="url(#frDark-{uid})"
          stroke-width="5.5"
        />
        <circle cx="50" cy="50" r="50.5" fill="none" stroke="url(#frMain-{uid})" stroke-width="3" />

        {#if frame.id === 'frame_cyan_grid'}
          <!-- Octagonal HUD Scanner Frame + Circuit Nodes -->
          <polygon
            points="50,-8 91,9 108,50 91,91 50,108 9,91 -8,50 9,9"
            fill="none"
            stroke="url(#frMain-{uid})"
            stroke-width="2.4"
            stroke-linejoin="round"
          />
          <circle
            cx="50"
            cy="50"
            r="55"
            fill="none"
            stroke={frame.accentColor}
            stroke-opacity="0.5"
            stroke-width="1.6"
            stroke-dasharray="6 4"
          />
          <circle
            cx="50"
            cy="-8"
            r="3"
            fill="#ffffff"
            stroke={frame.accentColor}
            stroke-width="1.4"
          />
          <circle
            cx="108"
            cy="50"
            r="3"
            fill="#ffffff"
            stroke={frame.accentColor}
            stroke-width="1.4"
          />
          <circle
            cx="50"
            cy="108"
            r="3"
            fill="#ffffff"
            stroke={frame.accentColor}
            stroke-width="1.4"
          />
          <circle
            cx="-8"
            cy="50"
            r="3"
            fill="#ffffff"
            stroke={frame.accentColor}
            stroke-width="1.4"
          />
        {:else if frame.id === 'frame_neon_pulse'}
          <!-- Twin Energy Conduits + 4 Directional Thrust Chevrons -->
          <circle
            cx="50"
            cy="50"
            r="54.5"
            fill="none"
            stroke={frame.secondaryColor || '#00e5ff'}
            stroke-opacity="0.7"
            stroke-width="2"
          />
          <polyline
            points="42,-7 50,-14 58,-7"
            fill="none"
            stroke="#ffffff"
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <polyline
            points="42,107 50,114 58,107"
            fill="none"
            stroke={frame.accentColor}
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <polyline
            points="-7,42 -14,50 -7,58"
            fill="none"
            stroke={frame.secondaryColor || '#00e5ff'}
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <polyline
            points="107,42 114,50 107,58"
            fill="none"
            stroke={frame.secondaryColor || '#00e5ff'}
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        {:else if frame.id === 'frame_solar_flare'}
          <!-- 12 Curved Sun-Corona Plasma Tongues -->
          <g class="spin-layer">
            {#each [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as deg}
              <g transform="rotate({deg} 50 50)">
                <path
                  d="M46 -3 Q50 -19 57 -12 Q54 -4 53 -2 Z"
                  fill="url(#frMain-{uid})"
                  stroke="#fef08a"
                  stroke-width="0.9"
                />
              </g>
            {/each}
          </g>
          <circle
            cx="50"
            cy="50"
            r="54"
            fill="none"
            stroke="#fef08a"
            stroke-opacity="0.65"
            stroke-width="1.5"
            stroke-dasharray="10 6"
          />
        {:else if frame.id === 'frame_gold_crest'}
          <!-- Sculpted Royal Crown Top + Golden Champion Laurel Wings -->
          <circle
            cx="50"
            cy="50"
            r="54"
            fill="none"
            stroke="#ffd700"
            stroke-width="2"
            stroke-opacity="0.8"
          />
          <!-- Top Crown -->
          <path
            d="M26 2 L24 -12 L38 -4 L50 -20 L62 -4 L76 -12 L74 2 Z"
            fill="url(#frMain-{uid})"
            stroke="#78350f"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
          <polygon
            points="50,-14 54,-7 50,0 46,-7"
            fill="#00e5ff"
            stroke="#ffffff"
            stroke-width="1"
          />
          <circle cx="25" cy="-12" r="2.6" fill="#fef08a" />
          <circle cx="75" cy="-12" r="2.6" fill="#fef08a" />
          <!-- Bottom Laurel Wings -->
          <path
            d="M22 95 Q8 88 2 72 Q12 75 18 85 Q24 91 34 102 Z"
            fill="url(#frMain-{uid})"
            stroke="#78350f"
            stroke-width="1.2"
          />
          <path
            d="M78 95 Q92 88 98 72 Q88 75 82 85 Q76 91 66 102 Z"
            fill="url(#frMain-{uid})"
            stroke="#78350f"
            stroke-width="1.2"
          />
          <polygon
            points="50,101 55,107 50,113 45,107"
            fill="#ffd700"
            stroke="#ffffff"
            stroke-width="1"
          />
        {:else if frame.id === 'frame_prestige_prism'}
          <!-- Iridescent Prismatic Faceted Bezel + 4 Orbiting Diamond Shards -->
          <g class="spin-layer">
            <polygon
              points="50,-12 94,6 112,50 94,94 50,112 6,94 -12,50 6,6"
              fill="none"
              stroke="url(#frMain-{uid})"
              stroke-width="2.5"
              stroke-linejoin="round"
            />
            {#each [45, 135, 225, 315] as deg}
              <g transform="rotate({deg} 50 50)">
                <polygon
                  points="50,-17 55,-9 50,-1 45,-9"
                  fill="#00e5ff"
                  stroke="#ffffff"
                  stroke-width="1.2"
                />
              </g>
            {/each}
          </g>
          <polygon
            points="50,-8 54,-2 50,4 46,-2"
            fill="#facc15"
            stroke="#ffffff"
            stroke-width="1"
          />
        {:else if frame.id === 'frame_power_striker'}
          <!-- Striker Crimson Blade Wings + Crosshair Notches -->
          <path
            d="M-2 38 L-18 28 L-10 47 L-18 53 L-10 56 L-17 70 L-1 62"
            fill="url(#frMain-{uid})"
            stroke="#ffffff"
            stroke-opacity="0.7"
            stroke-width="1.2"
            stroke-linejoin="round"
          />
          <path
            d="M102 38 L118 28 L110 47 L118 53 L110 56 L117 70 L101 62"
            fill="url(#frMain-{uid})"
            stroke="#ffffff"
            stroke-opacity="0.7"
            stroke-width="1.2"
            stroke-linejoin="round"
          />
          <line
            x1="50"
            y1="-12"
            x2="50"
            y2="-2"
            stroke="#ffffff"
            stroke-width="3"
            stroke-linecap="round"
          />
          <line
            x1="50"
            y1="102"
            x2="50"
            y2="112"
            stroke="#ff4757"
            stroke-width="3"
            stroke-linecap="round"
          />
        {:else if frame.id === 'frame_curve_master'}
          <!-- Twin Sweeping Magnus Vortex Orbital Arcs + Comet Spheres -->
          <g class="spin-layer">
            <path
              d="M16 -2 A58 58 0 0 1 102 42"
              fill="none"
              stroke="#38bdf8"
              stroke-width="3.2"
              stroke-linecap="round"
            />
            <path
              d="M84 102 A58 58 0 0 1 -2 58"
              fill="none"
              stroke="#818cf8"
              stroke-width="3.2"
              stroke-linecap="round"
            />
            <circle cx="102" cy="42" r="4.2" fill="#ffffff" stroke="#38bdf8" stroke-width="1.5" />
            <circle cx="-2" cy="58" r="4.2" fill="#ffffff" stroke="#818cf8" stroke-width="1.5" />
          </g>
          <circle
            cx="50"
            cy="50"
            r="54.5"
            fill="none"
            stroke="#38bdf8"
            stroke-opacity="0.35"
            stroke-width="1.2"
            stroke-dasharray="4 6"
          />
        {:else if frame.id === 'frame_iron_wall'}
          <!-- Riveted Fortress Armor Plates + Emerald Bastion Shield Top -->
          <path
            d="M10 18 A56 56 0 0 1 90 18 M90 82 A56 56 0 0 1 10 82"
            fill="none"
            stroke="url(#frMain-{uid})"
            stroke-width="4"
            stroke-linecap="square"
          />
          <path
            d="M36 -10 L50 -16 L64 -10 L61 3 L50 9 L39 3 Z"
            fill="url(#frDark-{uid})"
            stroke={frame.accentColor}
            stroke-width="2"
          />
          <circle cx="15" cy="14" r="2.4" fill="#ffffff" />
          <circle cx="85" cy="14" r="2.4" fill="#ffffff" />
          <circle cx="15" cy="86" r="2.4" fill="#ffffff" />
          <circle cx="85" cy="86" r="2.4" fill="#ffffff" />
        {:else if frame.id === 'frame_founder_beta'}
          <!-- Ceremonial Gold & Cyan Braided Wreath + Commemorative Star -->
          <circle
            cx="50"
            cy="50"
            r="55"
            fill="none"
            stroke="#00e5ff"
            stroke-width="2"
            stroke-dasharray="9 4"
          />
          <path
            d="M18 92 Q0 72 4 44 Q10 66 20 82 Z"
            fill="#facc15"
            stroke="#ffffff"
            stroke-width="0.9"
          />
          <path
            d="M82 92 Q100 72 96 44 Q90 66 80 82 Z"
            fill="#00e5ff"
            stroke="#ffffff"
            stroke-width="0.9"
          />
          <polygon
            points="50,-18 54,-8 64,-8 56,-2 59,8 50,2 41,8 44,-2 36,-8 46,-8"
            fill="#facc15"
            stroke="#ffffff"
            stroke-width="1.2"
          />
        {:else if frame.id === 'frame_emerald_circuit'}
          <!-- Stepped PCB Emerald Traces & Microchip Nodes -->
          <polyline
            points="50,-3 50,-11 66,-11 72,-5"
            fill="none"
            stroke={frame.accentColor}
            stroke-width="2"
          />
          <polyline
            points="50,103 50,111 34,111 28,105"
            fill="none"
            stroke={frame.accentColor}
            stroke-width="2"
          />
          <polyline
            points="-3,50 -11,50 -11,34 -5,28"
            fill="none"
            stroke={frame.secondaryColor || frame.accentColor}
            stroke-width="2"
          />
          <polyline
            points="103,50 111,50 111,66 105,72"
            fill="none"
            stroke={frame.secondaryColor || frame.accentColor}
            stroke-width="2"
          />
          <rect
            x="69"
            y="-8"
            width="5"
            height="5"
            fill="#ffffff"
            stroke={frame.accentColor}
            stroke-width="1"
          />
          <rect
            x="25"
            y="102"
            width="5"
            height="5"
            fill="#ffffff"
            stroke={frame.accentColor}
            stroke-width="1"
          />
          <rect
            x="-8"
            y="25"
            width="5"
            height="5"
            fill="#ffffff"
            stroke={frame.accentColor}
            stroke-width="1"
          />
          <rect
            x="102"
            y="69"
            width="5"
            height="5"
            fill="#ffffff"
            stroke={frame.accentColor}
            stroke-width="1"
          />
        {:else if frame.id === 'frame_crimson_blaze'}
          <!-- Serrated Crimson-Orange Flame Horns + Obsidian Inner Bevel -->
          {#each [-120, -60, -25, 0, 25, 60, 120, 180] as deg}
            <g transform="rotate({deg} 50 50)">
              <polygon
                points="44,-1 50,-17 56,-1"
                fill="url(#frMain-{uid})"
                stroke="#fef08a"
                stroke-width="0.9"
              />
            </g>
          {/each}
          <circle cx="50" cy="50" r="53.5" fill="none" stroke="#f97316" stroke-width="2" />
        {:else}
          <!-- frame_default: Beveled Cyber Chassis + Cardinal Brackets -->
          <path
            d="M35 -5 L50 -9 L65 -5"
            fill="none"
            stroke="#ffffff"
            stroke-width="2.2"
            stroke-linecap="round"
          />
          <path
            d="M35 105 L50 109 L65 105"
            fill="none"
            stroke={frame.accentColor}
            stroke-width="2.2"
            stroke-linecap="round"
          />
          <circle cx="-4" cy="50" r="2.2" fill={frame.accentColor} />
          <circle cx="104" cy="50" r="2.2" fill={frame.accentColor} />
        {/if}
      </svg>
    </span>

    {#if showLevelBadge}
      <span class="level-chip" class:is-prestige={prestige > 0}>{badgeLabel}</span>
    {/if}
  </span>
{/snippet}

{#if clickable && onclick}
  <button type="button" class="avatar-btn" aria-label={ariaLabel} {onclick}>
    {@render avatarBody()}
  </button>
{:else}
  {@render avatarBody()}
{/if}

<style>
  .avatar-btn {
    padding: 0;
    margin: 0;
    border: none;
    background: transparent;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
  }
  .avatar-btn:focus-visible {
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }

  .avatar-stack {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 9px;
    flex-shrink: 0;
  }

  .avatar-stack.size-lg.has-badge,
  .avatar-stack.size-xl.has-badge {
    gap: 15px;
  }

  .avatar-shell {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--avatar-size);
    height: var(--avatar-size);
    flex-shrink: 0;
    border-radius: 999px;
  }

  .avatar-inner {
    width: 100%;
    height: 100%;
    border-radius: 999px;
    overflow: hidden;
    background: #080e18;
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    z-index: 1;
  }

  .avatar-img,
  .avatar-svg {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .avatar-frame-svg {
    position: absolute;
    inset: -24%;
    width: 148%;
    height: 148%;
    pointer-events: none;
    z-index: 2;
    overflow: visible;
  }

  .avatar-shell.is-animated .avatar-frame-svg {
    animation: cyberFramePulse 2.8s ease-in-out infinite;
  }

  .avatar-shell.is-animated .avatar-frame-svg.frame-spin .spin-layer {
    transform-origin: 50px 50px;
    animation: spinSlow 14s linear infinite;
  }

  .avatar-shell.is-legendary .avatar-frame-svg {
    filter: drop-shadow(0 0 4px var(--frame-color, #ffd700));
  }

  .level-chip {
    position: static;
    transform: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 16px;
    padding: 0 6px;
    white-space: nowrap;
    border-radius: 999px;
    background: #0a101a;
    border: 1px solid var(--frame-color, #00e5ff);
    color: #f8fafc;
    font-family: 'JetBrains Mono', monospace;
    font-size: 9px;
    font-weight: 800;
    line-height: 14px;
    text-align: center;
    pointer-events: none;
  }

  .level-chip.is-prestige {
    border-color: #ffd700;
    color: #ffd700;
  }

  @keyframes cyberFramePulse {
    0%,
    100% {
      transform: scale(1);
    }
    50% {
      transform: scale(1.028);
    }
  }

  @keyframes spinSlow {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
</style>
