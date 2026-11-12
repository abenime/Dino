<script lang="ts">
  export let name: 'back' | 'forward' | 'reload' | 'stop' | 'home' | 'star' | 'menu' | 'plus' | 'close' | 'split' | 'shield' | 'search' | 'sleep' | 'private' | 'download' | 'history' | 'settings' | 'bookmark' | 'external' | 'minus' | 'maximize';
  export let size = 18;

  const paths: Record<typeof name, string> = {
    back: 'M15.5 4 7.5 12l8 8 1.5-1.5-6.5-6.5H22v-2H10.5L17 5.5z',
    forward: 'm8.5 4 8 8-8 8L7 18.5l6.5-6.5H2v-2h11.5L7 5.5z',
    reload: 'M12 4a8 8 0 1 0 7.4 11h-2.2A6 6 0 1 1 16.3 7L13 10.3h8V2l-3.2 3.2A8 8 0 0 0 12 4z',
    stop: 'M6 6h12v12H6z',
    home: 'm3 11 9-8 9 8v10h-6v-6H9v6H3z',
    star: 'm12 2.8 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.4l6.2-.9z',
    menu: 'M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z',
    plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
    close: 'm6.3 4.9 5.7 5.7 5.7-5.7 1.4 1.4-5.7 5.7 5.7 5.7-1.4 1.4-5.7-5.7-5.7 5.7-1.4-1.4 5.7-5.7-5.7-5.7z',
    split: 'M3 4h18v16H3zm2 2v12h6V6zm8 0v12h6V6z',
    shield: 'm12 2 8 3v6c0 5.2-3.4 9.2-8 11-4.6-1.8-8-5.8-8-11V5zm0 3.1L6 7.3V11c0 3.8 2.3 6.8 6 8.5 3.7-1.7 6-4.7 6-8.5V7.3z',
    search: 'a',
    sleep: 'M15.8 3.2A8.8 8.8 0 1 0 20.8 15 7.2 7.2 0 0 1 11 5.2a8.8 8.8 0 0 0 4.8-2z',
    private: 'M7 10V8a5 5 0 0 1 10 0v2h2v11H5V10zm2 0h6V8a3 3 0 0 0-6 0z',
    download: 'M11 3h2v10l3.5-3.5 1.4 1.4-5.9 5.9-5.9-5.9 1.4-1.4L11 13zm-6 15h14v3H5z',
    history: 'M12 3a9 9 0 1 1-8.5 6H1l3.2-4L8 9H5.6A7 7 0 1 0 12 5zm-1 4h2v5.6l4 2.3-1 1.7-5-2.9z',
    settings: 'M10.6 2h2.8l.6 2.5 2 .8 2.2-1.3 2 2-1.3 2.2.8 2 2.3.6v2.8l-2.3.6-.8 2 1.3 2.2-2 2-2.2-1.3-2 .8-.6 2.5h-2.8L10 19.5l-2-.8L5.8 20l-2-2 1.3-2.2-.8-2L2 13.2v-2.8l2.3-.6.8-2L3.8 5.8l2-2L8 5.1l2-.8zm1.4 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    bookmark: 'M6 3h12v19l-6-4-6 4z',
    external: 'M13 3h8v8h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H13zM4 6h6v2H6v10h10v-4h2v6H4z',
    minus: 'M5 11h14v2H5z',
    maximize: 'M4 4h16v16H4zm2 2v12h12V6z',
  };
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  {#if name === 'search'}
    <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2" />
    <path d="m15.5 15.5 5 5" fill="none" stroke="currentColor" stroke-width="2" />
  {:else}
    <path d={paths[name]} fill="currentColor" />
  {/if}
</svg>
