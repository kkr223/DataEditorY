import { get, fromStore } from 'svelte/store';
import { _ } from 'svelte-i18n';
import { host } from '#lib/platform/host/index.ts';
import {
  type AnalyzeCdbMergeResponse,
  type MergeSourceItem,
} from '#lib/native/taskApi.ts';
import { activeTab, openCdbPath, tabs } from '#lib/stores/db.ts';
import { showToast } from '#lib/stores/toast.svelte.ts';
import { writeErrorLog } from '#lib/utils/errorLog.ts';
import { basename, dirname } from '#lib/core/path.ts';
import {
  buildMergeAnalysisKey,
  isNewOutputPath,
} from '#lib/features/shell/dialogsHelpers.ts';
import { activateWorkspaceDocument } from '#lib/application/workspace/commandBus.ts';
import { saveWorkspaceDocument } from '#lib/application/workspace/commandBus.ts';
import { workspaceState } from '#lib/core/workspace/store.svelte.ts';
import { getCdbPathIdentity } from '#lib/core/workspace/cdbPathIdentity.ts';
import { commitWorkspaceCardDraft } from '#lib/modules/card/workbench/cardDraftWorkspaceState.svelte.ts';
import { startTask } from '#lib/native/taskApi.ts';
import { appendWorkspaceTaskHistoryForPath } from '#lib/modules/card/workbench/workspaceMetadataState.svelte.ts';

const activeTabState = fromStore(activeTab);
const tabsState = fromStore(tabs);

function t(key: string, options?: Record<string, unknown>) {
  return String(get(_)(key, options as never));
}

function formatMergeErrorToast(baseMessage: string, error: unknown) {
  const raw = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : '';
  const detail = raw.trim().replace(/\s+/g, ' ');
  if (!detail) {
    return baseMessage;
  }
  const clipped = detail.length > 180 ? `${detail.slice(0, 177)}...` : detail;
  return `${baseMessage}: ${clipped}`;
}

type MergeDialogState = {
  mergeSources: MergeSourceItem[];
  mergeIncludeImages: boolean;
  mergeIncludeScripts: boolean;
  isCollectingMergeSources: boolean;
  isAnalyzingMerge: boolean;
  isMergingCdb: boolean;
  mergeAnalysis: AnalyzeCdbMergeResponse | null;
  mergeAnalysisKey: string;
};

type EnqueueBackgroundTaskInput = {
  task: 'merge' | 'package';
  format?: 'zip' | 'ypk';
  run: () => Promise<void>;
};

export function createMergeController(
  state: MergeDialogState,
  enqueueBackgroundTask: (input: EnqueueBackgroundTaskInput) => void,
) {
  function resetMergeDialogState() {
    state.mergeSources = activeTabState.current?.path
      ? [{
          path: activeTabState.current.path,
          name: basename(activeTabState.current.path),
          projectDir: dirname(activeTabState.current.path),
          cardTotal: undefined,
        }]
      : [];
    state.mergeIncludeImages = true;
    state.mergeIncludeScripts = true;
    state.isCollectingMergeSources = false;
    state.mergeAnalysis = null;
    state.mergeAnalysisKey = '';
  }

  function invalidateMergeAnalysis() {
    state.mergeAnalysis = null;
    state.mergeAnalysisKey = '';
  }

  /**
   * Merge reads source files from disk, so open workspaces with unsaved
   * changes must be committed and saved first or their edits would be
   * silently excluded from the merged database.
   */
  async function ensureMergeSourcesSaved(sourcePaths: string[]) {
    const identities = new Set(sourcePaths.map((path) => getCdbPathIdentity(path)));
    const affected = workspaceState.documents.filter(
      (document) => document.kind === 'db'
        && identities.has(getCdbPathIdentity(document.source.path)),
    );
    for (const document of affected) {
      await commitWorkspaceCardDraft(document.id);
      if (!document.dirty) continue;
      const confirmed = await host.dialogs.confirm(
        t('editor.merge_unsaved_source_confirm', { values: { name: document.title } }),
        { title: t('editor.merge_unsaved_title'), kind: 'warning' },
      );
      if (!confirmed) return false;
      if (!(await saveWorkspaceDocument(document.id))) {
        showToast(t('editor.save_failed'), 'error');
        return false;
      }
    }
    return true;
  }

  function upsertMergeSources(items: MergeSourceItem[]) {
    const existingPaths = new Set(state.mergeSources.map((item) => item.path));
    const nextItems = items.filter((item) => !existingPaths.has(item.path));
    if (nextItems.length === 0) {
      return;
    }

    state.mergeSources = [...state.mergeSources, ...nextItems];
    invalidateMergeAnalysis();
  }

  async function pickMergeFiles() {
    const selected = await host.dialogs.open({
      multiple: true,
      filters: [{ name: 'YGOPro CDB Database', extensions: ['cdb'] }],
    });
    if (!selected) {
      return;
    }

    const paths = Array.isArray(selected) ? selected : [selected];

    upsertMergeSources(paths.map((path) => ({
      path,
      name: basename(path),
      projectDir: dirname(path),
      cardTotal: undefined,
    })));
  }

  async function pickMergeFolder() {
    const selected = await host.dialogs.open({
      directory: true,
      multiple: false,
    });
    if (!selected || typeof selected !== 'string') {
      return;
    }

    state.isCollectingMergeSources = true;
    try {
      const collected = await startTask({
        kind: 'merge.collect-sources',
        directoryPath: selected,
      }) as MergeSourceItem[];
      if (collected.length === 0) {
        showToast(t('editor.merge_cdb_folder_empty'), 'info');
        return;
      }

      upsertMergeSources(collected);
    } catch (error) {
      console.error('Failed to collect merge sources from folder', error);
      void writeErrorLog({
        source: 'shell.merge-cdb.collect-folder',
        error,
        extra: { directoryPath: selected },
      });
      showToast(formatMergeErrorToast(t('editor.merge_cdb_collect_failed'), error), 'error', 5000);
    } finally {
      state.isCollectingMergeSources = false;
    }
  }

  function removeMergeSource(path: string) {
    state.mergeSources = state.mergeSources.filter((item) => item.path !== path);
    invalidateMergeAnalysis();
  }

  function moveMergeSource(path: string, direction: -1 | 1) {
    const index = state.mergeSources.findIndex((item) => item.path === path);
    if (index < 0) return;

    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= state.mergeSources.length) return;

    const next = [...state.mergeSources];
    const [item] = next.splice(index, 1);
    next.splice(targetIndex, 0, item);
    state.mergeSources = next;
    invalidateMergeAnalysis();
  }

  function reorderMergeSource(draggedPath: string, targetPath: string) {
    if (!draggedPath || !targetPath || draggedPath === targetPath) return;

    const fromIndex = state.mergeSources.findIndex((item) => item.path === draggedPath);
    const toIndex = state.mergeSources.findIndex((item) => item.path === targetPath);
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;

    const next = [...state.mergeSources];
    const [draggedItem] = next.splice(fromIndex, 1);
    const insertIndex = fromIndex < toIndex ? toIndex - 1 : toIndex;
    next.splice(insertIndex, 0, draggedItem);
    state.mergeSources = next;
    invalidateMergeAnalysis();
  }

  function setMergeIncludeImages(value: boolean) {
    state.mergeIncludeImages = value;
    invalidateMergeAnalysis();
  }

  function setMergeIncludeScripts(value: boolean) {
    state.mergeIncludeScripts = value;
    invalidateMergeAnalysis();
  }

  async function handleAnalyzeMerge() {
    if (state.mergeSources.length === 0) {
      showToast(t('editor.merge_cdb_pick_sources'), 'info');
      return;
    }

    state.isAnalyzingMerge = true;
    try {
      const sourcePaths = state.mergeSources.map((item) => item.path);
      const analysis = await startTask({
        kind: 'merge.analyze',
        sourcePaths,
        includeImages: state.mergeIncludeImages,
        includeScripts: state.mergeIncludeScripts,
      }) as AnalyzeCdbMergeResponse;
      state.mergeAnalysis = analysis;
      state.mergeAnalysisKey = buildMergeAnalysisKey(
        sourcePaths,
        state.mergeIncludeImages,
        state.mergeIncludeScripts,
      );
      const cardTotalsByPath = new Map(analysis.sources.map((item) => [item.path, item.cardTotal]));
      state.mergeSources = state.mergeSources.map((item) => ({
        ...item,
        cardTotal: cardTotalsByPath.get(item.path) ?? item.cardTotal,
      }));
    } catch (error) {
      console.error('Failed to analyze cdb merge', error);
      void writeErrorLog({
        source: 'shell.merge-cdb.analyze',
        error,
        extra: {
          sourcePaths: state.mergeSources.map((item) => item.path),
          includeImages: state.mergeIncludeImages,
          includeScripts: state.mergeIncludeScripts,
        },
      });
      showToast(formatMergeErrorToast(t('editor.merge_cdb_analyze_failed'), error), 'error', 5000);
    } finally {
      state.isAnalyzingMerge = false;
    }
  }

  async function handleExecuteMerge() {
    const sourcePaths = state.mergeSources.map((item) => item.path);
    if (
      !state.mergeAnalysis
      || state.mergeAnalysisKey !== buildMergeAnalysisKey(
        sourcePaths,
        state.mergeIncludeImages,
        state.mergeIncludeScripts,
      )
    ) {
      await handleAnalyzeMerge();
      if (!state.mergeAnalysis) {
        return;
      }
    }

    const outputPath = await host.dialogs.save({
      filters: [{ name: 'YGOPro CDB Database', extensions: ['cdb'] }],
      defaultPath: 'merged.cdb',
    });
    if (!outputPath) {
      return;
    }

    if (!(await ensureMergeSourcesSaved(sourcePaths))) {
      return;
    }
    const includeImages = state.mergeIncludeImages;
    const includeScripts = state.mergeIncludeScripts;
    state.isMergingCdb = true;
    try {
      enqueueBackgroundTask({
        task: 'merge',
        run: async () => {
          let result: { outputPath: string };
          try {
            result = await startTask({
              kind: 'merge.execute',
              sourcePaths,
              outputPath,
              includeImages,
              includeScripts,
            }) as { outputPath: string };
          } catch (error) {
            console.error('Failed to merge cdb', error);
            void writeErrorLog({
              source: 'shell.merge-cdb.execute',
              error,
              extra: {
                sourcePaths,
                outputPath,
                mergeIncludeImages: includeImages,
                mergeIncludeScripts: includeScripts,
              },
            });
            showToast(formatMergeErrorToast(t('editor.background_merge_failed'), error), 'error', 5600);
            return;
          }

          try {
            await appendWorkspaceTaskHistoryForPath(result.outputPath, {
              kind: 'merge.execute',
              label: 'CDB merge',
              summary: {
                sourcePaths,
                includeImages,
                includeScripts,
              },
            });
          } catch (error) {
            console.warn('Failed to append merge task history', error);
          }

          if (!isNewOutputPath(result.outputPath, tabsState.current.map((tab) => tab.path))) {
            showToast(t('editor.background_merge_completed'), 'success', 4200);
            return;
          }

          try {
            const openedId = await openCdbPath(result.outputPath);
            if (openedId) {
              activateWorkspaceDocument(openedId);
            }
          } catch (error) {
            console.warn('Merged CDB succeeded but failed to open output automatically', error);
          }
          showToast(t('editor.background_merge_completed'), 'success', 4200);
        },
      });
    } finally {
      state.isMergingCdb = false;
    }
  }

  return {
    resetMergeDialogState,
    invalidateMergeAnalysis,
    upsertMergeSources,
    pickMergeFiles,
    pickMergeFolder,
    removeMergeSource,
    moveMergeSource,
    reorderMergeSource,
    setMergeIncludeImages,
    setMergeIncludeScripts,
    handleAnalyzeMerge,
    handleExecuteMerge,
  };
}
