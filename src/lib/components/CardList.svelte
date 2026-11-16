<script lang="ts">
  import { openCardMenu } from "#lib/features/context-menu/cardMenu.ts";
  import { onMount } from 'svelte';
  import { _ } from 'svelte-i18n';
  import { host } from '#lib/platform/host/index.ts';
  import { isDbLoaded } from '#lib/stores/db.ts';
  import { readTextFile } from '#lib/native/assetApi.ts';
  import {
    clearSearchError,
    editorState,
    getAllCards,
    getTotalCards,
    handleSearch,
    handleReset,
    selectCardRange,
    setSingleSelectedCard,
    toggleCardSelection
  } from '#lib/stores/editor.svelte.ts';
  import { getCardTypeKey } from '#lib/domain/card/taxonomy.ts';
  import { CARD_LIST_PAGE_SIZE } from '#lib/features/card-editor/controller.ts';
  import { buildActiveFilterChips, getCardTypeTone, hasActiveSearchFilters } from '#lib/features/card-editor/cardListHelpers.ts';
  import CardFilterChips from '#lib/features/card-editor/components/CardFilterChips.svelte';
  import CardFilterForm from '#lib/features/card-editor/components/CardFilterForm.svelte';
  import { APP_SHORTCUT_EVENT, dispatchAppShortcut } from '#lib/utils/shortcuts.ts';
  import { disableAutofill } from '#lib/actions/disableAutofill.ts';
  import { appSettingsState } from '#lib/stores/appSettings.svelte.ts';
  import { isShortcutEvent } from '#lib/features/shortcuts/registry.ts';

  const PAGE_SIZE = CARD_LIST_PAGE_SIZE;
  const VIRTUAL_ROW_HEIGHT = 30;
  const VIRTUAL_BUFFER_ROWS = 8;

  let pageCards = $derived(getAllCards());
  let totalCards = $derived(getTotalCards());
  let totalPages = $derived(Math.max(1, Math.ceil(totalCards / PAGE_SIZE)));
  let tableContainer = $state<HTMLDivElement | null>(null);
  let tableScrollTop = $state(0);
  let tableViewportHeight = $state(0);
  let lastVirtualResetKey = '';
  let virtualStartIndex = $derived(Math.max(0, Math.floor(tableScrollTop / VIRTUAL_ROW_HEIGHT) - VIRTUAL_BUFFER_ROWS));
  let virtualEndIndex = $derived(Math.min(
    pageCards.length,
    Math.ceil((tableScrollTop + tableViewportHeight) / VIRTUAL_ROW_HEIGHT) + VIRTUAL_BUFFER_ROWS,
  ));
  let virtualCards = $derived(pageCards.slice(virtualStartIndex, virtualEndIndex));
  let virtualTopSpacerHeight = $derived(virtualStartIndex * VIRTUAL_ROW_HEIGHT);
  let virtualBottomSpacerHeight = $derived(Math.max(0, (pageCards.length - virtualEndIndex) * VIRTUAL_ROW_HEIGHT));

  let hasActiveFilters = $derived(hasActiveSearchFilters(editorState.appliedFilters));

  let selectedIdsSet = $derived(new Set(editorState.selectedIds));
  let activeFilterChips = $derived(buildActiveFilterChips(editorState.appliedFilters, (key) => $_(key)));

  function toggleFilter() {
    editorState.isFilterOpen = !editorState.isFilterOpen;
  }

  function closeFilter() {
    editorState.isFilterOpen = false;
  }

  function goToPage(page: number) {
    const nextPage = Math.max(1, Math.min(page, totalPages));
    if (nextPage === editorState.currentPage) return;
    editorState.currentPage = nextPage;
    void handleSearch(true);
  }

  let jumpPage = $state('');
  function handleJumpPage() {
    const p = parseInt(jumpPage);
    if (!isNaN(p)) goToPage(p);
    jumpPage = '';
  }

  async function runSearch() {
    const ok = await handleSearch(false, true);
    if (ok) {
      closeFilter();
    }
  }

  async function handleResetAll() {
    await handleReset();
    dispatchAppShortcut('new-card');
  }

  async function clearFilterChip(key: keyof typeof editorState.searchFilters) {
    const nextFilters = {
      ...editorState.appliedFilters,
      [key]: '',
      ...(key === 'type' ? { subtype: '' } : {}),
    };
    // Clearing a chip applies to the displayed result set, not to text that
    // was typed but never searched.
    editorState.searchFilters = nextFilters;
    editorState.appliedFilters = nextFilters;
    await runSearch();
  }

  function handleSearchKeydown(event: KeyboardEvent) {
    if (isShortcutEvent('search.runSearch', event, appSettingsState.values.shortcutBindings)) {
      event.preventDefault();
      void runSearch();
    }
  }

  function handleJumpPageKeydown(event: KeyboardEvent) {
    if (isShortcutEvent('pagination.jumpPage', event, appSettingsState.values.shortcutBindings)) {
      event.preventDefault();
      handleJumpPage();
    }
  }

  async function pickImageFolder() {
    const selected = await host.dialogs.open({
      directory: true,
      multiple: false,
    });
    if (!selected || typeof selected !== 'string') {
      return;
    }

    editorState.searchFilters.imageFolderPath = selected;
    void runSearch();
  }

  async function importDeckText() {
    const selected = await host.dialogs.open({
      multiple: false,
      filters: [
        { name: 'YDK / Text', extensions: ['ydk', 'txt'] },
      ],
    });
    if (!selected || typeof selected !== 'string') {
      return;
    }

    editorState.searchFilters.deckText = await readTextFile(selected);
    void runSearch();
  }

  function handleRowClick(event: MouseEvent, code: number) {
    if (event.shiftKey) {
      selectCardRange(code, event.ctrlKey || event.metaKey);
      return;
    }

    if (event.ctrlKey || event.metaKey) {
      toggleCardSelection(code);
      return;
    }

    setSingleSelectedCard(code);
  }

  function updateVirtualViewport() {
    tableScrollTop = tableContainer?.scrollTop ?? 0;
    tableViewportHeight = tableContainer?.clientHeight ?? 0;
  }

  // Scroll events fire many times per second; coalesce them to one
  // update per animation frame so the 6 virtualization $derived values and
  // the row DOM only recompute once per frame instead of per scroll tick.
  let scrollRafId: number | null = null;
  function scheduleVirtualViewportUpdate() {
    if (scrollRafId !== null) return;
    scrollRafId = requestAnimationFrame(() => {
      scrollRafId = null;
      updateVirtualViewport();
    });
  }

  let searchInput: HTMLInputElement | null = null;

  onMount(() => {
    const handleShortcut = (event: Event) => {
      const customEvent = event as CustomEvent<string>;
      if (customEvent.detail !== 'focus-search') return;

      searchInput?.focus();
      searchInput?.select();
    };

    window.addEventListener(APP_SHORTCUT_EVENT, handleShortcut as EventListener);
    updateVirtualViewport();
    const resizeObserver = new ResizeObserver(updateVirtualViewport);
    if (tableContainer) resizeObserver.observe(tableContainer);

    return () => {
      window.removeEventListener(APP_SHORTCUT_EVENT, handleShortcut as EventListener);
      resizeObserver.disconnect();
      if (scrollRafId !== null) cancelAnimationFrame(scrollRafId);
    };
  });

  $effect(() => {
    const nextKey = `${editorState.currentPage}:${pageCards.length}:${pageCards[0]?.code ?? ''}:${pageCards[pageCards.length - 1]?.code ?? ''}`;
    if (nextKey === lastVirtualResetKey) return;
    lastVirtualResetKey = nextKey;
    if (tableContainer) tableContainer.scrollTop = 0;
    tableScrollTop = 0;
    updateVirtualViewport();
  });

  // Keyboard navigation must scroll the selected row into view, even when it
  // is outside the currently rendered virtual window. Read DOM geometry here
  // so scrolling and resizing do not retrigger selection-driven scrolling.
  $effect(() => {
    const selectedId = editorState.selectedId;
    const container = tableContainer;
    if (selectedId === null || !container) return;
    const index = pageCards.findIndex((card) => card.code === selectedId);
    if (index < 0) return;
    const viewport = container.clientHeight;
    const scrollTop = container.scrollTop;
    const rowTop = index * VIRTUAL_ROW_HEIGHT;
    if (rowTop < scrollTop) {
      container.scrollTop = rowTop;
    } else if (rowTop + VIRTUAL_ROW_HEIGHT > scrollTop + viewport) {
      container.scrollTop = rowTop + VIRTUAL_ROW_HEIGHT - viewport;
    }
  });
</script>

<section aria-label={$_("results.title")} class="pane list-pane" use:disableAutofill oncontextmenu={(event) => { if (!(event.target as Element).closest("input, textarea, select, button")) openCardMenu(event); }}>
  <div class="list-header-complex">
    <div class="search-row">
      <div class="search-input-wrapper">
        <input bind:this={searchInput} type="text" placeholder={$_('search.name_placeholder')} bind:value={editorState.searchFilters.nameOrDesc} onkeydown={handleSearchKeydown} />
      </div>
      <button class="btn-primary" onclick={() => void runSearch()} disabled={!$isDbLoaded} title={$_('search.title')}>
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
      </button>
      <button class="btn-secondary btn-icon" onclick={() => void handleResetAll()} disabled={!$isDbLoaded} title={$_('search.reset')}>
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"></path><path d="M3 3v6h6"></path></svg>
      </button>
      <button class="btn-secondary btn-icon" class:active={editorState.isFilterOpen} class:has-filters={hasActiveFilters} onclick={toggleFilter} title="Filters">
        {#if hasActiveFilters}
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
        {:else}
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
        {/if}
      </button>
    </div>

    <CardFilterChips
      chips={activeFilterChips}
      onClearChip={(key) => void clearFilterChip(key)}
    />

    {#if editorState.isFilterOpen}
    <div class="advanced-filters">
      <CardFilterForm
        bind:filters={editorState.searchFilters}
        searchError={editorState.searchError}
        showImageFolder={host.capabilities.directoryPicker}
        onClearError={clearSearchError}
        onKeydown={handleSearchKeydown}
        onPickImageFolder={pickImageFolder}
        onImportDeckText={importDeckText}
      />
      <div class="filter-actions">
        <button class="btn-secondary" onclick={closeFilter}>{$_('search.collapse')}</button>
      </div>
    </div>
    {/if}

    <div class="results-stats">
      <span style="font-size: var(--text-base); color: var(--text-secondary); font-weight: 500;">
        {$_('results.title')} <span class="badge" style="margin-left: 4px;">{totalCards}</span>
      </span>
    </div>
  </div>

  <div class="table-container" bind:this={tableContainer} onscroll={scheduleVirtualViewportUpdate}>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width: 80px;">{$_('results.id')}</th>
          <th>{$_('results.name')}</th>
          <th style="width: 70px;">{$_('results.type')}</th>
        </tr>
      </thead>
      <tbody>
        {#if virtualTopSpacerHeight > 0}
          <tr class="virtual-spacer" aria-hidden="true">
            <td colspan="3" style={`height: ${virtualTopSpacerHeight}px;`}></td>
          </tr>
        {/if}
        {#each virtualCards as card (card.code)}
          <tr
            tabindex="0"
            onkeydown={(event) => { if (event.key === "Enter") { event.preventDefault(); setSingleSelectedCard(card.code); } }}
            class:selected={selectedIdsSet.has(card.code)}
            class:primary-selected={editorState.selectedId === card.code}
            onclick={(event) => handleRowClick(event, card.code)}
            oncontextmenu={(event) => openCardMenu(event, card.code)}
          >
            <td class="id-col">{card.code}</td>
            <td class={`name-col ${getCardTypeTone(card.type)}`}>{card.name}</td>
            <td class={`type-col ${getCardTypeTone(card.type)}`}>{$_(getCardTypeKey(card.type))}</td>
          </tr>
        {/each}
        {#if virtualBottomSpacerHeight > 0}
          <tr class="virtual-spacer" aria-hidden="true">
            <td colspan="3" style={`height: ${virtualBottomSpacerHeight}px;`}></td>
          </tr>
        {/if}
        {#if totalCards === 0}
          <tr>
            <td colspan="3" style="text-align: center; color: var(--text-secondary); padding: 2rem;">
              {$_('editor.no_card')}
            </td>
          </tr>
        {/if}
      </tbody>
    </table>
  </div>

  <!-- Pagination Bar -->
  {#if totalCards > 0}
  <div class="pagination-bar">
    <button class="page-btn" onclick={() => goToPage(1)} disabled={editorState.currentPage === 1} aria-label="First page">
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="11 17 6 12 11 7"></polyline><polyline points="18 17 13 12 18 7"></polyline></svg>
    </button>
    <button class="page-btn" onclick={() => goToPage(editorState.currentPage - 1)} disabled={editorState.currentPage === 1} aria-label="Previous page">
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
    </button>
    <span class="page-info">{editorState.currentPage} / {totalPages}</span>
    <button class="page-btn" onclick={() => goToPage(editorState.currentPage + 1)} disabled={editorState.currentPage === totalPages} aria-label="Next page">
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
    </button>
    <button class="page-btn" onclick={() => goToPage(totalPages)} disabled={editorState.currentPage === totalPages} aria-label="Last page">
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="13 17 18 12 13 7"></polyline><polyline points="6 17 11 12 6 7"></polyline></svg>
    </button>
    <span class="page-divider"></span>
    <input type="number" class="page-jump-input" bind:value={jumpPage} placeholder="#" min="1" max={totalPages} onkeydown={handleJumpPageKeydown} />
    <button class="page-btn page-go" onclick={handleJumpPage} aria-label="Go to page">{$_('search.go')}</button>
  </div>
  {/if}
</section>

<style>
  .pane { display: flex; flex-direction: column; height: 100%; border-right: 1px solid var(--border-color); }
  .list-pane { flex: 0 0 23rem; min-width: 23rem; max-width: 23rem; background-color: var(--bg-surface); }
  .list-header-complex { display: flex; flex-direction: column; border-bottom: 1px solid var(--border-color); position: relative; z-index: 20; }
  .search-row { display: flex; align-items: center; gap: var(--spacing-sm); padding: var(--spacing-sm) var(--spacing-md); }
  .search-input-wrapper { flex: 1; }
  .search-input-wrapper input { width: 100%; margin: 0; padding: 4px 8px; border: 1px solid var(--border-color); border-radius: var(--control-radius); background: var(--bg-base); color: var(--text-primary); }
  .search-input-wrapper input:focus { border-color: var(--accent-primary); outline: none; }

  .advanced-filters {
    position: absolute;
    top: calc(100% - 1px);
    left: var(--spacing-md);
    right: var(--spacing-md);
    padding: var(--spacing-md);
    background-color: var(--bg-elevated);
    border: 1px solid var(--border-color);
    border-radius: var(--control-radius-soft);
    box-shadow: var(--shadow-popover);
    max-height: calc(100vh - 120px);
    overflow-y: auto;
    z-index: 100;
  }
  .results-stats { padding: var(--spacing-xs) var(--spacing-md); background-color: var(--bg-surface-active); border-top: 1px solid var(--border-color); }
  .badge { background: var(--bg-surface-active); color: var(--text-secondary); padding: 2px 8px; border-radius: var(--control-radius-pill); font-size: var(--text-sm); font-weight: 500; }

  input { width: 100%; background-color: var(--bg-base); color: var(--text-primary); border: 1px solid var(--border-color); border-radius: var(--control-radius); padding: 0.3rem 0.55rem; font-size: var(--text-base); transition: all 0.2s; }
  input:focus { border-color: var(--accent-primary); box-shadow: var(--focus-ring); outline: none; }

  /* Buttons */
  button { font-size: var(--text-base); font-weight: 600; padding: 0.38rem 0.7rem; border-radius: var(--control-radius); display: inline-flex; align-items: center; justify-content: center; gap: var(--spacing-sm); transition: all 0.2s; cursor: pointer; border: none; }
  .btn-primary { background-color: var(--accent-primary); color: var(--text-on-accent); }
  .btn-primary:hover { background-color: var(--accent-primary-hover); }
  .btn-secondary { background-color: var(--bg-surface-active); color: var(--text-primary); }
  .btn-secondary:hover { background-color: var(--bg-surface-hover); }
  .btn-icon { padding: var(--spacing-sm) !important; border: 1px solid transparent; }
  .btn-icon.active {
    background-color: var(--bg-surface-hover);
    color: var(--text-primary);
    border-color: var(--border-color);
  }
  .btn-icon.has-filters {
    color: var(--accent-primary);
    border-color: var(--accent-primary);
  }
  .btn-icon.active.has-filters {
    background-color: color-mix(in srgb, var(--accent-primary) 14%, var(--bg-surface-hover));
    color: var(--accent-primary);
    border-color: color-mix(in srgb, var(--accent-primary) 55%, var(--border-color));
  }
  .filter-actions {
    margin-top: var(--spacing-sm);
    padding-top: var(--spacing-sm);
    border-top: 1px solid var(--border-color);
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--spacing-sm);
  }

  /* Table */
  .table-container { flex: 1; overflow: auto; }
  .data-table { width: 100%; border-collapse: collapse; font-size: var(--text-base); }
  .data-table th { position: sticky; top: 0; background-color: var(--bg-surface); color: var(--text-secondary); font-weight: 500; text-align: left; padding: var(--spacing-xs) var(--spacing-sm); border-bottom: 1px solid var(--border-color); z-index: 10; }
  .data-table td { padding: var(--spacing-xs) var(--spacing-sm); border-bottom: 1px solid var(--border-color); }
  .data-table tbody tr:not(.virtual-spacer) { height: 30px; }
  .data-table tbody tr.virtual-spacer td { padding: 0; border-bottom: none; }
  .data-table tbody { user-select: none; -webkit-user-select: none; }
  .data-table tbody tr { cursor: pointer; transition: background-color 0.1s; }
  .data-table tbody tr:hover { background-color: var(--bg-surface-hover); }
  .data-table tbody tr.selected { background-color: color-mix(in srgb, var(--accent-primary) 15%, transparent); border-left: 2px solid var(--accent-primary); }
  .data-table tbody tr.selected td:first-child { padding-left: calc(var(--spacing-sm) - 2px); }
  .data-table tbody tr.primary-selected { background-color: color-mix(in srgb, var(--accent-primary) 22%, transparent); }
  .id-col { color: var(--text-secondary); font-variant-numeric: tabular-nums; font-size: var(--text-base); }
  .name-col {
    font-weight: 500;
    transition: color 0.12s ease;
  }
  .type-col {
    font-size: var(--text-sm);
    font-weight: 600;
    letter-spacing: 0.01em;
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

  /* Pagination */
  .pagination-bar { display: flex; align-items: center; justify-content: center; gap: 4px; padding: var(--spacing-xs) 8px; border-top: 1px solid var(--border-color); background-color: var(--bg-surface); flex-shrink: 0; }
  .page-btn { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 0 !important; border-radius: var(--control-radius); background: var(--bg-surface-active); color: var(--text-secondary); border: 1px solid var(--border-color); cursor: pointer; transition: all 0.15s; }
  .page-btn:hover:not(:disabled) { background: var(--bg-surface-hover); color: var(--text-primary); }
  .page-btn:disabled { opacity: 0.3; cursor: not-allowed; }
  .page-info { flex: 0 0 auto; font-size: var(--text-sm); color: var(--text-secondary); font-weight: 600; font-variant-numeric: tabular-nums; min-width: 52px; text-align: center; }
  .page-divider { flex: 0 0 auto; width: 1px; height: 18px; background: var(--border-color); margin: 0 2px; }
  .page-jump-input { flex: 0 0 auto; width: 3rem !important; height: 1.7rem; text-align: center; font-size: var(--text-sm) !important; padding: 0.1rem 0.2rem !important; }
  .page-jump-input::-webkit-inner-spin-button, .page-jump-input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
  .page-go { width: auto !important; min-width: 2.45rem; padding: 0 0.45rem !important; font-size: var(--text-sm); font-weight: 600; white-space: nowrap; }
</style>
