<script lang="ts">
  import { _ } from 'svelte-i18n';
  import { host } from '#lib/platform/host/index.ts';
  import AdaptiveDialog from '#lib/components/AdaptiveDialog.svelte';

  let {
    open = false,
    state,
    onClose = () => {},
    onConfirm = async () => {},
  }: {
    open?: boolean;
    state: {
      copyFilteredAssets: boolean;
      isCreatingFilteredCdb: boolean;
    };
    onClose?: () => void;
    onConfirm?: () => void | Promise<void>;
  } = $props();
</script>

<AdaptiveDialog
  {open}
  title={$_('editor.create_filtered_cdb_title')}
  subtitle={$_('editor.create_filtered_cdb_hint')}
  closeDisabled={state.isCreatingFilteredCdb}
  {onClose}
>
  {#if host.kind === 'tauri'}
    <label class="shell-toggle">
      <input type="checkbox" bind:checked={state.copyFilteredAssets} />
      <span>{$_('editor.create_filtered_cdb_copy_assets')}</span>
    </label>
    <p class="shell-dialog-hint">
      {state.copyFilteredAssets ? $_('editor.create_filtered_cdb_copy_assets_yes') : $_('editor.create_filtered_cdb_copy_assets_no')}
    </p>
  {/if}

  {#snippet footer()}
    <button class="btn-secondary btn-sm" type="button" onclick={onClose} disabled={state.isCreatingFilteredCdb}>{$_('editor.cancel')}</button>
    <button class="btn-primary btn-sm" type="button" onclick={onConfirm} disabled={state.isCreatingFilteredCdb}>
      {state.isCreatingFilteredCdb ? $_('editor.create_filtered_cdb_creating') : $_('editor.create_filtered_cdb_confirm')}
    </button>
  {/snippet}
</AdaptiveDialog>

<style>
  .shell-dialog-hint {
    margin: 4px 0 0;
    color: var(--text-secondary);
    font-size: var(--text-sm);
  }

  .shell-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--border-color);
    border-radius: var(--control-radius-soft);
    background: var(--bg-base);
    min-width: 0;
  }

  .shell-toggle input {
    width: auto;
    margin: 0;
  }

  .btn-sm {
    min-height: 40px;
    padding: 0.42rem 0.9rem;
    font-size: var(--text-sm);
    font-weight: 700;
    border-radius: var(--control-radius-soft);
    border: none;
    cursor: pointer;
    flex: 1;
    transition: background-color var(--transition-fast), border-color var(--transition-fast);
  }

  .btn-primary {
    background: var(--accent-primary);
    color: var(--text-on-accent);
  }

  .btn-primary:hover:not(:disabled) {
    background: var(--accent-primary-hover);
  }

  .btn-secondary {
    background: var(--interactive-soft-bg);
    color: var(--text-primary);
    border: 1px solid var(--interactive-soft-border);
  }

  .btn-secondary:hover:not(:disabled) {
    background: var(--bg-surface-hover);
  }
</style>
