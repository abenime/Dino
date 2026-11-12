<script lang="ts">
  import { browserStore } from '../stores/browser';
</script>

{#if $browserStore.permissionRequest}
  <div class="permission-scrim" role="presentation">
    <div class="permission-card" role="alertdialog" aria-modal="true" aria-labelledby="permission-title">
      <span class="eyebrow">SITE PERMISSION</span>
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
  .permission-scrim { position: fixed; z-index: 95; inset: 0; display: grid; place-items: center; background: #050409aa; backdrop-filter: blur(5px); }
  .permission-card { width: min(440px, calc(100vw - 36px)); border: 1px solid color-mix(in srgb, var(--accent) 42%, transparent); background: var(--surface); padding: 24px; box-shadow: 0 24px 80px #000c; }
  .eyebrow { color: var(--accent); font: 700 9px/1 var(--pixel); letter-spacing: .16em; }
  h2 { margin: 12px 0 8px; font: 700 20px/1.3 var(--display); }
  p { color: var(--muted); font-size: 13px; line-height: 1.6; }
  strong { color: var(--ink); overflow-wrap: anywhere; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
  button { min-width: 106px; padding: 10px 13px; }
</style>
