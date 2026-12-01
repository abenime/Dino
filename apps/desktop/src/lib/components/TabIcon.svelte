<script lang="ts">
  import { LOCAL_OFFLINE_URL, localPageTitle, type BrowserTab } from '../browser/types';
  import Icon from './Icon.svelte';
  import SiteTile from './SiteTile.svelte';

  export let tab: BrowserTab;
</script>

<span class="favicon">
  {#if tab.loading}<span class="spinner"></span>
  {:else if tab.lifecycle === 'sleeping'}<Icon name="sleep" size={11} />
  {:else if tab.isPrivate}<Icon name="private" size={11} />
  {:else if tab.url === LOCAL_OFFLINE_URL || localPageTitle(tab.url)}<Icon name="dino" size={11} />
  {:else}<SiteTile title={tab.title} />{/if}
</span>

<style>
  .favicon { width: 16px; height: 16px; flex: 0 0 auto; display: grid; place-items: center; }
  .spinner { width: 12px; height: 12px; background:
    linear-gradient(var(--accent) 0 0) 4px 0 / 4px 4px no-repeat,
    linear-gradient(var(--accent) 0 0) 8px 4px / 4px 4px no-repeat,
    linear-gradient(var(--secondary) 0 0) 4px 8px / 4px 4px no-repeat,
    linear-gradient(var(--secondary) 0 0) 0 4px / 4px 4px no-repeat; animation: spin .8s steps(4) infinite; }
  @keyframes spin { to { transform: rotate(1turn); } }
</style>
