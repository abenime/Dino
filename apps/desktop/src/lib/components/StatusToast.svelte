<script lang="ts">
  import Icon from './Icon.svelte';
  import { browserStore } from '../stores/browser';
</script>

{#if $browserStore.statusMessage}
  <button class="status-toast" onclick={() => browserStore.dismissStatus()} aria-label="Dismiss message">
    {$browserStore.statusMessage}
    <Icon name="close" size={11} />
  </button>
{/if}

<style>
  .status-toast { position: fixed; z-index: 80; left: 24px; bottom: 24px; max-width: min(560px, calc(100vw - 48px)); padding: 14px 16px; display: flex; align-items: center; gap: 16px; border: 0; background: var(--ink); color: var(--void); clip-path: var(--notch); text-align: left; }
</style>
