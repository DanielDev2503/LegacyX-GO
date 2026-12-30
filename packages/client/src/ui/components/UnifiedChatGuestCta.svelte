<script lang="ts">
  interface Props {
    message: string;
    inline?: boolean;
    onUpgrade: () => void;
  }

  const { message, inline = false, onUpgrade }: Props = $props();
</script>

{#if inline}
  <p>{message}</p>
  <button type="button" class="uc-guest-cta-btn" onclick={onUpgrade}>Crear cuenta</button>
{:else}
  <div class="uc-readonly-banner is-guest">
    <span>{message}</span>
    <button type="button" class="uc-guest-cta-btn" onclick={onUpgrade}>Crear cuenta</button>
  </div>
{/if}

<style>
  .uc-readonly-banner {
    padding: 6px 10px;
    font-size: 0.7rem;
    background: #161c26;
    color: #94a3b8;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  .uc-readonly-banner.is-guest {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .uc-guest-cta-btn {
    flex-shrink: 0;
    padding: 4px 10px;
    border-radius: 6px;
    border: none;
    background: #fabc45;
    color: #271900;
    font-size: 0.7rem;
    font-weight: 800;
    cursor: pointer;
  }

  .uc-guest-cta-btn:hover {
    background: #facc15;
  }
</style>
