<script lang="ts">
  import { bundledResourceUrl } from "#lib/core/bundledResources.ts";
  import { registerCardDraftCommitter, registerCardDraftUndoReader } from "#lib/modules/card/workbench/cardDraftWorkspaceState.svelte.ts";
  import { onDestroy, onMount, untrack } from "svelte";
  import { _ } from "svelte-i18n";
  import { activeTab, activeTabId, isDbLoaded, saveCdbTab, saveCdbTabAs } from "#lib/stores/db.ts";
  import { clearSelection, editorState, getAllCards, getAllCardsMap, getTotalCards, handleReset, handleSearch, setSingleSelectedCard } from "#lib/stores/editor.svelte.ts";
  import { showToast } from "#lib/stores/toast.svelte.ts";
  import type { CardDataEntry } from "#lib/types/index.ts";
  import { normalizeSetcodeHex, updateSetcode } from "#lib/domain/card/setcode.ts";
  import { cloneEditableCard, createCardSnapshot, createEmptyCard, getPackedLevel, normalizeEditableScaleValue, setPackedLevel } from "#lib/domain/card/draft.ts";
  import { dispatchAppShortcut } from "#lib/utils/shortcuts.ts";
  import { isEditableTarget, isNativeTextUndoTarget } from "#lib/features/shell/controller.ts";
  import { shellBackgroundTaskState } from "#lib/features/shell/dialogsController.svelte.ts";
  import { appSettingsState } from "#lib/stores/appSettings.svelte.ts";
  import { isShortcutEvent } from "#lib/features/shortcuts/registry.ts";
  import {
    CARD_LIST_PAGE_SIZE,
    createCardImageInteractionController,
    createDraftUndoHistory,
    handleCardEditorKeydown,
    resolvePageNavigationTarget,
    resolveSelectionNavigationTarget,
    shouldAutoCommitDraftForSelectionChange,
    stepBackDraftUndoHistory,
    type DraftUndoEntry,
  } from "#lib/features/card-editor/controller.ts";
  import { deleteDraftCardFlow, modifyDraftCardFlow, saveAsDraftCardFlow, saveDraftCardFlow } from "#lib/features/card-editor/useCases.ts";
  import { pickCardImageFlow } from "#lib/features/card-editor/extraUseCases.ts";
  import { createCardEditorLifecycleController, setupCardEditorOnMount, syncDefaultCoverSourceEffect, syncLoadedDraftEffect, syncWorkspaceLifecycleEffect, teardownCardEditorOnDestroy, trackDraftUndoEffect } from "#lib/features/card-editor/lifecycle.ts";
  import { handleResetSearch, handleSearchFromDraft } from "#lib/features/card-editor/searchController.ts";
  import CardEditorFooter from "#lib/features/card-editor/components/CardEditorFooter.svelte";
  import CardEditorForm from "#lib/features/card-editor/components/CardEditorForm.svelte";
  import CardEditorHeader from "#lib/features/card-editor/components/CardEditorHeader.svelte";
  import CardImagePreview from "#lib/features/card-editor/components/CardImagePreview.svelte";
  import WorkbenchContributions from "#lib/platform/components/WorkbenchContributions.svelte";
  import { documentRuntime } from "#lib/platform/appRuntime.ts";
  import type { CardWorkbenchContext } from "#lib/modules/card/workbench/context.ts";
  import { aiProposalApplicationState, consumeAiCardDraftPatch } from "#lib/modules/card/workbench/aiProposalApplication.svelte.ts";
  import {
    getWorkspaceCardDraft,
    setWorkspaceCardDraft,
  } from "#lib/modules/card/workbench/cardDraftWorkspaceState.svelte.ts";
  import { setWorkspaceLifecycleMetadata } from "#lib/application/workspace/lifecycle.ts";

  export type CardEditorMobileState = {
    cardName: string;
    cardCode: number;
    isDirty: boolean;
    isEditingExisting: boolean;
    selectedCardCount: number;
    canDelete: boolean;
    canUndoDraft: boolean;
    isCommitting: boolean;
    isDeleting: boolean;
  };

  let {
    presentation = "desktop",
    onMobileStateChange,
  }: {
    presentation?: "desktop" | "mobile";
    onMobileStateChange?: (state: CardEditorMobileState) => void;
  } = $props();

  const SETCODE_SLOT_INDICES = [0, 1, 2, 3] as const;
  const initialDraftCard = createEmptyCard();

  let editorRoot = $state<HTMLDivElement | null>(null);
  let draftCard = $state<CardDataEntry>(initialDraftCard);
  let originalCardCode = $state<number | null>(null);
  let imageSrc = $state<string>(bundledResourceUrl("cover.jpg"));
  let setcodeHexes = $state<string[]>(["", "", "", ""]);
  let popularSetcodes = $state<{ value: string; label: string }[]>([]);
  let imageRequestToken = 0;
  let isImagePreviewOpen = $state(false);
  let lastSyncedSelectedId: number | null = null;
  let lastLoadedCardSnapshot = $state("");
  let lastDefaultCoverSrc = $state(bundledResourceUrl("cover.jpg"));
  let isKeyboardNavigating = $state(false);
  let isCommittingDraft = $state(false);
  let isDeleting = $state(false);
  let draftUndoHistory = $state.raw<DraftUndoEntry[]>(createDraftUndoHistory(initialDraftCard));
  let trackedDraftSnapshot = $state(createCardSnapshot(initialDraftCard));
  let suspendDraftUndoTracking = 0;
  let autoCommitSelectionTargetId = $state<number | null>(null);
  let boundWorkspaceId: string | null = null;
  let draftContextGeneration = 0;

  const lifecycleController = createCardEditorLifecycleController({
    getCoverImageSrc: () => appSettingsState.coverImageSrc,
    getDraftCard: () => draftCard,
    setDraftCard: (card) => {
      draftContextGeneration += 1;
      draftCard = card;
    },
    getOriginalCardCode: () => originalCardCode,
    setOriginalCardCode: (code) => {
      originalCardCode = code;
    },
    getLastLoadedCardSnapshot: () => lastLoadedCardSnapshot,
    setLastLoadedCardSnapshot: (snapshot) => {
      lastLoadedCardSnapshot = snapshot;
    },
    setLastSyncedSelectedId: (code) => {
      lastSyncedSelectedId = code;
    },
    setSetcodeHexAt: (index, value) => {
      setcodeHexes[index] = value;
    },
    setTrackedDraftSnapshot: (snapshot) => {
      trackedDraftSnapshot = snapshot;
    },
    setDraftUndoHistory: (history) => {
      draftUndoHistory = history;
    },
    mutateSuspendDraftUndoTracking: (delta) => {
      suspendDraftUndoTracking += delta;
    },
    nextImageRequestToken: () => ++imageRequestToken,
    isLatestImageRequestToken: (token) => token === imageRequestToken,
    getImageSrc: () => imageSrc,
    setImageSrc: (src) => {
      imageSrc = src;
    },
    getActiveCdbPath: () => $activeTab?.path,
    isDbLoaded: () => $isDbLoaded,
    t: (key, options) => $_(key, options as never),
  });
  const imageInteractionController = createCardImageInteractionController({
    onPickImage: pickCardImage,
    hasImageSrc: () => Boolean(imageSrc),
    setPreviewOpen: (value) => {
      isImagePreviewOpen = value;
    },
  });

  const isEditingExisting = $derived(originalCardCode !== null);
  // One serialization per draft change, shared by dirty checks, undo
  // tracking and lifecycle registration instead of re-stringifying per effect.
  const draftSnapshot = $derived(createCardSnapshot(draftCard));
  const draftDirty = $derived(lifecycleController.isDraftDirty(draftSnapshot));
  const selectedCardCount = $derived(editorState.selectedIds.length);
  const canDelete = $derived(selectedCardCount > 0 || isEditingExisting);
  const isLink = $derived((draftCard.type & 0x4000000) !== 0);
  const isPend = $derived((draftCard.type & 0x1000000) !== 0);
  const popularSetcodeValues = $derived.by(() => new Set(popularSetcodes.map((option) => option.value)));
  const backgroundTaskLabel = $derived.by(() => {
    if (!shellBackgroundTaskState.task) return "";
    return shellBackgroundTaskState.task === "merge"
      ? $_("editor.background_merge_running")
      : $_(shellBackgroundTaskState.format === "ypk" ? "editor.background_package_ypk_running" : "editor.background_package_zip_running");
  });
  const backgroundTaskProgressText = $derived.by(() => shellBackgroundTaskState.total <= 0 ? "" : `${shellBackgroundTaskState.current}/${shellBackgroundTaskState.total}`);
  const backgroundQueuedCount = $derived(shellBackgroundTaskState.queue.length);
  const cardWorkbenchContext = $derived.by((): CardWorkbenchContext => ({
    activeCdbPath: $activeTab?.path ?? null,
    activeDocumentId: $activeTabId,
    draftCard,
    imageSrc,
    isEditingExisting,
    t: (key, options) => $_(key, options as never),
    setImageSrc: (value) => {
      imageSrc = value;
    },
    setDraftCard: (card) => {
      draftCard = cloneEditableCard(card);
      lifecycleController.syncSetcodesFromCard(draftCard);
    },
    syncSetcodesFromCard: lifecycleController.syncSetcodesFromCard,
    refreshDraftImage: lifecycleController.refreshDraftImage,
    handleSearch,
    handleModify,
    handleNewCard,
    loadCardIntoDraft: lifecycleController.loadCardIntoDraft,
  }));

  function toShortcutElement(target: EventTarget | null) {
    if (target instanceof HTMLElement) return target;
    if (target instanceof Node) return target.parentElement;
    return null;
  }

  function isCardEditorShortcutTarget(target: EventTarget | null) {
    if (!editorRoot) return false;
    const candidate = toShortcutElement(target) ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    return Boolean(candidate && editorRoot.contains(candidate));
  }

  function handleDraftUndo() {
    const previousCode = Number(draftCard.code ?? 0);
    const result = stepBackDraftUndoHistory(draftUndoHistory);
    if (!result.card) return false;

    draftUndoHistory = result.history;
    lifecycleController.replaceDraftCardWithoutUndo(result.card);

    const nextCode = Number(draftCard.code ?? 0);
    if (nextCode !== previousCode) {
      void lifecycleController.refreshDraftImage(nextCode);
    }
    return true;
  }

  function handleSetcodeSelectChange(index: number, value: string) {
    if (value === "") {
      setcodeHexes[index] = "";
      draftCard.setcode = updateSetcode(draftCard.setcode, index, "");
      return;
    }
    if (value === "__custom__") return;

    setcodeHexes[index] = value.replace(/^0x/i, "");
    draftCard.setcode = updateSetcode(draftCard.setcode, index, value);
  }

  function handleSetcodeHexChange(index: number, value: string) {
    const normalized = normalizeSetcodeHex(value);
    setcodeHexes[index] = normalized;
    draftCard.setcode = updateSetcode(draftCard.setcode, index, normalized ? `0x${normalized}` : "");
  }

  function updateDraftLevel(nextLevel: number) {
    const safeLevel = Math.max(0, Math.min(13, Number.isFinite(nextLevel) ? nextLevel : 0));
    draftCard.level = setPackedLevel(safeLevel, draftCard.lscale, draftCard.rscale);
  }

  function updateDraftScale(side: "left" | "right", nextScale: number) {
    const safeScale = nextScale === -1 ? -1 : normalizeEditableScaleValue(nextScale);
    if (side === "left") draftCard.lscale = safeScale;
    else draftCard.rscale = safeScale;

    draftCard.level = setPackedLevel(getPackedLevel(draftCard.level), normalizeEditableScaleValue(draftCard.lscale), normalizeEditableScaleValue(draftCard.rscale));
  }

  function isDraftDirty() {
    return draftDirty;
  }

  function persistBoundWorkspaceDraft() {
    if (!boundWorkspaceId) return;
    const dirty = isDraftDirty();
    const workspaceDirty = Boolean(documentRuntime.getDocument(boundWorkspaceId)?.dirty) || dirty;
    setWorkspaceCardDraft(boundWorkspaceId, {
      draftCard,
      originalCardCode,
      imageSrc,
      setcodeHexes,
      lastSyncedSelectedId,
      lastLoadedCardSnapshot,
      lastDefaultCoverSrc,
      draftUndoHistory,
      trackedDraftSnapshot,
      dirty,
    });
    setWorkspaceLifecycleMetadata(boundWorkspaceId, {
      dirty: workspaceDirty,
      closeGuard: workspaceDirty ? 'confirm-dirty' : 'none',
    });
  }

  // Coalesce rapid draft mutations (every keystroke edits draftCard) into a
  // single periodic persist. Without this, each keystroke built a snapshot
  // and wrote two reactive stores, cascading reactivity through the
  // workspace lifecycle layer. The debounce is flushed synchronously before
  // a workspace switch and on teardown so no draft is lost.
  const PERSIST_DRAFT_DEBOUNCE_MS = 250;
  let persistDraftTimer: ReturnType<typeof setTimeout> | null = null;

  function schedulePersistBoundWorkspaceDraft() {
    if (persistDraftTimer) clearTimeout(persistDraftTimer);
    persistDraftTimer = setTimeout(() => {
      persistDraftTimer = null;
      persistBoundWorkspaceDraft();
    }, PERSIST_DRAFT_DEBOUNCE_MS);
  }

  function flushPersistBoundWorkspaceDraft() {
    if (persistDraftTimer) {
      clearTimeout(persistDraftTimer);
      persistDraftTimer = null;
    }
    persistBoundWorkspaceDraft();
  }

  function restoreWorkspaceDraft(workspaceId: string | null) {
    draftContextGeneration += 1;
    const restored = getWorkspaceCardDraft(workspaceId);
    autoCommitSelectionTargetId = null;
    if (!restored) {
      lifecycleController.resetDraftCard();
      return;
    }

    suspendDraftUndoTracking += 1;
    draftCard = cloneEditableCard(restored.draftCard);
    originalCardCode = restored.originalCardCode;
    imageSrc = restored.imageSrc;
    setcodeHexes = [...restored.setcodeHexes];
    lastSyncedSelectedId = restored.lastSyncedSelectedId;
    lastLoadedCardSnapshot = restored.lastLoadedCardSnapshot;
    lastDefaultCoverSrc = restored.lastDefaultCoverSrc;
    draftUndoHistory = restored.draftUndoHistory.map((entry) => ({
      snapshot: entry.snapshot,
      card: cloneEditableCard(entry.card),
    }));
    trackedDraftSnapshot = restored.trackedDraftSnapshot;
    suspendDraftUndoTracking -= 1;
  }

  $effect(() => {
    const tabId = $activeTabId;
    if (!tabId) return;
    return registerCardDraftCommitter(tabId, async () => {
      if ($activeTabId !== tabId) return false;
      return !isDraftDirty() || Boolean(await handleModify());
    });
  });

  $effect(() => {
    const tabId = $activeTabId;
    if (!tabId) return;
    return registerCardDraftUndoReader(tabId, () => draftUndoHistory.length > 1);
  });

  async function confirmDiscardDraftForKeyboardNavigation() {
    if (!isDraftDirty()) return true;
    return Boolean(await handleModify());
  }
  async function handleSaveWorkspace(destinationPath?: string) {
    const tabId = $activeTabId;
    const sourcePath = $activeTab?.path;
    if (!tabId || !sourcePath) return false;

    return lifecycleController.handleSaveWorkspace(handleModify, async () => {
      if (!destinationPath) return saveCdbTab(tabId);
      return saveCdbTabAs(tabId, destinationPath);
    });
  }

  async function handleEditorKeydown(event: KeyboardEvent) {
    // The global shortcut listener may already have handled this event (for
    // example by dispatching undo-draft). Do not handle the same keydown twice.
    if (event.defaultPrevented) return;
    // Hidden surface: another workbench pane owns the keyboard.
    if (editorRoot?.closest('.hidden')) return;
    // A modal dialog owns keyboard input while it is open.
    if (document.querySelector('[aria-modal="true"]')) return;
    if (isShortcutEvent('cardEditor.undoDraft', event, appSettingsState.values.shortcutBindings) && !isImagePreviewOpen && isCardEditorShortcutTarget(event.target) && !isNativeTextUndoTarget(event.target)) {
      if (handleDraftUndo()) event.preventDefault();
      return;
    }

    await handleCardEditorKeydown(event, {
      isDbLoaded: $isDbLoaded,
      isKeyboardNavigating,
      isParseModalOpen: false,
      isCardImageDrawerOpen: false,
      isImagePreviewOpen,
      isEditableTarget,
      confirmDiscardDraft: confirmDiscardDraftForKeyboardNavigation,
      onModify: handleModify,
      getSelectionTarget: (delta) => resolveSelectionNavigationTarget({ cards: getAllCards(), selectedId: editorState.selectedId, delta }),
      selectCard: setSingleSelectedCard,
      getPageTarget: (delta) => resolvePageNavigationTarget({ totalCards: getTotalCards(), currentPage: editorState.currentPage, delta, pageSize: CARD_LIST_PAGE_SIZE }),
      setCurrentPage: (page) => {
        editorState.currentPage = page;
      },
      runSearch: async () => {
        await handleSearch();
      },
      setKeyboardNavigating: (value) => {
        isKeyboardNavigating = value;
      },
      shortcutBindings: appSettingsState.values.shortcutBindings,
    });
  }

  async function saveDraftCard(
    tabId: string,
    draftSnapshot: CardDataEntry,
    originalCodeSnapshot: number | null,
    contextGeneration: number,
    targetCode: number,
    removeOriginal = false,
    expectedTarget?: CardDataEntry | null,
  ) {
    const card = cloneEditableCard(draftSnapshot);
    card.code = targetCode;
    return saveDraftCardFlow({
      tabId,
      draftCard: card,
      originalCardCode: originalCodeSnapshot,
      removeOriginal,
      expectedTarget,
      t: (key, options) => $_(key, options as never),
      getDraftCard: () => draftCard,
      canUpdateDraft: () => $activeTabId === tabId && draftContextGeneration === contextGeneration,
      setDraftCard: (card) => {
        draftCard = cloneEditableCard(card);
        lifecycleController.syncSetcodesFromCard(draftCard);
      },
      setOriginalCardCode: (code) => {
        originalCardCode = code;
      },
      setLastSyncedSelectedId: (code) => {
        lastSyncedSelectedId = code;
      },
      setLastLoadedCardSnapshot: (snapshot) => {
        lastLoadedCardSnapshot = snapshot;
      },
      handleSearch,
      refreshDraftImage: lifecycleController.refreshDraftImage,
    });
  }

  async function handleModify() {
    const tabId = $activeTabId;
    if (!$isDbLoaded || !tabId || isCommittingDraft) return false;
    const draftSnapshot = cloneEditableCard(draftCard);
    const originalCodeSnapshot = originalCardCode;
    const contextGeneration = draftContextGeneration;
    isCommittingDraft = true;
    try {
      return await modifyDraftCardFlow({
        tabId,
        draftCard: draftSnapshot,
        originalCardCode: originalCodeSnapshot,
        isEditingExisting,
        t: (key, options) => $_(key, options as never),
        saveDraftCard: (targetCode, removeOriginal, expectedTarget) => saveDraftCard(tabId, draftSnapshot, originalCodeSnapshot, contextGeneration, targetCode, removeOriginal, expectedTarget),
      });
    } finally {
      isCommittingDraft = false;
    }
  }

  async function handleSaveAs() {
    const tabId = $activeTabId;
    if (!$isDbLoaded || !tabId || isCommittingDraft) return;
    const draftSnapshot = cloneEditableCard(draftCard);
    const originalCodeSnapshot = originalCardCode;
    const contextGeneration = draftContextGeneration;
    isCommittingDraft = true;
    try {
      await saveAsDraftCardFlow({
        tabId,
        draftCard: draftSnapshot,
        originalCardCode: originalCodeSnapshot,
        t: (key, options) => $_(key, options as never),
        saveDraftCard: (targetCode, removeOriginal, expectedTarget) => saveDraftCard(tabId, draftSnapshot, originalCodeSnapshot, contextGeneration, targetCode, removeOriginal, expectedTarget),
      });
    } finally {
      isCommittingDraft = false;
    }
  }

  async function handleDelete() {
    const tabId = $activeTabId;
    if (!$isDbLoaded || !tabId || !canDelete || isDeleting || isCommittingDraft) return;
    isDeleting = true;
    try {
      await deleteDraftCardFlow({ tabId, originalCardCode, selectedCardIds: [...editorState.selectedIds], t: (key, options) => $_(key, options as never), resetDraftCard: lifecycleController.resetDraftCard, clearSelection, handleSearch });
    } finally {
      isDeleting = false;
    }
  }

  async function confirmOrCommitDirtyDraft() {
    if (!$isDbLoaded || !$activeTabId || !isDraftDirty()) return true;
    return Boolean(await handleModify());
  }

  async function handleNewCardRequest() {
    if (!(await confirmOrCommitDirtyDraft())) return;
    clearSelection();
    lifecycleController.handleNewCard();
  }

  function handleNewCard() {
    void handleNewCardRequest();
  }

  async function runSearchFromDraft() {
    if (!$isDbLoaded) return;
    if (originalCardCode === null) {
      // A blank/new draft used as a DEX-style search query should not stay dirty
      // and block subsequent card selection or buttons with a missing-passcode error.
      lastLoadedCardSnapshot = createCardSnapshot(draftCard);
    }
    await handleSearchFromDraft({
      isDbLoaded: $isDbLoaded,
      draftCard,
      setSearchFilters: (filters) => {
        editorState.searchFilters = filters;
      },
      runSearch: handleSearch,
    });
  }

  async function runResetSearch() {
    if (!(await confirmOrCommitDirtyDraft())) return;
    await handleResetSearch({ isDbLoaded: $isDbLoaded, runReset: handleReset, clearSelection, resetDraftCard: lifecycleController.resetDraftCard });
  }

  onMount(() => setupCardEditorOnMount({
    t: (key, options) => $_(key, options as never),
    setPopularSetcodes: (options) => {
      popularSetcodes = options;
    },
    isDbLoaded: () => $isDbLoaded,
    handleNewCard,
    handleSearchFromDraft: runSearchFromDraft,
    handleUndoDraft: handleDraftUndo,
    handleEditorKeydown,
    cancelScriptGeneration: () => {
      // Optional modules own their own cancellable work.
    },
    disposeImageInteraction: imageInteractionController.dispose,
  }));

  onDestroy(() => {
    draftContextGeneration += 1;
    flushPersistBoundWorkspaceDraft();
    teardownCardEditorOnDestroy({ handleEditorKeydown });
  });

  async function pickCardImage() {
    await pickCardImageFlow({
      activeCdbPath: $activeTab?.path ?? null,
      draftCard,
      t: (key, options) => $_(key, options as never),
      refreshDraftImage: lifecycleController.refreshDraftImage,
    });
  }

  function closeImagePreview() {
    isImagePreviewOpen = false;
  }

  async function handleSave() {
    const ok = await handleSaveWorkspace();
    showToast($_(ok ? "editor.save_success" : "editor.save_failed"), ok ? "success" : "error");
  }

  export async function commitDraft() {
    if (!isDraftDirty()) return true;
    return Boolean(await handleModify());
  }

  export const mobileActions = {
    modify: () => handleModify(),
    saveAs: () => handleSaveAs(),
    remove: () => handleDelete(),
    newCard: () => handleNewCard(),
    save: () => handleSave(),
    undoDraft: () => handleDraftUndo(),
    searchFromDraft: () => runSearchFromDraft(),
    resetSearch: () => runResetSearch(),
  };

  $effect(() => {
    onMobileStateChange?.({
      cardName: draftCard.name ?? "",
      cardCode: Number(draftCard.code ?? 0),
      isDirty: draftDirty,
      isEditingExisting,
      selectedCardCount,
      canDelete,
      canUndoDraft: draftUndoHistory.length > 1,
      isCommitting: isCommittingDraft,
      isDeleting,
    });
  });

  $effect.pre(() => {
    const nextWorkspaceId = $activeTabId;
    if (nextWorkspaceId === boundWorkspaceId) return;

    flushPersistBoundWorkspaceDraft();
    restoreWorkspaceDraft(nextWorkspaceId);
    boundWorkspaceId = nextWorkspaceId;
  });

  $effect(() => {
    draftCard;
    originalCardCode;
    imageSrc;
    setcodeHexes;
    lastSyncedSelectedId;
    lastLoadedCardSnapshot;
    lastDefaultCoverSrc;
    draftUndoHistory;
    trackedDraftSnapshot;
    schedulePersistBoundWorkspaceDraft();
  });

  $effect(() => {
    trackDraftUndoEffect({
      draftCard,
      suspendDraftUndoTracking,
      trackedDraftSnapshot,
      draftUndoHistory,
      snapshot: draftSnapshot,
      setTrackedDraftSnapshot: (snapshot) => {
        trackedDraftSnapshot = snapshot;
      },
      setDraftUndoHistory: (history) => {
        draftUndoHistory = history;
      },
    });
  });

  $effect(() => {
    if (isCommittingDraft) return;
    const selectedCard = getAllCardsMap().get(editorState.selectedId ?? -1) ?? null;
    if (shouldAutoCommitDraftForSelectionChange({
      isDbLoaded: $isDbLoaded,
      isCommittingDraft,
      selectedCardCode: selectedCard?.code ?? null,
      lastSyncedSelectedId,
      isDraftDirty: isDraftDirty(),
    })) {
      if (!selectedCard) return;
      const targetId = selectedCard.code;
      const restoreId = lastSyncedSelectedId;
      if (autoCommitSelectionTargetId !== targetId) {
        autoCommitSelectionTargetId = targetId;
        const workspaceId = $activeTabId;
        const contextGeneration = draftContextGeneration;
        void (async () => {
          const ok = await handleModify();
          if ($activeTabId !== workspaceId || draftContextGeneration !== contextGeneration) return;
          autoCommitSelectionTargetId = null;
          if (ok) {
            if (editorState.selectedId !== targetId) {
              setSingleSelectedCard(targetId);
            }
            return;
          }

          if (editorState.selectedId === targetId) {
            setSingleSelectedCard(restoreId);
          }
        })();
      }
      return;
    }

    syncLoadedDraftEffect({
      isDbLoaded: $isDbLoaded,
      selectedId: editorState.selectedId,
      selectedCard,
      lastSyncedSelectedId,
      lastLoadedCardSnapshot,
      originalCardCode,
      preserveDraft: isDraftDirty(),
      loadCardIntoDraft: (card) => {
        untrack(() => {
          lifecycleController.loadCardIntoDraft(card);
        });
      },
      resetDraftCard: () => {
        untrack(() => {
          lifecycleController.resetDraftCard();
        });
      },
      refreshDraftImage: lifecycleController.refreshDraftImage,
    });
  });

  $effect(() => {
    syncDefaultCoverSourceEffect({
      nextCoverSrc: lifecycleController.getDefaultCoverSrc(),
      lastDefaultCoverSrc,
      imageSrc,
      setLastDefaultCoverSrc: (src) => {
        lastDefaultCoverSrc = src;
      },
      setImageSrc: (src) => {
        imageSrc = src;
      },
    });
  });

  $effect(() => {
    const pending = aiProposalApplicationState.pendingCardDraftPatch;
    if (!pending) return;
    // Keep the patch pending rather than consuming-and-dropping it when the
    // draft has uncommitted edits.
    if (isDraftDirty()) return;

    const consumed = consumeAiCardDraftPatch(pending.id, {
      workspaceId: $activeTabId ?? '',
      cardCode: Number(editorState.selectedId ?? 0),
      revision: documentRuntime.getDocument($activeTabId ?? '')?.revision ?? -1,
    });
    if (!consumed) return;

    const nextCard = cloneEditableCard({
      ...draftCard,
      ...consumed.patch,
      setcode: Array.isArray(consumed.patch.setcode)
        ? [...consumed.patch.setcode]
        : [...draftCard.setcode],
      strings: Array.isArray(consumed.patch.strings)
        ? [...consumed.patch.strings]
        : [...draftCard.strings],
    });
    draftCard = nextCard;
    lifecycleController.syncSetcodesFromCard(nextCard);
    void lifecycleController.refreshDraftImage(Number(nextCard.code ?? 0));
    showToast($_("surface.ai_card_patch_applied"), "success");
  });

  $effect(() => {
    return syncWorkspaceLifecycleEffect({
      workspaceId: $activeTabId,
      workspaceDirty: ($activeTab?.isDirty ?? false) || isDraftDirty(),
      handleSaveWorkspace,
    });
  });
</script>

{#snippet extensionActions()}
  <WorkbenchContributions
    workbenchId="card.workbench"
    slot="footer-actions"
    context={cardWorkbenchContext}
  />
{/snippet}

{#if $isDbLoaded}
  <div class="editor-area" bind:this={editorRoot}>
    {#if presentation === "desktop"}
      <CardEditorHeader {draftCard} saveLabel={$_("editor.save_db")} idLabel={$_("editor.id")} aliasLabel={$_("editor.alias")} nameLabel={$_("editor.name")} newCardLabel={$_("editor.new_card")} onSave={handleSave} onNewCard={handleNewCard} />
    {/if}

    <CardEditorForm
      bind:draftCard
      {presentation}
      {imageSrc}
      imageAriaLabel={$_("editor.card_image_picker_aria")}
      imageTitle={$_("editor.card_image_picker_title")}
      noImageLabel="📷"
      {isLink}
      {isPend}
      setcodeSlotIndices={SETCODE_SLOT_INDICES}
      {setcodeHexes}
      {popularSetcodes}
      {popularSetcodeValues}
      customSetcodeLabel={$_("editor.custom")}
      idLabel={$_("editor.id")}
      aliasLabel={$_("editor.alias")}
      nameLabel={$_("editor.name")}
      licenseLabel={$_("editor.license")}
      attributeLabel={$_("editor.attribute")}
      raceLabel={$_("editor.race")}
      levelLabel={$_("editor.level")}
      levelNoneLabel={$_("editor.level_none")}
      atkLabel={$_("editor.atk")}
      defLabel={$_("editor.def")}
      typesLabel={$_("editor.types")}
      descLabel={$_("editor.desc")}
      setcodesLabel={$_("editor.setcodes")}
      linkMarkersLabel={$_("editor.link_markers")}
      scaleLabel={$_("editor.scale")}
      scaleLeftLabel={$_("editor.scale_left")}
      scaleRightLabel={$_("editor.scale_right")}
      hintsLabel={$_("editor.hints")}
      onImageClick={presentation === "mobile"
        ? () => { isImagePreviewOpen = true; }
        : imageInteractionController.handleImageClick}
      onImageDoubleClick={imageInteractionController.handleImageDoubleClick}
      onImageError={lifecycleController.handleImageError}
      onSetcodeSelectChange={handleSetcodeSelectChange}
      onSetcodeHexChange={handleSetcodeHexChange}
      onUpdateDraftLevel={updateDraftLevel}
      onUpdateDraftScale={updateDraftScale}
    />

    {#if presentation === "desktop"}
      <CardEditorFooter
        {isEditingExisting}
        canDelete={canDelete && !isDeleting}
        editingHint={$_("editor.editing_card", { values: { code: String(originalCardCode) } })}
        newCardHint={$_("editor.new_card_hint")}
        backgroundTaskLabel={backgroundTaskLabel}
        backgroundTaskProgressText={backgroundTaskProgressText}
        backgroundQueuedCount={backgroundQueuedCount}
        resetSearchLabel={$_("editor.reset_search")}
        newCardLabel={$_("editor.new_card")}
        searchLabel={$_("editor.search_from_draft")}
        saveAsLabel={$_("editor.save_as")}
        modifyLabel={$_("editor.modify")}
        deleteLabel={selectedCardCount > 1
          ? $_("editor.delete_selected", { values: { count: String(selectedCardCount) } })
          : $_("editor.delete")}
        {extensionActions}
        onNewCard={handleNewCard}
        onResetSearch={runResetSearch}
        onSearch={() => dispatchAppShortcut("search-from-draft")}
        onSaveAs={handleSaveAs}
        onModify={handleModify}
        onDelete={handleDelete}
      />
    {/if}
  </div>
{/if}

<CardImagePreview open={isImagePreviewOpen} {imageSrc} closeAriaLabel={$_("editor.card_image_preview_close")} dialogAriaLabel={$_("editor.card_image_preview_dialog")} previewAlt={$_("editor.card_image_preview_alt")} onClose={closeImagePreview} />

<style>
  .editor-area {
    flex: 1;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--bg-surface);
    min-width: 0;
    overflow: hidden;
  }
</style>
