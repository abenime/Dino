<script lang="ts">
  import { onMount } from 'svelte';
  import type { FindState } from '../browser/types';
  import { browserStore } from '../stores/browser';
  import Icon from './Icon.svelte';

  export let find: FindState;

  let input: HTMLInputElement;
  let text = '';

  function keydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') browserStore.findText(text, !event.shiftKey, true);
    else if (event.key === 'Escape') browserStore.closeFind();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  onMount(() => {
    const focus = (): void => { input.focus(); input.select(); };
    focus();
    window.addEventListener('dino:focus-find', focus);
    return () => window.removeEventListener('dino:focus-find', focus);
  });
</script>

<div class="find-bar" role="search">
  <div class="field">
    <Icon name="search" size={11} />
    <input bind:this={input} bind:value={text} oninput={() => browserStore.findText(text)} onkeydown={keydown} aria-label="Find in page" placeholder="Find in page" spellcheck="false" />
    <span aria-live="polite">{text ? `${find.current} of ${find.total}` : ''}</span>
  </div>
  <button aria-label="Previous match" title="Previous (Shift+Enter)" disabled={!find.total} onclick={() => browserStore.findText(text, false, true)}><Icon name="back" size={11} /></button>
  <button aria-label="Next match" title="Next (Enter)" disabled={!find.total} onclick={() => browserStore.findText(text, true, true)}><Icon name="forward" size={11} /></button>
  <button aria-label="Close find" title="Close (Esc)" onclick={() => browserStore.closeFind()}><Icon name="close" size={11} /></button>
</div>

<style>
  .find-bar { height: 42px; flex: 0 0 auto; display: flex; align-items: center; justify-content: flex-end; gap: 4px; padding: 0 10px 6px; background: var(--raised); }
  .field { width: min(380px, 60%); height: 34px; display: flex; align-items: center; gap: 10px; padding: 0 14px; background: var(--void); color: var(--muted); clip-path: var(--pill); }
  input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font-size: 15px; }
  input::placeholder { color: var(--muted); opacity: 1; }
  span { flex: 0 0 auto; font-size: 13px; }
  button { width: 32px; height: 32px; padding: 0; display: grid; place-items: center; border: 0; background: transparent; color: var(--ink); clip-path: var(--notch); }
  button:hover:not(:disabled) { background: var(--hover); }
  button:disabled { color: var(--secondary); cursor: default; }
</style>
