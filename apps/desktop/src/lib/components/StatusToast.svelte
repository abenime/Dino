<script lang="ts">
  import { browserStore } from '../stores/browser';
</script>

{#if $browserStore.statusMessage}
  <button class="status-toast" onclick={() => browserStore.dismissStatus()} aria-label="Dismiss message">
    <span class="pulse"></span>
    {$browserStore.statusMessage}
    <span class="dismiss">×</span>
  </button>
{/if}

<style>
  .status-toast { position: fixed; z-index: 80; left: 50%; bottom: 20px; transform: translateX(-50%); max-width: min(620px, calc(100vw - 40px)); padding: 10px 12px; display: flex; align-items: center; gap: 9px; border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent); background: color-mix(in srgb, var(--surface) 96%, transparent); color: var(--ink); box-shadow: 0 16px 45px #000a; font-size: 12px; }
  .pulse { width: 7px; height: 7px; background: var(--accent); box-shadow: 0 0 10px var(--accent); }
  .dismiss { color: var(--muted); margin-left: 5px; }
</style>
