import { get } from 'svelte/store';
import { _ } from 'svelte-i18n';
import { activeTab } from '#lib/stores/db.ts';
import { clearSelection, editorState, getAllCards, handleReset, setSelectedCards } from '#lib/stores/editor.svelte.ts';
import { hasCardClipboard, setCardClipboard } from '#lib/stores/cardClipboard.svelte.ts';
import { handleDeleteSelection, handlePasteSelection } from '#lib/features/card-editor/selectionActions.ts';
import { navigateToCard } from '#lib/features/card-editor/cardNavigation.ts';
import { commitWorkspaceCardDraft } from '#lib/modules/card/workbench/cardDraftWorkspaceState.svelte.ts';
import { upsertCardGroup, workspaceMetadataState } from '#lib/modules/card/workbench/workspaceMetadataState.svelte.ts';
import { pathExists, revealFile } from '#lib/native/assetApi.ts';
import { getPicsDir } from '#lib/services/cardImageService.ts';
import { join } from '#lib/core/path.ts';
import { documentRuntime } from '#lib/platform/appRuntime.ts';
import { host } from '#lib/platform/host/index.ts';
import { openMenu, updateContextMenu, type ContextMenuItem, type MenuAnchor } from './menu.svelte';
import { resolveContextCardIds } from './cardTargets';
import { cardToolState } from './cardTools.svelte';

export function openCardActionMenu(anchor: MenuAnchor, clickedId?: number, title?: string) {
  const tab = get(activeTab);
  if (!tab) return;
  const t = (key: string, count?: number) => String(get(_)(`context_menu.${key}`, { values: { count: String(count ?? 0) } }));
  const guard = (action: () => unknown | Promise<unknown>) => async () => {
    if (get(activeTab)?.id === tab.id) await action();
  };
  const commit = async () => (await commitWorkspaceCardDraft(tab.id)) && get(activeTab)?.id === tab.id;
  if (clickedId === undefined) {
    openMenu(anchor, [
      { id: 'paste', label: t('paste_cards'), disabled: !hasCardClipboard(), action: guard(async () => { if (await commit()) await handlePasteSelection(tab.id); }) }, null,
      { id: 'select-page', label: t('select_page'), disabled: !getAllCards().length, action: guard(async () => { if (await commit()) setSelectedCards(getAllCards().map((card) => card.code), editorState.selectedId); }) },
      { id: 'clear-selection', label: t('clear_selection'), disabled: !editorState.selectedIds.length, action: guard(async () => { if (await commit()) clearSelection(); }) },
      { id: 'clear-filters', label: t('clear_filters'), action: guard(async () => { if (await commit()) await handleReset(); }) },
    ], title);
    return;
  }
  const ids = resolveContextCardIds(clickedId, editorState.selectedIds);
  const targets = new Set(ids);
  const cards = getAllCards().filter((card) => targets.has(card.code));
  const multiple = ids.length > 1;
  let scriptPath: string | null = null;
  let imagePath: string | null = null;
  const hasLua = documentRuntime.registry.modules.has('lua');
  const hasMaker = documentRuntime.registry.findWorkbenchContributions('card.workbench', 'surface').some((item) => item.metadata?.surfaceId === 'image');
  const canReveal = host.capabilities.revealInFileManager;
  const openTool = async (kind: 'batch' | 'showcase') => {
    if (!(await commit())) return;
    let groupId: string | undefined;
    if (kind === 'batch') {
      if (!workspaceMetadataState.ready || workspaceMetadataState.cdbPath !== tab.path) return;
      groupId = upsertCardGroup({ name: t('selected_group', ids.length), cardIds: ids, source: 'selection' }).id;
    }
    cardToolState.request = { id: crypto.randomUUID(), tabId: tab.id, cardIds: ids, kind, groupId };
  };
  const items = (): ContextMenuItem[] => [
    { id: 'names', label: t(multiple ? 'copy_names' : 'copy_name'), action: () => navigator.clipboard.writeText(cards.map((card) => card.name ?? '').join('\n')) },
    { id: 'codes', label: t(multiple ? 'copy_codes' : 'copy_code'), action: () => navigator.clipboard.writeText(cards.map((card) => String(card.code)).join('\n')) },
    { id: 'data', label: t(multiple ? 'copy_cards' : 'copy_data'), action: () => setCardClipboard(cards) }, null,
    ...(multiple ? [
      { id: 'batch', label: t('batch_group'), action: guard(() => openTool('batch')) },
      { id: 'showcase', label: t('showcase'), action: guard(() => openTool('showcase')) },
    ] : [
      ...(hasLua ? [
        { id: 'script', label: t('open_script'), action: guard(() => navigateToCard(tab.id, clickedId, 'script')) },
        ...(canReveal ? [{ id: 'reveal-script', label: t('reveal_script'), disabled: !scriptPath, action: () => scriptPath && revealFile(scriptPath) }] : []),
      ] : []),
      ...(hasMaker ? [{ id: 'maker', label: t('open_maker'), action: guard(() => navigateToCard(tab.id, clickedId, 'image')) }] : []),
      ...(canReveal ? [{ id: 'reveal-image', label: t('reveal_image'), disabled: !imagePath, action: () => imagePath && revealFile(imagePath) }] : []),
    ]), null,
    { id: 'delete', label: t(multiple ? 'delete_cards' : 'delete_card', ids.length), danger: true, action: guard(() => handleDeleteSelection(tab.id, ids)) },
  ];
  const token = openMenu(anchor, items(), title ?? (multiple ? undefined : cards[0]?.name));
  if (multiple || !canReveal) return;
  void Promise.allSettled([
    ...(hasLua ? [import('#lib/native/scriptApi.ts')
      .then((module) => module.getCardScriptInfo(tab.path, clickedId))
      .then((info) => { if (info.exists) scriptPath = info.path; })] : []),
    (async () => {
      const path = join(getPicsDir(tab.path), `${clickedId}.jpg`);
      if (await pathExists(path)) imagePath = path;
    })(),
  ]).then(() => { if (get(activeTab)?.id === tab.id) updateContextMenu(token, items()); });
}

export function openCardMenu(event: MouseEvent, clickedId?: number) {
  event.preventDefault();
  event.stopPropagation();
  const target = event.target instanceof Element ? event.target : null;
  const owner = target?.closest<HTMLElement>('button, input, textarea, [tabindex="0"], [contenteditable="true"]')
    ?? document.activeElement as HTMLElement | null;
  const bounds = owner?.getBoundingClientRect();
  openCardActionMenu(
    {
      kind: 'pointer',
      x: event.clientX || bounds?.left || 0,
      y: event.clientY || bounds?.bottom || 0,
      owner,
    },
    clickedId,
  );
}
