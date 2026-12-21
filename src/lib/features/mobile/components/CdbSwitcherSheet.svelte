<script lang="ts">
  import { _ } from 'svelte-i18n';
  import BottomSheet from './BottomSheet.svelte';
  import { workspaceState } from '#lib/core/workspace/store.svelte.ts';
  import { openMenu, type ContextMenuItem } from '#lib/features/context-menu/menu.svelte.ts';
  import { registerMobileOverlay } from '../navigation.svelte.ts';
  import type { WorkspaceDocument } from '#lib/core/workspace/types.ts';

  let {
    open = false,
    activeWorkspaceId = null,
    onClose,
    onActivate,
    onSave,
    onSaveAs,
    onCloseWorkspace,
    onOpen,
    onCreate,
    onOpenSettings,
  }: {
    open?: boolean;
    activeWorkspaceId?: string | null;
    onClose: () => void;
    onActivate: (id: string) => void;
    onSave: (id: string) => void | Promise<unknown>;
    onSaveAs: (id: string) => void | Promise<unknown>;
    onCloseWorkspace: (id: string) => void | Promise<unknown>;
    onOpen: () => void | Promise<unknown>;
    onCreate: () => void | Promise<unknown>;
    onOpenSettings: () => void;
  } = $props();

  const dbDocuments = $derived(
    workspaceState.documents.filter((doc) => doc.kind === 'db'),
  );

  $effect(() => {
    if (!open) return;
    return registerMobileOverlay(onClose);
  });

  function openWorkspaceMenu(event: MouseEvent, doc: WorkspaceDocument) {
    event.stopPropagation();
    const others = dbDocuments.filter((item) => item.id !== doc.id);
    const items: ContextMenuItem[] = [
      { id: 'save', label: $_('context_menu.save_database'), action: () => onSave(doc.id) },
      { id: 'save-as', label: $_('context_menu.save_as'), action: () => onSaveAs(doc.id) },
      null,
      { id: 'close', label: $_('context_menu.close_database'), danger: true, action: () => onCloseWorkspace(doc.id) },
      {
        id: 'close-others',
        label: $_('context_menu.close_other_databases'),
        disabled: others.length === 0,
        action: async () => {
          for (const other of others) {
            await onCloseWorkspace(other.id);
          }
        },
      },
    ];
    openMenu({ kind: 'element', element: event.currentTarget as HTMLElement }, items, doc.title);
  }
</script>

<BottomSheet {open} title={$_('mobile.opened_databases')} detents="half" {onClose}>
  <div class="db-list">
    {#each dbDocuments as doc (doc.id)}
      <div class="db-row" class:active={doc.id === activeWorkspaceId}>
        <button
          type="button"
          class="db-select-btn"
          onclick={() => {
            onActivate(doc.id);
            onClose();
          }}
        >
          <span class="dirty-slot">{doc.dirty ? '●' : ''}</span>
          <span class="db-title">{doc.title}</span>
        </button>
        <button
          type="button"
          class="db-more-btn"
          aria-label={$_('mobile.more')}
          onclick={(event) => openWorkspaceMenu(event, doc)}
        >
          ⋯
        </button>
      </div>
    {/each}
  </div>

  {#snippet footer()}
    <div class="switcher-footer">
      <button type="button" class="footer-btn" onclick={() => { onClose(); void onOpen(); }}>
        {$_('nav.open')}
      </button>
      <button type="button" class="footer-btn" onclick={() => { onClose(); void onCreate(); }}>
        {$_('nav.create')}
      </button>
      <button type="button" class="footer-btn" onclick={() => { onClose(); onOpenSettings(); }}>
        {$_('nav.settings')}
      </button>
    </div>
  {/snippet}
</BottomSheet>

<style>
  .db-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .db-row {
    display: flex;
    align-items: center;
    min-height: 52px;
    border-radius: var(--control-radius-soft);
    border: 1px solid var(--border-color);
    background: var(--bg-base);
    overflow: hidden;
  }

  .db-row.active {
    border-color: var(--accent-primary);
    background: var(--accent-soft-bg);
  }

  .db-select-btn {
    flex: 1;
    min-width: 0;
    min-height: 52px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    gap: 8px;
    text-align: left;
  }

  .dirty-slot {
    width: 12px;
    color: var(--accent-primary);
    font-size: 11px;
    flex-shrink: 0;
    text-align: center;
  }

  .db-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-base);
    font-weight: 600;
    color: var(--text-primary);
  }

  .db-more-btn {
    width: 48px;
    height: 52px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    color: var(--text-secondary);
    flex-shrink: 0;
  }

  .switcher-footer {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .footer-btn {
    min-height: 44px;
    padding: 0 10px;
    border-radius: var(--control-radius);
    background: var(--bg-surface-active);
    color: var(--text-primary);
    font-size: var(--text-sm);
    font-weight: 600;
  }
</style>
