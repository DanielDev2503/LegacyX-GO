<script lang="ts">
  import { VALID_ISO_COUNTRY_CODES } from './isoCountryCodes.js';

  interface Props {
    code?: string;
    size?: number;
  }

  const { code = 'UN', size = 18 }: Props = $props();

  const iso = $derived((code || 'UN').trim().toUpperCase().slice(0, 2));
  const h = $derived(Math.round(size * 0.72));
  const isValidCountry = $derived(iso !== 'UN' && VALID_ISO_COUNTRY_CODES.has(iso));
  const baseUrl = import.meta.env?.BASE_URL || '/';
  const flagSrc = $derived(isValidCountry ? `${baseUrl}flags/${iso.toLowerCase()}.svg` : null);

  let imgFailed = $state(false);

  $effect(() => {
    void iso;
    imgFailed = false;
  });
</script>

<span
  class="flag-wrap"
  title={`Región del Host: ${iso}`}
  style:width="{size}px"
  style:height="{h}px"
>
  {#if flagSrc && !imgFailed}
    <img
      src={flagSrc}
      alt={iso}
      class="flag-img"
      width={size}
      height={h}
      loading="lazy"
      decoding="async"
      onerror={() => {
        imgFailed = true;
      }}
    />
  {:else}
    <svg viewBox="0 0 24 16" class="flag-svg" aria-label={iso}>
      <rect width="24" height="16" fill="#0d1b2a" />
      <circle cx="12" cy="8" r="5.5" fill="none" stroke="#00e5ff" stroke-width="1.3" />
      <ellipse cx="12" cy="8" rx="2.6" ry="5.5" fill="none" stroke="#00e5ff" stroke-width="1" />
      <line x1="6.5" y1="8" x2="17.5" y2="8" stroke="#00e5ff" stroke-width="1" />
    </svg>
  {/if}
</span>

<style>
  .flag-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 2px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.22);
    flex-shrink: 0;
    background: #0a111d;
  }

  .flag-img,
  .flag-svg {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
  }
</style>
