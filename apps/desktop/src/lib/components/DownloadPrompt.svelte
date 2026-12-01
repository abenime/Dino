<script lang="ts">
  import type { DownloadRecord } from '../browser/types';
  import { browserStore } from '../stores/browser';
  import Icon from './Icon.svelte';

  export let download: DownloadRecord;

  $: source = hostname(download.url);

  function hostname(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  }
</script>

<div class="frame" role="alertdialog" aria-labelledby="download-title">
  <div class="card">
    <div class="file">
      <Icon name="download" />
      <div><strong id="download-title">Save {download.fileName}?</strong>{#if source}<small>From {source}</small>{/if}</div>
    </div>
    <div class="actions">
      <button class="secondary" onclick={() => browserStore.decideDownload(download.id, false)}>Cancel</button>
      <button class="primary" onclick={() => browserStore.decideDownload(download.id, true)}>Save</button>
    </div>
  </div>
</div>

<style>
  .frame { position: fixed; z-index: 58; right: 8px; top: 86px; width: 360px; padding: 2px; background: var(--secondary); clip-path: var(--pill); }
  .card { padding: 18px; background: var(--surface); clip-path: var(--pill); }
  .file { display: flex; align-items: center; gap: 14px; }
  .file div { min-width: 0; display: grid; gap: 4px; }
  strong { font-size: 16px; font-weight: 500; overflow-wrap: anywhere; }
  small { color: var(--muted); font-size: 13px; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .actions button { min-width: 92px; padding: 9px 14px; }
</style>
