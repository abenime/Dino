<script lang="ts">
  import type { BrowserTab, DinoId } from '../browser/types';
  import DinoAvatar from './DinoAvatar.svelte';

  export let tab: BrowserTab;
  export let dinoId: DinoId;
  export let onRetry: () => void;
</script>

<section class="offline">
  <DinoAvatar {dinoId} size={126} />
  <span class="code">ERR_DEAD_SIGNAL</span>
  <h1>The trail went cold.</h1>
  <p>Dino could not reach this page. Check the connection, then wake the signal again.</p>
  <button class="primary" onclick={onRetry}>Retry last route</button>
  <small>{tab.displayUrl}</small>
</section>

<style>
  .offline { height: 100%; display: grid; place-content: center; justify-items: center; text-align: center; padding: 30px; background: radial-gradient(circle, color-mix(in srgb, var(--accent) 8%, transparent), transparent 35%), var(--void); }
  .code { margin-top: 20px; color: var(--danger); font: 700 8px/1 var(--pixel); letter-spacing: .15em; }
  h1 { margin: 12px 0 8px; font: 700 34px/1 var(--display); }
  p { max-width: 440px; color: var(--muted); font-size: 13px; line-height: 1.55; }
  button { margin-top: 12px; padding: 10px 16px; }
  small { margin-top: 14px; color: var(--muted); }
</style>
