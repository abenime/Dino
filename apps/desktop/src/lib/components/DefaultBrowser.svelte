<script lang="ts">
  import { onMount } from 'svelte';
  import { linuxBridge } from '../bridge/desktop';

  let isDefault: boolean | undefined;
  let error = '';

  async function makeDefault(): Promise<void> {
    error = '';
    try {
      await linuxBridge.makeDefaultBrowser();
      isDefault = true;
    } catch (problem) {
      error = problem instanceof Error ? problem.message : 'That did not work.';
    }
  }

  onMount(() => {
    void linuxBridge.isDefaultBrowser().then((value) => { isDefault = value; }, () => { isDefault = false; });
  });
</script>

<div class="row">
  <span>{isDefault ? 'Dino is your default browser' : 'Default browser'}<small>{error || (isDefault ? 'Links from other apps open here.' : 'Open links from other apps in Dino.')}</small></span>
  {#if isDefault === false}<button class="primary" onclick={makeDefault}>Make default</button>{/if}
</div>

<style>
  .row { min-height: 58px; display: flex; align-items: center; justify-content: space-between; gap: 14px; font-size: 15px; }
  span { display: grid; gap: 2px; }
  small { color: var(--muted); font-size: 13px; line-height: 1.35; }
  button { flex: 0 0 auto; padding: 10px 16px; }
</style>
