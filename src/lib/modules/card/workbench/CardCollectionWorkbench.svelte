<script lang="ts">
  import type { Component } from 'svelte';
  import { onDestroy } from 'svelte';
  import CardList from '#lib/components/CardList.svelte';
  import CardEditor from '#lib/components/CardEditor.svelte';
  import WorkspaceMetadataStatus from './WorkspaceMetadataStatus.svelte';
  import { activeTab } from '#lib/stores/db.ts';
  import {
    editorState,
    clearSearchError,
    handleSearch,
    setAllCards,
    setSelectedCards,
    setTotalCards,
  } from '#lib/stores/editor.svelte.ts';
  import { DEFAULT_SEARCH_FILTERS } from '#lib/types/index.ts';
  import { createCdbEditorSnapshot } from '#lib/core/workspace/cdbEditorSnapshot.ts';
  import CardSurfaceRail from '#lib/modules/card/workbench/CardSurfaceRail.svelte';
  import {
    cardSurfaceState,
    type CardSurfaceId,
  } from '#lib/modules/card/workbench/surfaceState.svelte.ts';
  import { documentRuntime } from '#lib/platform/appRuntime.ts';
  import { layoutState } from '#lib/stores/layoutMode.svelte.ts';
  import { _ } from 'svelte-i18n';
  import {
    getCardExplorerState,
    getCardWorkspaceUi,
    loadWorkspaceMetadataForPath,
    setCardExplorerState,
    setCardWorkspaceUi,
    workspaceMetadataState,
  } from '#lib/modules/card/workbench/workspaceMetadataState.svelte.ts';

  const focusMode = $derived(cardSurfaceState.activeSurface !== 'card');
  type SurfaceMetadata = {
    surfaceId?: string;
    labelKey?: string;
    icon?: string;
    requiresWorkspaceMetadata?: boolean;
  };

  const extensionSurfaces: Array<{
    surfaceId: string;
    requiresWorkspaceMetadata: boolean;
    contribution: ReturnType<typeof documentRuntime.registry.findWorkbenchContributions>[number];
  }> = documentRuntime.registry
    .findWorkbenchContributions('card.workbench', 'surface')
    .flatMap((contribution) => {
      const metadata = contribution.metadata as SurfaceMetadata | undefined;
      const surfaceId = metadata?.surfaceId;
      return typeof surfaceId === 'string'
        ? [{
            surfaceId,
            requiresWorkspaceMetadata: metadata?.requiresWorkspaceMetadata === true,
            contribution,
          }]
        : [];
    });
  const SURFACE_IDS = new Set<CardSurfaceId>([
    'card',
    ...extensionSurfaces.map(({ surfaceId }) => surfaceId),
  ]);
  let appliedMetadataPath = $state('');
  let appliedMetadataTabId = $state('');
  let applyingMetadataTabId = '';
  let metadataApplySequence = 0;
  let requestedMetadataPath = '';
  let hydratedTabId = '';
  let lastPersistedUiKey = '';
  let lastPersistedExplorerKey = '';
  let loadedExtensionSurface = $state<{
    id: CardSurfaceId;
    component: Component;
  } | null>(null);
  let extensionSurfaceError = $state('');
  let extensionLoadSequence = 0;
  let compactExplorerCollapsed = $state(false);
  const isCompact = $derived(layoutState.mode === 'compact');

  onDestroy(() => { metadataApplySequence += 1; });

  const metadataReadyForActiveTab = $derived(
    appliedMetadataTabId === $activeTab?.id
    && appliedMetadataPath === $activeTab?.path
    && workspaceMetadataState.ready
    && workspaceMetadataState.cdbPath === $activeTab?.path,
  );

  $effect(() => {
    cardSurfaceState.scriptSelectionReady = metadataReadyForActiveTab;
  });

  $effect(() => {
    const surfaceId = cardSurfaceState.activeSurface;
    const descriptor = extensionSurfaces.find((entry) => entry.surfaceId === surfaceId)?.contribution;
    if (!descriptor) {
      loadedExtensionSurface = null;
      extensionSurfaceError = '';
      return;
    }
    if (loadedExtensionSurface?.id === surfaceId) return;

    const sequence = ++extensionLoadSequence;
    extensionSurfaceError = '';
    void descriptor.component()
      .then((module) => {
        if (sequence !== extensionLoadSequence || cardSurfaceState.activeSurface !== surfaceId) return;
        loadedExtensionSurface = {
          id: surfaceId,
          component: (module as { default: Component }).default,
        };
      })
      .catch((error) => {
        if (sequence !== extensionLoadSequence) return;
        extensionSurfaceError = error instanceof Error ? error.message : String(error);
      });
  });

  $effect(() => {
    const tab = $activeTab;
    const nextTabId = tab?.id ?? '';
    if (nextTabId === hydratedTabId) return;

    hydratedTabId = nextTabId;
    metadataApplySequence += 1;
    appliedMetadataPath = '';
    appliedMetadataTabId = '';
    applyingMetadataTabId = '';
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
    metadataApplySequence += 1;
    appliedMetadataPath = '';
    appliedMetadataTabId = '';
    applyingMetadataTabId = '';
    lastPersistedUiKey = '';
    lastPersistedExplorerKey = '';
    loadWorkspaceMetadataForPath(path);
  });

  $effect(() => {
    const path = workspaceMetadataState.cdbPath;
    const tabId = $activeTab?.id ?? '';
    workspaceMetadataState.ready;
    workspaceMetadataState.metadata;
    if (!path || !tabId || $activeTab?.path !== path || !workspaceMetadataState.ready
      || applyingMetadataTabId === tabId || (appliedMetadataPath === path && appliedMetadataTabId === tabId)) return;
    applyingMetadataTabId = tabId;
    const sequence = metadataApplySequence;
    const finishRestoration = () => {
      if (sequence !== metadataApplySequence || $activeTab?.id !== tabId || workspaceMetadataState.cdbPath !== path) return;
      appliedMetadataPath = path;
      appliedMetadataTabId = tabId;
    };

    const cardWorkspace = getCardWorkspaceUi();
    if (cardWorkspace) {
      if (
        typeof cardWorkspace.activeSurface === 'string'
        && SURFACE_IDS.has(cardWorkspace.activeSurface as CardSurfaceId)
      ) {
        cardSurfaceState.activeSurface = cardWorkspace.activeSurface as CardSurfaceId;
      } else if (!SURFACE_IDS.has(cardSurfaceState.activeSurface)) {
        cardSurfaceState.activeSurface = 'card';
      }

      if (typeof cardWorkspace.explorerPinned === 'boolean') {
        cardSurfaceState.explorerPinned = cardWorkspace.explorerPinned;
      }
    }

    const explorer = getCardExplorerState();
    if (explorer) {
      const filters = { ...DEFAULT_SEARCH_FILTERS, ...(explorer.filters ?? {}) };
      const selectedIds = Array.isArray(explorer.selectedIds) ? [...explorer.selectedIds] : [];
      const selectedId = typeof explorer.selectedId === 'number' ? explorer.selectedId : selectedIds[0] ?? null;
      const anchorId = typeof explorer.selectionAnchorId === 'number' ? explorer.selectionAnchorId : selectedId;
      const page = Number.isInteger(explorer.page) && Number(explorer.page) > 0
        ? Number(explorer.page)
        : 1;
      editorState.searchFilters = filters;
      editorState.appliedFilters = filters;
      editorState.currentPage = page;
      void handleSearch(false, false)
        .then((ok) => {
          if (sequence !== metadataApplySequence || $activeTab?.id !== tabId || workspaceMetadataState.cdbPath !== path) return;
          if (ok) setSelectedCards(selectedIds, selectedId, anchorId);
        })
        .catch((error) => {
          console.error('Failed to restore the saved Card Explorer search:', error);
        })
        .finally(() => {
          // Even a rejected search must release the restoration latch; otherwise
          // script/image surfaces can stay disabled for this workspace.
          finishRestoration();
        });
      lastPersistedExplorerKey = JSON.stringify({
        filters,
        selectedIds,
        selectedId,
        selectionAnchorId: anchorId,
        page,
      });
    } else {
      finishRestoration();
    }

    lastPersistedUiKey = JSON.stringify({
      path,
      activeSurface: cardSurfaceState.activeSurface,
      explorerPinned: cardSurfaceState.explorerPinned,
    });
  });

  $effect(() => {
    const path = workspaceMetadataState.cdbPath;
    const nextKey = JSON.stringify({
      path,
      activeSurface: cardSurfaceState.activeSurface,
      explorerPinned: cardSurfaceState.explorerPinned,
    });
    if (!path || !workspaceMetadataState.ready || appliedMetadataPath !== path || nextKey === lastPersistedUiKey) {
      return;
    }

    lastPersistedUiKey = nextKey;
    setCardWorkspaceUi({
      activeSurface: cardSurfaceState.activeSurface,
      explorerPinned: cardSurfaceState.explorerPinned,
    });
  });

  $effect(() => {
    const path = workspaceMetadataState.cdbPath;
    const nextKey = JSON.stringify({
      filters: editorState.appliedFilters,
      selectedIds: editorState.selectedIds,
      selectedId: editorState.selectedId,
      selectionAnchorId: editorState.selectionAnchorId,
      page: editorState.currentPage,
    });
    if (!path || !workspaceMetadataState.ready || appliedMetadataPath !== path || nextKey === lastPersistedExplorerKey) {
      return;
    }

    lastPersistedExplorerKey = nextKey;
    setCardExplorerState({
      filters: editorState.appliedFilters,
      selectedIds: editorState.selectedIds,
      selectedId: editorState.selectedId,
      selectionAnchorId: editorState.selectionAnchorId,
      page: editorState.currentPage,
    });
  });
</script>

<div class="workbench-shell">
  <WorkspaceMetadataStatus />
  <div
    class="editor-layout"
    class:focus-mode={focusMode}
    class:explorer-pinned={cardSurfaceState.explorerPinned}
    class:compact-mode={isCompact}
    class:compact-collapsed={isCompact && compactExplorerCollapsed}
  >
    {#if isCompact && compactExplorerCollapsed}
      <button
        type="button"
        class="compact-expand-btn"
        onclick={() => { compactExplorerCollapsed = false; }}
        aria-label={$_('mobile.expand_explorer')}
        title={$_('mobile.expand_explorer')}
      >
        ▶
      </button>
    {/if}
    <div class="explorer-shell" class:pinned={cardSurfaceState.explorerPinned}>
      <div class="explorer-panel">
        {#if isCompact && !compactExplorerCollapsed}
          <button
            type="button"
            class="compact-collapse-btn"
            onclick={() => { compactExplorerCollapsed = true; }}
            aria-label={$_('mobile.collapse_explorer')}
            title={$_('mobile.collapse_explorer')}
          >
            ◀
          </button>
        {/if}
        <CardList />
      </div>
    </div>

    <CardSurfaceRail />

    <div class="surface-host">
      <div class="card-surface-pane" class:hidden={cardSurfaceState.activeSurface !== 'card'}>
        <CardEditor />
      </div>
      {#if cardSurfaceState.activeSurface !== 'card'}
        {#if extensionSurfaceError}
          <div class="surface-error" role="alert">{extensionSurfaceError}</div>
        {:else if loadedExtensionSurface?.id === cardSurfaceState.activeSurface
          && (!extensionSurfaces.find((entry) => entry.surfaceId === cardSurfaceState.activeSurface)?.requiresWorkspaceMetadata
            || metadataReadyForActiveTab)}
          {@const ExtensionSurface = loadedExtensionSurface.component}
          <ExtensionSurface />
        {/if}
      {/if}
    </div>
  </div>
</div>

<style>
  .workbench-shell {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  .editor-layout {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: var(--bg-base);
  }

  .explorer-shell {
    flex: 0 0 23rem;
    min-width: 23rem;
    max-width: 23rem;
    height: 100%;
    position: relative;
    z-index: 18;
    transition: flex-basis 0.18s ease, min-width 0.18s ease, max-width 0.18s ease;
  }

  .explorer-panel {
    width: 23rem;
    height: 100%;
    transition: transform 0.18s ease, box-shadow 0.18s ease;
  }

  .focus-mode:not(.explorer-pinned) .explorer-shell {
    flex-basis: 20px;
    min-width: 20px;
    max-width: 20px;
  }

  .focus-mode:not(.explorer-pinned) .explorer-panel {
    transform: translateX(calc(-23rem + 20px));
    box-shadow: none;
  }

  .focus-mode:not(.explorer-pinned) .explorer-shell:hover {
    z-index: 45;
  }

  .focus-mode:not(.explorer-pinned) .explorer-shell:hover .explorer-panel,
  .focus-mode:not(.explorer-pinned) .explorer-shell:focus-within .explorer-panel {
    transform: translateX(0);
    box-shadow: var(--shadow-popover);
  }

  .focus-mode:not(.explorer-pinned) .explorer-shell::after {
    content: '';
    position: absolute;
    inset: 0 0 0 auto;
    width: 20px;
    border-right: 1px solid var(--border-color);
    background:
      linear-gradient(90deg, transparent, color-mix(in srgb, var(--bg-surface) 96%, var(--bg-base)));
    pointer-events: none;
  }

  .surface-host {
    flex: 1;
    min-width: 0;
    height: 100%;
    overflow: hidden;
  }

  .card-surface-pane {
    width: 100%;
    height: 100%;
  }

  .card-surface-pane.hidden {
    display: none;
  }

  .surface-error {
    display: grid;
    place-items: center;
    height: 100%;
    padding: 2rem;
    color: var(--state-danger-fg);
    text-align: center;
  }

  .compact-mode .explorer-shell {
    flex: 0 0 clamp(17rem, 30vw, 23rem);
    min-width: clamp(17rem, 30vw, 23rem);
    max-width: clamp(17rem, 30vw, 23rem);
  }

  .compact-mode .explorer-panel {
    position: relative;
    width: 100%;
  }

  .compact-mode .explorer-panel :global(.list-pane) {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    max-width: none;
  }

  .compact-mode.compact-collapsed .explorer-shell {
    flex: 0 0 0;
    min-width: 0;
    max-width: 0;
    overflow: hidden;
  }

  .compact-collapse-btn,
  .compact-expand-btn {
    position: absolute;
    top: 8px;
    z-index: 30;
    width: 28px;
    height: 28px;
    border-radius: var(--control-radius);
    background: var(--bg-surface-active);
    color: var(--text-primary);
    border: 1px solid var(--border-color);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
  }

  .compact-collapse-btn {
    right: 6px;
  }

  .compact-expand-btn {
    left: 6px;
  }
</style>
