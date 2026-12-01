import { host } from '#lib/platform/host/index.ts';
import { safeLocalStorage, safeSessionStorage } from '#lib/platform/host/safeStorage.ts';
import { basename } from '#lib/core/path.ts';
import { handleCopySelection, handlePasteSelection, handleDeleteSelection } from '#lib/features/card-editor/selectionActions.ts';
import { handleCreateAlternateArtwork } from '#lib/features/card-editor/alternateArtwork.ts';
import { handleTextContextMenu } from '#lib/features/context-menu/textMenu.ts';
import { get, fromStore } from 'svelte/store';
import { createListenerScope } from './listenerScope';
import { closeDocumentsForWindowExit } from './workspaceShutdown';
import { documentRuntime } from '#lib/platform/appRuntime.ts';
import { flushAllWorkspaceMetadataSaves } from '#lib/features/workspace-metadata/state.svelte.ts';
import { _, locale } from 'svelte-i18n';
import { consumePendingOpenCdbPaths } from '#lib/native/cdbApi.ts';
import {
  getLastUndoLabel,
  hasUndoableAction,
  isDbLoaded,
  loadRecentCdbHistory,
  openCdbHistoryEntry,
  openCdbPath,
  recentCdbHistory,
  removeRecentCdbHistoryEntry,
  refreshSearchAfterMutation,
  undoLastOperationInTab,
  type RecentCdbEntry,
  activeTabId,
} from '#lib/stores/db.ts';
import {
  scriptTabs,
} from '#lib/stores/scriptEditor.svelte.ts';
import { appSettingsState, loadAppSettings } from '#lib/stores/appSettings.svelte.ts';
import { isShortcutEvent } from '#lib/features/shortcuts/registry.ts';
import { handleSearch } from '#lib/stores/editor.svelte.ts';
import { showToast } from '#lib/stores/toast.svelte.ts';
import { dispatchAppShortcut } from '#lib/utils/shortcuts.ts';
import { isExpectedCancellationError, writeErrorLog } from '#lib/utils/errorLog.ts';
import {
  isCdbFilePath,
  isEditableTarget,
  isNativeTextUndoTarget,
  normalizeExternalOpenPaths,
  normalizeExternalTextPaths,
} from '#lib/features/shell/controller.ts';
import {
  activateWorkspaceDocument,
  closeWorkspaceDocument,
  createDbWorkspace,
  openDbWorkspace,
  saveActiveWorkspaceDocument,
} from '#lib/application/workspace/commandBus.ts';
import {
  confirmWorkspaceClose,
  hasDirtyWorkspaceDocuments,
} from '#lib/application/workspace/lifecycle.ts';
import { SETTINGS_WORKSPACE_ID, workspaceState } from '#lib/core/workspace/store.svelte.ts';
import { hasWorkspaceCardDraftUndo } from '#lib/modules/card/workbench/cardDraftWorkspaceState.svelte.ts';
import { layoutState } from '#lib/stores/layoutMode.svelte.ts';

const PRELOAD_RETRY_KEY = 'dataeditory:preload-retry';
const OPEN_HISTORY_HIDE_DELAY_MS = 180;
const MAX_DIRTY_DOCUMENT_NAMES = 5;

const recentHistoryState = fromStore(recentCdbHistory);
const isDbLoadedState = fromStore(isDbLoaded);
const scriptTabsState = fromStore(scriptTabs);

export function createShellLayoutController() {
  const state = $state({
    theme: 'dark' as 'dark' | 'light',
    isOpenHistoryVisible: false,
    isFileDragActive: false,
    dragOverlayMessage: '',
  });

  let openHistoryHideTimer: ReturnType<typeof setTimeout> | null = null;
  let isForceClosingWindow = false;
  let isClosingWindow = false;

  function getDirtyWorkspaceDocuments() {
    return workspaceState.documents.filter((document) => document.dirty);
  }

  function buildAppCloseConfirmationMessage() {
    const dirtyDocuments = getDirtyWorkspaceDocuments();
    if (dirtyDocuments.length === 0) {
      return '';
    }

    const names = dirtyDocuments
      .slice(0, MAX_DIRTY_DOCUMENT_NAMES)
      .map((document) => document.title)
      .join('、');
    const remainingCount = Math.max(0, dirtyDocuments.length - MAX_DIRTY_DOCUMENT_NAMES);

    return String(get(_)(
      'editor.unsaved_exit_confirm',
      { values: { count: String(dirtyDocuments.length), names, remainingCount: String(remainingCount) } } as never,
    ));
  }

  function applyTheme(next: 'dark' | 'light') {
    state.theme = next;
    document.documentElement.setAttribute('data-theme', next);
    safeLocalStorage.setItem('theme', next);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = next === 'light' ? '#f4f7fc' : '#15191f';
  }

  function toggleLanguage() {
    locale.set(get(locale) === 'en' ? 'zh' : 'en');
  }

  function toggleTheme() {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  }

  async function handleOpen() {
    await openDbWorkspace();
  }

  async function handleCreate() {
    await createDbWorkspace();
  }

  function showOpenHistory() {
    if (openHistoryHideTimer) {
      clearTimeout(openHistoryHideTimer);
      openHistoryHideTimer = null;
    }
    state.isOpenHistoryVisible = true;
  }

  function hideOpenHistoryWithDelay() {
    if (openHistoryHideTimer) {
      clearTimeout(openHistoryHideTimer);
    }

    openHistoryHideTimer = setTimeout(() => {
      state.isOpenHistoryVisible = false;
      openHistoryHideTimer = null;
    }, OPEN_HISTORY_HIDE_DELAY_MS);
  }

  function hideOpenHistoryImmediately() {
    if (openHistoryHideTimer) {
      clearTimeout(openHistoryHideTimer);
      openHistoryHideTimer = null;
    }
    state.isOpenHistoryVisible = false;
  }

  async function handleOpenRecent(path: string) {
    if (host.kind === 'web' && !await host.fs.exists(path)) {
      showToast(String(get(_)('nav.open_recent_reimport')), 'info');
      const reopenedId = await openDbWorkspace();
      const reopened = reopenedId ? documentRuntime.getDocument(reopenedId) : null;
      if (reopened?.title === basename(path) && reopened.source?.uri !== path) {
        removeRecentCdbHistoryEntry(path);
      }
      return;
    }
    const openedId = await openCdbHistoryEntry(path);
    if (!openedId) {
      showToast(String(get(_)('nav.open_recent_failed')), 'error');
      return;
    }

    activateWorkspaceDocument(openedId);
  }

  function handleRemoveRecent(path: string) {
    removeRecentCdbHistoryEntry(path);
  }

  async function handleExternalOpenPaths(paths: string[]) {
    const cdbPaths = normalizeExternalOpenPaths(paths);
    const textPaths = normalizeExternalTextPaths(paths);

    let firstOpenedId: string | null = null;
    for (const path of cdbPaths) {
      const openedId = await openCdbPath(path);
      if (openedId && !firstOpenedId) {
        firstOpenedId = openedId;
      }
    }

    if (textPaths.length > 0) {
      const { openTextFile } = await import('#lib/stores/textEditor.svelte.ts');
      for (const path of textPaths) {
        const openedId = await openTextFile(path);
        if (openedId && !firstOpenedId) {
          firstOpenedId = openedId;
        }
      }
    }

    if (firstOpenedId) {
      activateWorkspaceDocument(firstOpenedId);
    }
  }

  function updateFileDragState(paths: string[] = []) {
    const hasCdb = paths.some((path) => isCdbFilePath(path));
    const hasOther = paths.some((path) => !isCdbFilePath(path));
    state.isFileDragActive = hasCdb || hasOther;
    state.dragOverlayMessage = hasCdb
      ? String(get(_)('nav.drag_open_cdb'))
      : hasOther
        ? String(get(_)('nav.drag_open_text'))
        : String(get(_)('nav.drag_unsupported_file'));
  }

  function clearFileDragState() {
    state.isFileDragActive = false;
    state.dragOverlayMessage = '';
  }

  async function handleSave() {
    const isSettingsWorkspace = workspaceState.activeWorkspaceId === SETTINGS_WORKSPACE_ID;
    const ok = await saveActiveWorkspaceDocument();
    if (isSettingsWorkspace) return;
    showToast(
      String(get(_)(ok ? 'editor.save_success' : 'editor.save_failed')),
      ok ? 'success' : 'error',
    );
  }

  async function handleCloseWorkspace(workspaceId: string) {
    const workspace = workspaceState.documents.find((document) => document.id === workspaceId);
    if (!workspace) return false;

    if (!(await confirmWorkspaceClose(workspace))) {
      return false;
    }

    return closeWorkspaceDocument(workspaceId);
  }

  async function handleUndoLastOperation() {
    if (!isDbLoadedState.current) return;

    const tabId = get(activeTabId);
    if (!tabId) return;
    if (hasWorkspaceCardDraftUndo(tabId)) {
      dispatchAppShortcut('undo-draft');
      return;
    }

    if (!hasUndoableAction()) return;

    const lastUndoLabel = getLastUndoLabel();
    const detail = lastUndoLabel
      ? String(get(_)('editor.undo_last_action', { values: { action: lastUndoLabel } } as never))
      : '';
    const confirmed = await host.dialogs.confirm(
      String(get(_)('editor.undo_confirm', { values: { detail: detail ? `\n${detail}` : '' } } as never)),
      {
        title: String(get(_)('editor.undo_title')),
        kind: 'warning',
      },
    );

    if (!confirmed) return;

    const ok = await undoLastOperationInTab(tabId, false);
    if (!ok) {
      showToast(String(get(_)('editor.undo_failed')), 'error');
      return;
    }

    await refreshSearchAfterMutation(tabId, () => handleSearch(true));
    showToast(String(get(_)('editor.undo_success')), 'success');
  }

  function handleGlobalKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.isComposing) return;
    if (layoutState.mode === 'mobile' && layoutState.coarsePointer) return;

    const key = event.key.toLowerCase();
    const shortcuts = appSettingsState.values.shortcutBindings;
    const activeWorkspace = workspaceState.documents.find((document) => document.id === workspaceState.activeWorkspaceId);
    const isDbWorkspaceActive = activeWorkspace?.kind === 'db';
    const isSettingsWorkspaceActive = workspaceState.activeWorkspaceId === SETTINGS_WORKSPACE_ID;

    if (key === 'f5' || key === 'f7') {
      event.preventDefault();
      return;
    }

    if (isShortcutEvent('global.focusSearchF3', event, shortcuts)) {
      if (!isDbWorkspaceActive) {
        return;
      }
      event.preventDefault();
      dispatchAppShortcut('focus-search');
      return;
    }

    const isPrimary = event.ctrlKey || event.metaKey;
    const editable = isEditableTarget(event.target);
    const nativeTextUndoTarget = isNativeTextUndoTarget(event.target);

    if (isPrimary && !event.altKey && (key === 'r' || key === 'p' || key === 'j')) {
      event.preventDefault();
      return;
    }

    if (
      isShortcutEvent('global.focusSearchPrimaryF', event, shortcuts)
      || isShortcutEvent('global.focusSearchPrimaryG', event, shortcuts)
    ) {
      if (!isDbWorkspaceActive) {
        return;
      }
      event.preventDefault();
      dispatchAppShortcut('focus-search');
      return;
    }

    if (isShortcutEvent('global.undoLastOperation', event, shortcuts)) {
      if (nativeTextUndoTarget) {
        return;
      }

      if (!isDbWorkspaceActive) {
        return;
      }

      event.preventDefault();
      void handleUndoLastOperation();
      return;
    }

    if (editable
      && !isShortcutEvent('global.saveWorkspace', event, shortcuts)
      && !isShortcutEvent('global.createAlternateArtwork', event, shortcuts)) {
      return;
    }

    if (isShortcutEvent('global.openDatabase', event, shortcuts)) {
      event.preventDefault();
      void handleOpen();
      return;
    }

    if (isShortcutEvent('global.createDatabase', event, shortcuts)) {
      event.preventDefault();
      void handleCreate();
      return;
    }

    if (isShortcutEvent('global.newCard', event, shortcuts)) {
      if (!isDbWorkspaceActive) {
        return;
      }
      event.preventDefault();
      dispatchAppShortcut('new-card');
      return;
    }

    if (isShortcutEvent('global.createAlternateArtwork', event, shortcuts)) {
      if (!isDbWorkspaceActive) return;
      event.preventDefault();
      void handleCreateAlternateArtwork();
      return;
    }

    if (isShortcutEvent('global.saveWorkspace', event, shortcuts)) {
      event.preventDefault();
      void handleSave();
      return;
    }

    if (isSettingsWorkspaceActive || !isDbWorkspaceActive) {
      return;
    }

    // A modal dialog owns keyboard input; list shortcuts must not act behind it.
    if (document.querySelector('[aria-modal="true"]')) {
      return;
    }

    if (!editable && isShortcutEvent('global.copySelection', event, shortcuts)) {
      // Let the browser copy selected text instead of replacing it with cards.
      if (window.getSelection()?.toString().trim()) return;
      event.preventDefault();
      void handleCopySelection();
      return;
    }

    if (!editable && isShortcutEvent('global.pasteSelection', event, shortcuts)) {
      event.preventDefault();
      void handlePasteSelection();
      return;
    }

    if (!editable && isShortcutEvent('global.deleteSelection', event, shortcuts)) {
      event.preventDefault();
      void handleDeleteSelection();
      return;
    }

  }

  function setup() {
    const saved = safeLocalStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') {
      applyTheme(saved);
    } else {
      applyTheme('dark');
    }

    void loadAppSettings().catch((error) => {
      console.error('Failed to load settings:', error);
      void writeErrorLog({ source: 'shell.load-app-settings', error });
    });
    loadRecentCdbHistory();
    const listeners = createListenerScope();

    if (host.kind === 'tauri') {
      void consumePendingOpenCdbPaths()
        .then((paths) => { if (!listeners.disposed) return handleExternalOpenPaths(paths); })
        .catch((error) => {
          console.error('Failed to consume pending cdb paths:', error);
          void writeErrorLog({ source: 'shell.consume-pending-open-cdb-paths', error });
        });
    }

    listeners.add(host.events.listen('open-cdb-paths', (paths) => {
      if (listeners.disposed) return;
      void handleExternalOpenPaths(paths);
    }));

    listeners.add(host.events.listen('file-drop', (payload) => {
      if (listeners.disposed) return;
      clearFileDragState();
      void handleExternalOpenPaths(payload.paths);
    }));

    listeners.add(host.events.listen('file-drag-enter', (payload) => {
      if (listeners.disposed) return;
      updateFileDragState(payload.paths);
    }));

    listeners.add(host.events.listen('file-drag-leave', () => {
      if (listeners.disposed) return;
      clearFileDragState();
    }));

    const handleWindowError = (event: ErrorEvent) => {
      void writeErrorLog({
        source: 'window.error',
        error: event.error ?? event.message,
        extra: {
          filename: event.filename,
          lineno: event.lineno,
          colno: event.colno,
        },
      });
    };
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isExpectedCancellationError(event.reason)) {
        event.preventDefault();
        return;
      }
      void writeErrorLog({
        source: 'window.unhandledrejection',
        error: event.reason,
      });
    };
    const handlePreloadError = (event: Event) => {
      const preloadEvent = event as Event & {
        payload?: unknown;
        preventDefault?: () => void;
      };
      preloadEvent.preventDefault?.();
      void writeErrorLog({
        source: 'window.vite-preload-error',
        error: preloadEvent.payload ?? 'Unknown preload error',
      });

      if (safeSessionStorage.getItem(PRELOAD_RETRY_KEY) === '1') {
        safeSessionStorage.removeItem(PRELOAD_RETRY_KEY);
        showToast('Resource preload failed. Please reopen the current page.', 'error');
        return;
      }

      safeSessionStorage.setItem(PRELOAD_RETRY_KEY, '1');
      window.location.reload();
    };

    const handleContextMenu = handleTextContextMenu;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasDirtyWorkspaceDocuments(workspaceState.documents)) {
        return;
      }

      event.preventDefault();
      event.returnValue = get(_)('editor.unsaved_close_title') as string;
    };
    const handleWindowCloseRequested = async (event: { preventDefault: () => void }) => {
      if (isForceClosingWindow || listeners.disposed) return;
      event.preventDefault();
      if (isClosingWindow) return;
      isClosingWindow = true;
      try {
        if (hasDirtyWorkspaceDocuments(workspaceState.documents)) {
          const confirmed = await host.dialogs.confirm(buildAppCloseConfirmationMessage(), {
            title: String(get(_)('editor.unsaved_close_title')),
            kind: 'warning',
          });
          if (!confirmed) return;
        }
        await closeDocumentsForWindowExit(documentRuntime, flushAllWorkspaceMetadataSaves);
        isForceClosingWindow = true;
        await host.window.close();
      } catch (error) {
        isForceClosingWindow = false;
        showToast(String(error), 'error');
        void writeErrorLog({ source: 'shell.close-workspaces', error });
      } finally {
        isClosingWindow = false;
      }
    };

    const preloadRetryResetTimer = window.setTimeout(() => {
      safeSessionStorage.removeItem(PRELOAD_RETRY_KEY);
    }, 8000);

    window.addEventListener('keydown', handleGlobalKeydown);
    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('vite:preloadError', handlePreloadError as EventListener);
    if (host.kind === 'tauri') {
      listeners.add(host.window.onCloseRequested(handleWindowCloseRequested));
    }

    return () => {
      window.clearTimeout(preloadRetryResetTimer);
      if (openHistoryHideTimer) {
        clearTimeout(openHistoryHideTimer);
        openHistoryHideTimer = null;
      }
      listeners.dispose();
      window.removeEventListener('keydown', handleGlobalKeydown);
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('vite:preloadError', handlePreloadError as EventListener);
    };
  }

  return {
    state,
    workspaceState,
    recentEntries: recentHistoryState,
    activeTabId,
    scriptTabsState,
    handleOpen,
    handleCreate,
    handleSave,
    handleCloseWorkspace,
    toggleLanguage,
    toggleTheme,
    showOpenHistory,
    hideOpenHistoryWithDelay,
    hideOpenHistoryImmediately,
    handleOpenRecent,
    handleRemoveRecent,
    activateWorkspaceDocument,
    setup,
  };
}
