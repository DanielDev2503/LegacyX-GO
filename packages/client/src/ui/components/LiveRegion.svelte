<script lang="ts">
  import { ariaAnnouncer } from '../state/ariaAnnouncer.svelte.js';
</script>

<div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
  {ariaAnnouncer.politeMessage}
</div>
<div class="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
  {ariaAnnouncer.assertiveMessage}
</div>

<style>
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }
</style>
