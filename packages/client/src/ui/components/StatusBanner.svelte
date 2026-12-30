<script lang="ts">
  import { untrack } from 'svelte';
  import { ariaAnnouncer } from '../state/ariaAnnouncer.svelte.js';

  interface Props {
    message?: string | null;
    tone?: 'status' | 'alert';
    class?: string;
    tag?: 'div' | 'p' | 'span';
    nonce?: number;
  }

  const {
    message = null,
    tone = 'status',
    class: className = '',
    tag = 'div',
    nonce
  }: Props = $props();

  $effect(() => {
    void nonce;
    const text = message?.trim() ?? '';
    const currentTone = tone;
    if (!text) return;

    untrack(() => {
      if (currentTone === 'alert') {
        ariaAnnouncer.announceAssertive(text);
      } else {
        ariaAnnouncer.announcePolite(text);
      }
    });
  });
</script>

{#if message}
  <svelte:element this={tag} class={className}>{message}</svelte:element>
{/if}
