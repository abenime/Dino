<script lang="ts">
  import type { BrowserTab, DinoId } from '../browser/types';
  import DinoAvatar from './DinoAvatar.svelte';

  export let tab: BrowserTab;
  export let dinoId: DinoId;
  export let onRetry: () => void;
</script>

<section class="offline">
  <DinoAvatar {dinoId} size={192} />
  <h1>This page can't be reached</h1>
  <p>{tab.error ? `${tab.error} Try again, or press Space to play.` : `Dino couldn't load ${tab.displayUrl || 'this page'}. Check your connection and try again, or press Space to play.`}</p>
  <span class="code">{tab.error ? tab.displayUrl : 'PAGE_UNREACHABLE'}</span>
  <button class="primary" onclick={onRetry}>Reload</button>
</section>

<style>
  .offline { height: 100%; display: grid; place-content: center; justify-items: start; padding: 30px; background: var(--void); }
  h1 { margin: 26px 0 10px; font-size: 28px; font-weight: 500; }
  p { max-width: 480px; margin: 0 0 12px; color: var(--muted); font-size: 16px; line-height: 1.5; overflow-wrap: anywhere; }
  .code { color: var(--secondary); color: color-mix(in srgb, var(--muted) 80%, var(--secondary)); font-size: 13px; }
  button { margin-top: 24px; padding: 11px 22px; }
</style>
