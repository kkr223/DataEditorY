<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { _ } from 'svelte-i18n';
  import { activeTab, isDbLoaded } from '#lib/stores/db.ts';
  import {
    appendNextPage,
    clearSearchError,
    clearSelection,
    editorState,
    getAllCards,
    getTotalCards,
    handleReset,
    handleSearch,
    MOBILE_CONTINUOUS_LOAD_LIMIT,
    setSelectedCards,
    setSingleSelectedCard,
    toggleCardSelection,
  } from '#lib/stores/editor.svelte.ts';
  import {
    buildActiveFilterChips,
    countActiveSearchFilters,
    formatCardMetaSummary,
    getCardTypeTone,
  } from '#lib/features/card-editor/cardListHelpers.ts';
  import { CARD_LIST_PAGE_SIZE } from '#lib/features/card-editor/controller.ts';
  import { handleDeleteSelection } from '#lib/features/card-editor/selectionActions.ts';
  import { setCardClipboard } from '#lib/stores/cardClipboard.svelte.ts';
  import { showToast } from '#lib/stores/toast.svelte.ts';
  import { openCardActionMenu } from '#lib/features/context-menu/cardMenu.ts';
  import { cardToolState } from '#lib/features/context-menu/cardTools.svelte.ts';
  import { openMenu, type ContextMenuItem } from '#lib/features/context-menu/menu.svelte.ts';
  import { upsertCardGroup, workspaceMetadataState } from '#lib/modules/card/workbench/workspaceMetadataState.svelte.ts';
  import { commitWorkspaceCardDraft } from '#lib/modules/card/workbench/cardDraftWorkspaceState.svelte.ts';
  import { readTextFile } from '#lib/native/assetApi.ts';
  import { host } from '#lib/platform/host/index.ts';
  import { DEFAULT_SEARCH_FILTERS, type SearchFilters } from '#lib/types/index.ts';
  import { longPress } from '#lib/actions/longPress.ts';
  import CardFilterChips from '#lib/features/card-editor/components/CardFilterChips.svelte';
  import CardFilterForm from '#lib/features/card-editor/components/CardFilterForm.svelte';
  import BottomActionBar from '../components/BottomActionBar.svelte';
  import BottomSheet from '../components/BottomSheet.svelte';
  import MobileTopBar from '../components/MobileTopBar.svelte';
  import SelectionBar from '../components/SelectionBar.svelte';
  import { registerMobileOverlay } from '../navigation.svelte.ts';

  let {
    rowDensity = 'comfortable',
    onOpenCdbSwitcher,
    onSaveWorkspace,
    onOpenCard,
    onNewCard,
    onOpenMoreMenu,
  }: {
    rowDensity?: 'comfortable' | 'compact';
    onOpenCdbSwitcher: () => void;
    onSaveWorkspace: () => void | Promise<void>;
    onOpenCard: (cardId: number) => void | Promise<void>;
    onNewCard: () => void | Promise<void>;
    onOpenMoreMenu: (anchor: HTMLElement) => void;
  } = $props();

  const ROW_HEIGHT = $derived(rowDensity === 'compact' ? 44 : 56);
  const VIRTUAL_BUFFER = 8;

  let isSelectionMode = $state(false);
  let isFilterSheetOpen = $state(false);
  let draftFilters = $state<SearchFilters>({ ...DEFAULT_SEARCH_FILTERS });
  let isLoadingMore = $state(false);
  let loadLimitReached = $state(false);
  let jumpPageInput = $state('');

  let listContainer = $state<HTMLDivElement | null>(null);
  let scrollTop = $state(0);
  let viewportHeight = $state(0);

  const cards = $derived(getAllCards());
  const totalCards = $derived(getTotalCards());
  const totalPages = $derived(Math.max(1, Math.ceil(totalCards / CARD_LIST_PAGE_SIZE)));
  const selectedIdsSet = $derived(new Set(editorState.selectedIds));
  const activeFilterCount = $derived(countActiveSearchFilters(editorState.appliedFilters));
  const activeFilterChips = $derived(buildActiveFilterChips(editorState.appliedFilters, (k) => $_(k)));

  const virtualStartIndex = $derived(Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - VIRTUAL_BUFFER));
  const virtualEndIndex = $derived(
    Math.min(cards.length, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + VIRTUAL_BUFFER),
  );
  const virtualCards = $derived(cards.slice(virtualStartIndex, virtualEndIndex));
  const topSpacer = $derived(virtualStartIndex * ROW_HEIGHT);
  const bottomSpacer = $derived(Math.max(0, (cards.length - virtualEndIndex) * ROW_HEIGHT));

  $effect(() => {
    if (!isFilterSheetOpen) return;
    return registerMobileOverlay(() => { isFilterSheetOpen = false; });
  });

  $effect(() => {
    if (!isSelectionMode) return;
    return registerMobileOverlay(exitSelectionMode);
  });

  $effect(() => {
    editorState.appliedFilters;
    loadLimitReached = cards.length >= MOBILE_CONTINUOUS_LOAD_LIMIT && cards.length < totalCards;
  });

  onMount(() => {
    const updateViewport = () => {
      scrollTop = listContainer?.scrollTop ?? 0;
      viewportHeight = listContainer?.clientHeight ?? 0;
    };
    updateViewport();
    const observer = new ResizeObserver(updateViewport);
    if (listContainer) observer.observe(listContainer);
    return () => observer.disconnect();
  });

  let scrollRafId: number | null = null;
  function handleScroll() {
    if (scrollRafId !== null) return;
    scrollRafId = requestAnimationFrame(() => {
      scrollRafId = null;
      if (!listContainer) return;
      scrollTop = listContainer.scrollTop;
      viewportHeight = listContainer.clientHeight;
      const distanceToBottom = listContainer.scrollHeight - (scrollTop + viewportHeight);
      if (distanceToBottom < 220 && !isLoadingMore && !loadLimitReached && cards.length < totalCards) {
        void loadMore();
      }
    });
  }

  async function loadMore() {
    if (isLoadingMore || loadLimitReached) return;
    isLoadingMore = true;
    try {
      const status = await appendNextPage();
      if (status === 'limit') loadLimitReached = true;
    } finally {
      isLoadingMore = false;
    }
  }

  async function runQuickSearch() {
    loadLimitReached = false;
    await handleSearch(false, true);
    if (listContainer) listContainer.scrollTop = 0;
  }

  function openFilterSheet() {
    draftFilters = { ...editorState.searchFilters };
    isFilterSheetOpen = true;
  }

  async function applyFilterSheet() {
    editorState.searchFilters = { ...draftFilters };
    loadLimitReached = false;
    const ok = await handleSearch(false, true);
    if (ok) {
      isFilterSheetOpen = false;
      if (listContainer) listContainer.scrollTop = 0;
    }
  }

  async function resetFilterSheet() {
    draftFilters = { ...DEFAULT_SEARCH_FILTERS };
    loadLimitReached = false;
    await handleReset();
    isFilterSheetOpen = false;
    if (listContainer) listContainer.scrollTop = 0;
  }

  async function clearFilterChip(key: keyof SearchFilters) {
    const nextFilters = {
      ...editorState.appliedFilters,
      [key]: '',
      ...(key === 'type' ? { subtype: '' } : {}),
    };
    editorState.searchFilters = nextFilters;
    editorState.appliedFilters = nextFilters;
    loadLimitReached = false;
    await handleSearch(false, true);
  }

  async function handleJumpPage() {
    const p = parseInt(jumpPageInput, 10);
    if (Number.isNaN(p)) return;
    const target = Math.max(1, Math.min(p, totalPages));
    editorState.currentPage = target;
    loadLimitReached = false;
    await handleSearch(true, false);
    if (listContainer) listContainer.scrollTop = 0;
    jumpPageInput = '';
  }

  async function importDeckTextIntoDraft() {
    const selected = await host.dialogs.open({
      multiple: false,
      filters: [{ name: 'YDK / Text', extensions: ['ydk', 'txt'] }],
    });
    if (!selected || typeof selected !== 'string') return;
    draftFilters.deckText = await readTextFile(selected);
  }

  function enterSelectionMode(code: number) {
    navigator.vibrate?.(10);
    isSelectionMode = true;
    if (!selectedIdsSet.has(code)) {
      setSelectedCards([code], code);
    }
  }

  function exitSelectionMode() {
    isSelectionMode = false;
    clearSelection();
  }

  function handleRowTap(code: number) {
    if (isSelectionMode) {
      toggleCardSelection(code);
      return;
    }
    setSingleSelectedCard(code);
    void onOpenCard(code);
  }

  function toggleSelectPage() {
    const allSelected = cards.length > 0 && cards.every((c) => selectedIdsSet.has(c.code));
    if (allSelected) {
      clearSelection();
    } else {
      setSelectedCards(cards.map((c) => c.code), editorState.selectedId ?? cards[0]?.code ?? null);
    }
  }

  async function openBatchTool(kind: 'batch' | 'showcase') {
    const tab = $activeTab;
    if (!tab || editorState.selectedIds.length === 0) return;
    if (!(await commitWorkspaceCardDraft(tab.id))) return;
    const ids = [...editorState.selectedIds];
    let groupId: string | undefined;
    if (kind === 'batch') {
      if (!workspaceMetadataState.ready || workspaceMetadataState.cdbPath !== tab.path) return;
      groupId = upsertCardGroup({
        name: $_('context_menu.selected_group', { values: { count: String(ids.length) } }),
        cardIds: ids,
        source: 'selection',
      }).id;
    }
    cardToolState.request = { id: crypto.randomUUID(), tabId: tab.id, cardIds: ids, kind, groupId };
  }

  function openBatchCopyMenu(event: MouseEvent) {
    const selectedCards = cards.filter((c) => selectedIdsSet.has(c.code));
    if (selectedCards.length === 0) return;
    const items: ContextMenuItem[] = [
      {
        id: 'copy-names',
        label: $_('context_menu.copy_names'),
        action: async () => {
          await navigator.clipboard.writeText(selectedCards.map((c) => c.name ?? '').join('\n'));
          showToast($_('mobile.copy'), 'success');
        },
      },
      {
        id: 'copy-codes',
        label: $_('context_menu.copy_codes'),
        action: async () => {
          await navigator.clipboard.writeText(selectedCards.map((c) => String(c.code)).join('\n'));
          showToast($_('mobile.copy'), 'success');
        },
      },
      {
        id: 'copy-data',
        label: $_('context_menu.copy_cards'),
        action: () => setCardClipboard(selectedCards),
      },
    ];
    openMenu({ kind: 'element', element: event.currentTarget as HTMLElement }, items);
  }

  async function deleteSelected() {
    const tab = $activeTab;
    if (!tab || editorState.selectedIds.length === 0) return;
    await handleDeleteSelection(tab.id, [...editorState.selectedIds]);
    if (editorState.selectedIds.length === 0) {
      isSelectionMode = false;
    }
  }

  const allPageSelected = $derived(
    cards.length > 0 && cards.every((c) => selectedIdsSet.has(c.code)),
  );
</script>

<div class="explorer-view">
  {#if isSelectionMode}
    <SelectionBar
      selectedCount={editorState.selectedIds.length}
      {allPageSelected}
      onExit={exitSelectionMode}
      onToggleSelectPage={toggleSelectPage}
    />
  {:else}
    <MobileTopBar dirty={Boolean($activeTab?.isDirty)}>
      {#snippet titleSlot()}
        <button type="button" class="cdb-switcher-btn" onclick={onOpenCdbSwitcher}>
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
          <span class="cdb-title">{$activeTab?.name ?? 'DataEditorY'}</span>
          {#if $activeTab?.isDirty}
            <span class="dirty-dot" aria-label="Unsaved">●</span>
          {/if}
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </button>
      {/snippet}

      {#snippet right()}
        <button
          type="button"
          class="icon-btn"
          onclick={() => void onSaveWorkspace()}
          disabled={!$isDbLoaded}
          aria-label={$_('nav.save')}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
        </button>
        <button
          type="button"
          class="icon-btn"
          aria-label={$_('mobile.more')}
          onclick={(event) => onOpenMoreMenu(event.currentTarget as HTMLElement)}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg>
        </button>
      {/snippet}
    </MobileTopBar>
  {/if}

  <div class="search-bar-row">
    <form
      class="search-form"
      onsubmit={(event) => {
        event.preventDefault();
        void runQuickSearch();
      }}
    >
      <input
        type="search"
        enterkeyhint="search"
        placeholder={$_('search.name_placeholder')}
        bind:value={editorState.searchFilters.nameOrDesc}
      />
    </form>
    <button
      type="button"
      class="filter-btn"
      class:has-filters={activeFilterCount > 0}
      onclick={openFilterSheet}
      aria-label={$_('mobile.filters')}
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill={activeFilterCount > 0 ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
      {#if activeFilterCount > 0}
        <span class="filter-badge">{activeFilterCount}</span>
      {/if}
    </button>
  </div>

  <CardFilterChips
    chips={activeFilterChips}
    touch={true}
    onClearChip={(key) => void clearFilterChip(key)}
  />

  <div class="stats-strip">
    <span>{$_('mobile.total_cards', { values: { count: totalCards.toLocaleString() } })}</span>
  </div>

  <div class="card-list-scroll" bind:this={listContainer} onscroll={handleScroll}>
    {#if cards.length === 0}
      <div class="empty-state">{$_('editor.no_card')}</div>
    {:else}
      {#if topSpacer > 0}
        <div style:height={`${topSpacer}px`} aria-hidden="true"></div>
      {/if}
      {#each virtualCards as card (card.code)}
        {@const isSelected = selectedIdsSet.has(card.code)}
        <div
          class="card-row"
          class:compact={rowDensity === 'compact'}
          class:selected={isSelected}
          use:longPress={{
            disabled: isSelectionMode,
            onLongPress: () => enterSelectionMode(card.code),
          }}
        >
          <button type="button" class="row-main" onclick={() => handleRowTap(card.code)}>
            {#if isSelectionMode}
              <span class="row-check" class:checked={isSelected} aria-hidden="true">
                {isSelected ? '✓' : ''}
              </span>
            {/if}
            <div class="row-text">
              <div class="row-title-line">
                <span class={`card-name ${getCardTypeTone(card.type)}`}>{card.name}</span>
              </div>
              {#if rowDensity !== 'compact'}
                <div class="row-meta">{formatCardMetaSummary(card, (k) => $_(k))}</div>
              {/if}
            </div>
          </button>

          {#if !isSelectionMode}
            <button
              type="button"
              class="row-more-btn"
              aria-label={$_('mobile.more')}
              onclick={(event) => {
                event.stopPropagation();
                openCardActionMenu(
                  { kind: 'element', element: event.currentTarget as HTMLElement },
                  card.code,
                  card.name,
                );
              }}
            >
              ⋯
            </button>
          {/if}
        </div>
      {/each}
      {#if bottomSpacer > 0}
        <div style:height={`${bottomSpacer}px`} aria-hidden="true"></div>
      {/if}

      {#if loadLimitReached}
        <div class="limit-banner">
          <p>{$_('mobile.load_more_limit', { values: { count: String(cards.length) } })}</p>
          <div class="jump-row">
            <span>{$_('mobile.jump_page')}</span>
            <input type="number" inputmode="numeric" min="1" max={totalPages} bind:value={jumpPageInput} />
            <span>/ {totalPages}</span>
            <button type="button" class="jump-btn" onclick={() => void handleJumpPage()}>{$_('search.go')}</button>
          </div>
        </div>
      {/if}
    {/if}
  </div>

  {#if isSelectionMode}
    <BottomActionBar>
      <div class="batch-bar">
        <button
          type="button"
          class="batch-btn"
          disabled={editorState.selectedIds.length === 0}
          onclick={openBatchCopyMenu}
        >
          {$_('mobile.copy')}
        </button>
        <button
          type="button"
          class="batch-btn"
          disabled={editorState.selectedIds.length === 0}
          onclick={() => void openBatchTool('batch')}
        >
          {$_('mobile.batch_edit')}
        </button>
        <button
          type="button"
          class="batch-btn"
          disabled={editorState.selectedIds.length === 0}
          onclick={() => void openBatchTool('showcase')}
        >
          {$_('mobile.showcase')}
        </button>
        <button
          type="button"
          class="batch-btn danger"
          disabled={editorState.selectedIds.length === 0}
          onclick={() => void deleteSelected()}
        >
          {$_('mobile.delete')}
        </button>
      </div>
    </BottomActionBar>
  {:else}
    <button
      type="button"
      class="fab-new-card"
      onclick={() => void onNewCard()}
      aria-label={$_('editor.new_card')}
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
    </button>
  {/if}
</div>

<BottomSheet
  open={isFilterSheetOpen}
  title={$_('mobile.filters')}
  detents="full"
  onClose={() => { isFilterSheetOpen = false; }}
>
  <CardFilterForm
    bind:filters={draftFilters}
    searchError={editorState.searchError}
    showImageFolder={host.capabilities.directoryPicker}
    layout="mobile"
    onClearError={clearSearchError}
    onImportDeckText={importDeckTextIntoDraft}
  />

  {#snippet footer()}
    <button type="button" class="sheet-btn secondary" onclick={() => void resetFilterSheet()}>
      {$_('mobile.reset')}
    </button>
    <button type="button" class="sheet-btn primary" onclick={() => void applyFilterSheet()}>
      {$_('mobile.apply')}
    </button>
  {/snippet}
</BottomSheet>

<style>
  .explorer-view {
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--bg-base);
  }

  .cdb-switcher-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    max-width: 100%;
    padding: 0 6px;
    color: var(--text-primary);
    font-weight: 700;
    font-size: var(--text-md);
  }

  .cdb-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dirty-dot {
    color: var(--accent-primary);
    font-size: 10px;
    flex-shrink: 0;
  }

  .icon-btn {
    width: 44px;
    height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--control-radius);
    color: var(--text-primary);
  }

  .icon-btn:disabled {
    opacity: 0.4;
  }

  .search-bar-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border-color);
  }

  .search-form {
    flex: 1;
    min-width: 0;
  }

  .search-form input {
    width: 100%;
    min-height: 44px;
    padding: 8px 12px;
    font-size: var(--text-base);
  }

  .filter-btn {
    position: relative;
    width: 44px;
    height: 44px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--control-radius);
    background: var(--bg-surface-active);
    color: var(--text-primary);
    border: 1px solid var(--border-color);
  }

  .filter-btn.has-filters {
    color: var(--accent-primary);
    border-color: var(--accent-primary);
  }

  .filter-badge {
    position: absolute;
    top: 2px;
    right: 2px;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--accent-primary);
    color: var(--text-on-accent);
    font-size: 10px;
    font-weight: 700;
    display: grid;
    place-items: center;
  }

  .stats-strip {
    padding: 4px 14px;
    font-size: var(--text-xs);
    color: var(--text-secondary);
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border-color);
    font-variant-numeric: tabular-nums;
  }

  .card-list-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  .empty-state {
    padding: 40px 16px;
    text-align: center;
    color: var(--text-secondary);
    font-size: var(--text-sm);
  }

  .card-row {
    display: flex;
    align-items: center;
    height: 56px;
    border-bottom: 1px solid var(--border-color);
    background: var(--bg-surface);
  }

  .card-row.compact {
    height: 44px;
  }

  .card-row.selected {
    background: color-mix(in srgb, var(--accent-primary) 16%, var(--bg-surface));
  }

  .row-main {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0 14px;
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
  }

  .row-check {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: 2px solid var(--border-color);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 700;
    flex-shrink: 0;
  }

  .row-check.checked {
    background: var(--accent-primary);
    border-color: var(--accent-primary);
    color: var(--text-on-accent);
  }

  .row-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
  }

  .row-title-line {
    display: flex;
    align-items: center;
    min-width: 0;
  }

  .card-name {
    font-size: var(--text-base);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-meta {
    font-size: var(--text-xs);
    color: var(--text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .row-more-btn {
    width: 48px;
    height: 100%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    color: var(--text-secondary);
    flex-shrink: 0;
  }

  .type-default { color: var(--card-list-type-default); }
  .type-monster { color: var(--card-list-type-monster); }
  .type-effect { color: var(--card-list-type-effect); }
  .type-ritual { color: var(--card-list-type-ritual); }
  .type-fusion { color: var(--card-list-type-fusion); }
  .type-synchro { color: var(--card-list-type-synchro); }
  .type-xyz { color: var(--card-list-type-xyz); }
  .type-link { color: var(--card-list-type-link); }
  .type-pendulum { color: var(--card-list-type-pendulum); }
  .type-token { color: var(--card-list-type-token); }
  .type-spell { color: var(--card-list-type-spell); }
  .type-trap { color: var(--card-list-type-trap); }

  .limit-banner {
    padding: 16px;
    text-align: center;
    color: var(--text-secondary);
    font-size: var(--text-sm);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .jump-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }

  .jump-row input {
    width: 72px;
    min-height: 40px;
    text-align: center;
    padding: 4px 8px;
  }

  .jump-btn {
    min-height: 40px;
    padding: 0 14px;
    border-radius: var(--control-radius);
    background: var(--accent-primary);
    color: var(--text-on-accent);
    font-weight: 600;
  }

  .fab-new-card {
    position: fixed;
    right: 18px;
    bottom: calc(18px + env(safe-area-inset-bottom, 0px));
    width: 56px;
    height: 56px;
    border-radius: 50%;
    background: var(--accent-primary);
    color: var(--text-on-accent);
    box-shadow: var(--shadow-popover);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    z-index: 25;
  }

  .batch-bar {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
  }

  .batch-btn {
    min-height: 44px;
    padding: 0 6px;
    border-radius: var(--control-radius);
    background: var(--bg-surface-active);
    color: var(--text-primary);
    font-size: var(--text-xs);
    font-weight: 600;
  }

  .batch-btn.danger {
    color: var(--state-danger-fg);
  }

  .batch-btn:disabled {
    opacity: 0.4;
  }

  .sheet-btn {
    flex: 1;
    min-height: 44px;
    border-radius: var(--control-radius);
    font-size: var(--text-base);
    font-weight: 600;
  }

  .sheet-btn.secondary {
    background: var(--bg-surface-active);
    color: var(--text-primary);
  }

  .sheet-btn.primary {
    flex: 2;
    background: var(--accent-primary);
    color: var(--text-on-accent);
  }
</style>
