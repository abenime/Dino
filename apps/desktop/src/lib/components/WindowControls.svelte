<script lang="ts">
  import { browserStore } from '../stores/browser';
  import { isTauriRuntime, desktopBridge } from '../bridge/desktop';
  import Icon from './Icon.svelte';

  const desktop = isTauriRuntime();

  async function closeWindow(): Promise<void> {
    try {
      await browserStore.flush();
    } finally {
      await desktopBridge.windowAction('close');
    }
  }
</script>

{#if desktop}
  <div class="window-controls">
    <button aria-label="Minimize window" title="Minimize" onclick={() => desktopBridge.windowAction('minimize')}><Icon name="minus" size={11} /></button>
    <button aria-label="Maximize window" title="Maximize" onclick={() => desktopBridge.windowAction('toggle-maximize')}><Icon name="maximize" size={11} /></button>
    <button class="window-close" aria-label="Close window" title="Close" onclick={closeWindow}><Icon name="close" size={11} /></button>
  </div>
{/if}

<style>
  .window-controls { height: 100%; display: flex; flex: 0 0 auto; }
  button { width: 46px; height: 100%; padding: 0; display: grid; place-items: center; border: 0; background: transparent; color: var(--ink); }
  button:hover { background: var(--hover); }
  button.window-close:hover { background: #C42B1C; color: #FFFFFF; }
</style>
