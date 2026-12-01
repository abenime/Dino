<script lang="ts">
  import { browserStore } from '../stores/browser';
</script>

{#if $browserStore.permissionRequest}
  <div class="permission-scrim" role="presentation">
    <div class="permission-card" role="alertdialog" aria-modal="true" aria-labelledby="permission-title">
      <h2 id="permission-title">Allow {$browserStore.permissionRequest.kind}?</h2>
      <p><strong>{$browserStore.permissionRequest.origin}</strong> asked to use this device capability. Dino never remembers an allow decision.</p>
      <div class="actions">
        <button class="secondary" onclick={() => browserStore.decidePermission('deny')}>Deny</button>
        <button class="primary" onclick={() => browserStore.decidePermission('allow-once')}>Allow once</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .permission-scrim { position: fixed; z-index: 95; inset: 0; display: grid; place-items: center; background: #00000099; }
  .permission-card { width: min(440px, calc(100vw - 36px)); padding: 26px; background: var(--surface); clip-path: var(--pill); }
  h2 { margin: 0 0 10px; font-size: 21px; font-weight: 500; }
  p { margin: 0; color: var(--muted); font-size: 15px; line-height: 1.5; }
  strong { color: var(--ink); font-weight: 500; overflow-wrap: anywhere; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 24px; }
  button { min-width: 106px; padding: 10px 16px; }
</style>
