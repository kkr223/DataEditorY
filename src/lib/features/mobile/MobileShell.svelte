<script lang="ts">
  import { onMount } from 'svelte';
  import { _ } from 'svelte-i18n';
  import { activeTab, getLastUndoLabel, hasUndoableAction, recentCdbHistory, refreshSearchAfterMutation, undoLastOperationInTab } from '#lib/stores/db.ts';
  import { clearSearchError, editorState, handleSearch, setAllCards, setSelectedCards, setTotalCards } from '#lib/stores/editor.svelte.ts';
  import { createCdbEditorSnapshot } from '#lib/core/workspace/cdbEditorSnapshot.ts';
  import { loadWorkspaceMetadataForPath } from '#lib/modules/card/workbench/workspaceMetadataState.svelte.ts';
  import { saveWorkspaceDocument, saveWorkspaceDocumentAs } from '#lib/application/workspace/commandBus.ts';
  import { openMenu, type ContextMenuItem } from '#lib/features/context-menu/menu.svelte.ts';
  import { openBatchCdbEditTool } from '#lib/features/context-menu/cardTools.svelte.ts';
  import { dispatchAppShortcut } from '#lib/utils/shortcuts.ts';
  import { showToast } from '#lib/stores/toast.svelte.ts';
  import { host } from '#lib/platform/host/index.ts';
  import { safeLocalStorage } from '#lib/platform/host/safeStorage.ts';
  import {
    getCurrentMobileView,
    navigatePop,
    navigatePush,
    navigateReset,
    startMobileHistorySync,
  } from './navigation.svelte.ts';
  import CdbSwitcherSheet from './components/CdbSwitcherSheet.svelte';
  import EditorView from './views/EditorView.svelte';
  import ExplorerView from './views/ExplorerView.svelte';
  import HomeView from './views/HomeView.svelte';
  import SettingsView from './views/SettingsView.svelte';

  const SWIPE_PREF_KEY = 'dataeditory:mobile-swipe-switch';
  const DENSITY_PREF_KEY = 'dataeditory:mobile-row-density';

  let {
    theme = 'dark',
    extensionTools = [],
    onOpen,
    onCreate,
    onOpenRecent,
    onRemoveRecent,
    onActivateWorkspace,
    onCloseWorkspace,
    onCreateFilteredCdb,
    onOpenExtensionTool,
    onToggleTheme,
    onToggleLanguage,
  }: {
    theme?: 'dark' | 'light';
    extensionTools?: Array<{ id: string; label: string; disabled?: boolean }>;
    onOpen: () => void | Promise<void>;
    onCreate: () => void | Promise<void>;
    onOpenRecent: (path: string) => void | Promise<void>;
    onRemoveRecent: (path: string) => void;
    onActivateWorkspace: (id: string) => void;
    onCloseWorkspace: (id: string) => Promise<boolean>;
    onCreateFilteredCdb: () => void | Promise<void>;
    onOpenExtensionTool: (id: string) => void;
    onToggleTheme: () => void;
    onToggleLanguage: () => void;
  } = $props();

  let isCdbSwitcherOpen = $state(false);
  let hydratedTabId = '';
  let requestedMetadataPath = '';
  let swipeToSwitch = $state(safeLocalStorage.getItem(SWIPE_PREF_KEY) !== '0');
  let rowDensity = $state<'comfortable' | 'compact'>(
    safeLocalStorage.getItem(DENSITY_PREF_KEY) === 'compact' ? 'compact' : 'comfortable',
  );

  const currentView = $derived(getCurrentMobileView());

  onMount(() => {
    const stopHistory = startMobileHistorySync();
    return () => {
      stopHistory();
    };
  });

  // Keep editorState and workspaceMetadataState hydrated with the active CDB tab.
  $effect(() => {
    const tab = $activeTab;
    const nextTabId = tab?.id ?? '';
    if (nextTabId === hydratedTabId) return;

    hydratedTabId = nextTabId;
    clearSearchError();
    if (!tab) {
      setAllCards([]);
      setTotalCards(0);
      return;
    }

    const snapshot = createCdbEditorSnapshot(tab);
    editorState.searchFilters = snapshot.filters;
    editorState.appliedFilters = snapshot.filters;
    editorState.currentPage = snapshot.page;
    setAllCards(snapshot.cards);
    setTotalCards(snapshot.total);
    setSelectedCards(
      snapshot.selectedIds,
      snapshot.selectedId,
      snapshot.selectionAnchorId,
    );
  });

  $effect(() => {
    const path = $activeTab?.path ?? '';
    if (path === requestedMetadataPath) return;
    requestedMetadataPath = path;
    loadWorkspaceMetadataForPath(path);
  });

  // Sync root view with active CDB lifecycle.
  $effect(() => {
    const tab = $activeTab;
    const view = getCurrentMobileView();
    if (tab && view.kind === 'home') {
      navigateReset({ kind: 'explorer', tabId: tab.id });
    } else if (tab && (view.kind === 'explorer' || view.kind === 'editor') && view.tabId !== tab.id) {
      navigateReset({ kind: 'explorer', tabId: tab.id });
    } else if (!tab && (view.kind === 'explorer' || view.kind === 'editor')) {
      navigateReset({ kind: 'home' });
    }
  });

  async function handleSaveActiveCdb() {
    const tabId = $activeTab?.id;
    if (!tabId) return;
    const ok = await saveWorkspaceDocument(tabId);
    showToast($_(ok ? 'editor.save_success' : 'editor.save_failed'), ok ? 'success' : 'error');
  }

  async function handleUndoCdbOperation() {
    const tabId = $activeTab?.id;
    if (!tabId || !hasUndoableAction()) return;
    const lastUndoLabel = getLastUndoLabel();
    const detail = lastUndoLabel
      ? $_('editor.undo_last_action', { values: { action: lastUndoLabel } })
      : '';
    const confirmed = await host.dialogs.confirm(
      $_('editor.undo_confirm', { values: { detail: detail ? `\n${detail}` : '' } }),
      { title: $_('editor.undo_title'), kind: 'warning' },
    );
    if (!confirmed) return;

    const ok = await undoLastOperationInTab(tabId, false);
    if (!ok) {
      showToast($_('editor.undo_failed'), 'error');
      return;
    }
    await refreshSearchAfterMutation(tabId, () => handleSearch(true));
    showToast($_('editor.undo_success'), 'success');
  }

  function openMoreMenu(anchor: HTMLElement) {
    const hasActiveCdb = Boolean($activeTab?.path);
    const items: ContextMenuItem[] = [
      {
        id: 'filtered-cdb',
        label: $_('nav.create_filtered_cdb'),
        disabled: !hasActiveCdb,
        action: onCreateFilteredCdb,
      },
      {
        id: 'batch-cdb',
        label: $_('nav.tools_batch_cdb'),
        disabled: !hasActiveCdb,
        action: openBatchCdbEditTool,
      },
      ...extensionTools.map((tool) => ({
        id: `ext-${tool.id}`,
        label: tool.label,
        disabled: tool.disabled,
        action: () => onOpenExtensionTool(tool.id),
      })),
      null,
      {
        id: 'theme',
        label: theme === 'dark' ? $_('nav.day_mode') : $_('nav.night_mode'),
        action: onToggleTheme,
      },
      {
        id: 'lang',
        label: '中 / EN',
        action: onToggleLanguage,
      },
      {
        id: 'settings',
        label: $_('nav.settings'),
        action: () => navigatePush({ kind: 'settings' }),
      },
    ];
    openMenu({ kind: 'element', element: anchor }, items, $_('mobile.more'));
  }

  function setSwipeToSwitch(next: boolean) {
    swipeToSwitch = next;
    safeLocalStorage.setItem(SWIPE_PREF_KEY, next ? '1' : '0');
  }

  function setRowDensity(next: 'comfortable' | 'compact') {
    rowDensity = next;
    safeLocalStorage.setItem(DENSITY_PREF_KEY, next);
  }
</script>

<div class="mobile-shell">
  {#if currentView.kind === 'home'}
    <HomeView
      {theme}
      recentEntries={$recentCdbHistory}
      {onOpen}
      {onCreate}
      {onOpenRecent}
      {onRemoveRecent}
      onOpenSettings={() => navigatePush({ kind: 'settings' })}
      {onToggleTheme}
      {onToggleLanguage}
    />
  {:else if currentView.kind === 'explorer'}
    <ExplorerView
      {rowDensity}
      onOpenCdbSwitcher={() => { isCdbSwitcherOpen = true; }}
      onSaveWorkspace={handleSaveActiveCdb}
      onOpenCard={(cardId) => {
        if ($activeTab?.id) {
          navigatePush({ kind: 'editor', tabId: $activeTab.id, cardId });
        }
      }}
      onNewCard={() => {
        if ($activeTab?.id) {
          dispatchAppShortcut('new-card');
          navigatePush({ kind: 'editor', tabId: $activeTab.id, cardId: null });
        }
      }}
      onOpenMoreMenu={openMoreMenu}
    />
  {:else if currentView.kind === 'editor'}
    <EditorView
      swipeEnabled={swipeToSwitch}
      onBack={() => navigatePop()}
      onUndoCdbOperation={handleUndoCdbOperation}
    />
  {:else if currentView.kind === 'settings'}
    <SettingsView
      {swipeToSwitch}
      {rowDensity}
      onBack={() => navigatePop()}
      onChangeSwipeToSwitch={setSwipeToSwitch}
      onChangeRowDensity={setRowDensity}
    />
  {/if}
</div>

<CdbSwitcherSheet
  open={isCdbSwitcherOpen}
  activeWorkspaceId={$activeTab?.id ?? null}
  onClose={() => { isCdbSwitcherOpen = false; }}
  onActivate={onActivateWorkspace}
  onSave={saveWorkspaceDocument}
  onSaveAs={saveWorkspaceDocumentAs}
  {onCloseWorkspace}
  {onOpen}
  {onCreate}
  onOpenSettings={() => navigatePush({ kind: 'settings' })}
/>

<style>
  .mobile-shell {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--bg-base);
  }
</style>
