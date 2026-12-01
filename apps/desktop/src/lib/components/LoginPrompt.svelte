<script lang="ts">
  import { onMount } from 'svelte';
  import type { LoginRequest } from '../browser/types';
  import { browserStore } from '../stores/browser';

  export let request: LoginRequest;
  let username = '';
  let password = '';
  let first: HTMLInputElement;

  onMount(() => first.focus());
</script>

<svelte:window onkeydown={(event) => { if (event.key === 'Escape') browserStore.answerLogin(null); }} />

<div class="scrim">
  <div role="dialog" aria-modal="true" aria-labelledby="login-title">
  <form class="card" onsubmit={(event) => { event.preventDefault(); browserStore.answerLogin({ username, password }); }}>
    <h2 id="login-title">Sign in to {request.isProxy ? 'the proxy' : 'this site'}</h2>
    <p><strong>{request.host}</strong> needs a username and password.</p>
    {#if !request.secure}<p class="warning">This connection is not private. Others may be able to see your password.</p>{/if}
    <label>Username<input bind:this={first} bind:value={username} autocomplete="off" spellcheck="false" /></label>
    <label>Password<input type="password" bind:value={password} autocomplete="off" /></label>
    <div class="actions">
      <button type="button" class="secondary" onclick={() => browserStore.answerLogin(null)}>Cancel</button>
      <button class="primary">Sign in</button>
    </div>
  </form>
  </div>
</div>

<style>
  .scrim { position: fixed; z-index: 97; inset: 0; display: grid; place-items: center; background: #00000099; }
  .card { width: min(420px, calc(100vw - 36px)); display: grid; gap: 14px; padding: 26px; background: var(--surface); clip-path: var(--pill); }
  h2 { margin: 0; font-size: 21px; font-weight: 500; }
  p { margin: 0; color: var(--muted); font-size: 15px; }
  strong { color: var(--ink); font-weight: 500; overflow-wrap: anywhere; }
  .warning { color: var(--danger); }
  label { display: grid; gap: 6px; color: var(--muted); font-size: 14px; }
  input { padding: 10px 14px; border: 0; background: var(--void); color: var(--ink); font-size: 15px; clip-path: var(--notch); }
  input:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
  .actions button { min-width: 100px; padding: 10px 16px; }
</style>
