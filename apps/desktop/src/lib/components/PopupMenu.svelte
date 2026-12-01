<script lang="ts">
  import { onMount } from 'svelte';
  import type { Popup, PopupEntry } from './tabMenu';

  export let popup: Popup;
  export let onClose: () => void;
  /** Page menus close themselves, because closing first would forget which menu was used. */
  export let closeFirst = true;

  let menu: HTMLDivElement;
  let left = popup.x;
  let top = popup.y;

  function choose(entry: PopupEntry): void {
    if (closeFirst) onClose();
    entry.action();
  }

  function keydown(event: KeyboardEvent): void {
    const items = [...menu.querySelectorAll<HTMLButtonElement>('button')];
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') items[(current + 1) % items.length].focus();
    else if (event.key === 'ArrowUp') items[(current <= 0 ? items.length : current) - 1].focus();
    else if (event.key === 'Home') items[0].focus();
    else if (event.key === 'End') items[items.length - 1].focus();
    else if (event.key === 'Escape' || event.key === 'Tab') onClose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  onMount(() => {
    const opener = document.activeElement;
    // Keep the whole menu inside the window.
    left = Math.max(8, Math.min(popup.x, window.innerWidth - menu.offsetWidth - 8));
    top = Math.max(8, Math.min(popup.y, window.innerHeight - menu.offsetHeight - 8));
    menu.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  });
</script>

<button
  class="menu-backdrop"
  tabindex="-1"
  aria-label="Close menu"
  onclick={onClose}
  oncontextmenu={(event) => { event.preventDefault(); onClose(); }}
></button>
<div class="popup menu-frame" bind:this={menu} role="menu" tabindex="-1" aria-label={popup.label} style={`left:${left}px;top:${top}px`} onkeydown={keydown}>
  <div class="menu-list">
    {#each popup.entries as entry}
      {#if entry.divider}<hr />{/if}
      <button role="menuitem" onclick={() => choose(entry)}><span>{entry.label}</span></button>
    {/each}
  </div>
</div>

<style>
  .popup { position: fixed; z-index: 61; width: 220px; }
</style>
