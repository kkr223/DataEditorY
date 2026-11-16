<script lang="ts">
  import { _ } from 'svelte-i18n';
  import BottomSheet from './BottomSheet.svelte';
  import type { ContextMenuItem } from '#lib/features/context-menu/menu.svelte.ts';

  let {
    open = false,
    title = '',
    items = [],
    onSelect,
    onClose,
  }: {
    open?: boolean;
    title?: string;
    items: ContextMenuItem[];
    onSelect: (item: ContextMenuItem) => void;
    onClose: () => void;
  } = $props();
</script>

<BottomSheet {open} {title} detents="auto" {onClose}>
  <div class="action-sheet-list" role="menu">
    {#each items as item, index (item?.id ?? `sep-${index}`)}
      {#if item}
        <button
          type="button"
          role="menuitem"
          class="action-sheet-item"
          class:danger={item.danger}
          disabled={item.disabled}
          onclick={() => onSelect(item)}
        >
          <span>{item.label}</span>
        </button>
      {:else}
        <div class="action-sheet-sep" role="separator"></div>
      {/if}
    {/each}
  </div>

  {#snippet footer()}
    <button type="button" class="action-sheet-cancel" onclick={onClose}>
      {$_('mobile.cancel')}
    </button>
  {/snippet}
</BottomSheet>

<style>
  .action-sheet-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .action-sheet-item {
    width: 100%;
    min-height: 52px;
    padding: 12px 14px;
    border-radius: var(--control-radius-soft);
    text-align: left;
    font-size: var(--text-base);
    font-weight: 500;
    color: var(--text-primary);
    display: flex;
    align-items: center;
  }

  .action-sheet-item:active:not(:disabled) {
    background: var(--bg-surface-hover);
  }

  .action-sheet-item:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .action-sheet-item.danger {
    color: var(--state-danger-fg);
  }

  .action-sheet-sep {
    height: 1px;
    margin: 6px 4px;
    background: var(--border-color);
  }

  .action-sheet-cancel {
    width: 100%;
    min-height: 48px;
    border-radius: var(--control-radius-soft);
    background: var(--bg-surface-active);
    color: var(--text-primary);
    font-size: var(--text-base);
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
  }
</style>
