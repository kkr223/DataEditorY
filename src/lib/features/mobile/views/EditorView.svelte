<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { _ } from 'svelte-i18n';
  import CardEditor, { type CardEditorMobileState } from '#lib/components/CardEditor.svelte';
  import { getAllCards, getTotalCards, editorState, setSingleSelectedCard } from '#lib/stores/editor.svelte.ts';
  import { resolveSelectionNavigationTarget } from '#lib/features/card-editor/controller.ts';
  import { openMenu, type ContextMenuItem } from '#lib/features/context-menu/menu.svelte.ts';
  import { layoutState } from '#lib/stores/layoutMode.svelte.ts';
  import { hasUndoableAction } from '#lib/stores/db.ts';
  import BottomActionBar from '../components/BottomActionBar.svelte';
  import MobileTopBar from '../components/MobileTopBar.svelte';
  import SectionNav, { type EditorSectionItem } from '../components/SectionNav.svelte';

  let {
    swipeEnabled = true,
    onBack,
    onUndoCdbOperation,
  }: {
    swipeEnabled?: boolean;
    onBack: () => void;
    onUndoCdbOperation: () => Promise<void>;
  } = $props();

  let cardEditorRef = $state<ReturnType<typeof CardEditor> | null>(null);
  let editorHostEl = $state<HTMLDivElement | null>(null);
  let activeSectionId = $state('basic');
  let isTextareaFocused = $state(false);
  let mobileState = $state<CardEditorMobileState>({
    cardName: '',
    cardCode: 0,
    isDirty: false,
    isEditingExisting: false,
    selectedCardCount: 0,
    canDelete: false,
    canUndoDraft: false,
    isCommitting: false,
    isDeleting: false,
  });

  const sections: EditorSectionItem[] = $derived([
    { id: 'basic', label: $_('mobile.section_basic') },
    { id: 'type', label: $_('mobile.section_type') },
    { id: 'stats', label: $_('mobile.section_stats') },
    { id: 'setcode', label: $_('mobile.section_setcode') },
    { id: 'desc', label: $_('mobile.section_desc') },
    { id: 'hints', label: $_('mobile.section_hints') },
  ]);

  const positionSubtitle = $derived.by(() => {
    const cards = getAllCards();
    const total = getTotalCards();
    if (!mobileState.isEditingExisting || cards.length === 0) return '';
    const idx = cards.findIndex((c) => c.code === editorState.selectedId);
    if (idx < 0) return '';
    return `${idx + 1} / ${total.toLocaleString()}`;
  });

  const collapseBarForKeyboard = $derived(isTextareaFocused && layoutState.keyboardInset > 0);

  async function handleBackPress() {
    if (cardEditorRef) {
      const ok = await cardEditorRef.commitDraft();
      if (!ok) return;
    }
    onBack();
  }

  async function handleUndoPress() {
    if (cardEditorRef?.mobileActions.undoDraft()) return;
    if (hasUndoableAction()) {
      await onUndoCdbOperation();
    }
  }

  function openMoreMenu(event: MouseEvent) {
    const items: ContextMenuItem[] = [
      { id: 'save-as', label: $_('editor.save_as'), action: () => cardEditorRef?.mobileActions.saveAs() },
      { id: 'search-draft', label: $_('editor.search_from_draft'), action: () => cardEditorRef?.mobileActions.searchFromDraft() },
      { id: 'reset-search', label: $_('editor.reset_search'), action: () => cardEditorRef?.mobileActions.resetSearch() },
      null,
      { id: 'save-db', label: $_('editor.save_db'), action: () => cardEditorRef?.mobileActions.save() },
    ];
    openMenu({ kind: 'element', element: event.currentTarget as HTMLElement }, items);
  }

  let programmaticScrollTarget: number | null = null;
  let programmaticScrollTimer: ReturnType<typeof setTimeout> | null = null;

  function scrollToSection(id: string) {
    activeSectionId = id;
    const scrollRoot = editorHostEl?.querySelector<HTMLElement>('.mobile-sections');
    const section = editorHostEl?.querySelector<HTMLElement>(`#section-${id}`);
    if (!scrollRoot || !section) return;

    const rootTop = scrollRoot.getBoundingClientRect().top;
    const sectionTop = section.getBoundingClientRect().top;
    const targetTop = Math.max(0, scrollRoot.scrollTop + (sectionTop - rootTop) - 12);

    programmaticScrollTarget = targetTop;
    if (programmaticScrollTimer !== null) clearTimeout(programmaticScrollTimer);
    programmaticScrollTimer = setTimeout(() => {
      programmaticScrollTarget = null;
      programmaticScrollTimer = null;
    }, 600);

    scrollRoot.scrollTo({ top: targetTop, behavior: 'smooth' });
  }

  function handleFocusIn(event: FocusEvent) {
    isTextareaFocused = event.target instanceof HTMLTextAreaElement;
  }

  function handleFocusOut() {
    setTimeout(() => {
      isTextareaFocused = document.activeElement instanceof HTMLTextAreaElement;
    }, 0);
  }

  let swipeStart: { x: number; y: number } | null = null;
  function handleTouchStart(event: TouchEvent) {
    if (!swipeEnabled || event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [data-no-swipe]')) return;
    swipeStart = { x: touch.clientX, y: touch.clientY };
  }

  async function handleTouchEnd(event: TouchEvent) {
    if (!swipeStart || event.changedTouches.length !== 1) {
      swipeStart = null;
      return;
    }
    const touch = event.changedTouches[0];
    const dx = touch.clientX - swipeStart.x;
    const dy = touch.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

    const delta = dx < 0 ? 1 : -1;
    const targetId = resolveSelectionNavigationTarget({
      cards: getAllCards(),
      selectedId: editorState.selectedId,
      delta,
    });
    if (targetId === null || targetId === editorState.selectedId) return;
    if (cardEditorRef && !(await cardEditorRef.commitDraft())) return;
    setSingleSelectedCard(targetId);
  }

  onMount(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void cardEditorRef?.commitDraft();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let scrollRoot: HTMLElement | null = null;
    let scrollRafId: number | null = null;

    const syncActiveSection = () => {
      if (!scrollRoot) return;
      if (programmaticScrollTarget !== null) {
        if (Math.abs(scrollRoot.scrollTop - programmaticScrollTarget) <= 4) {
          programmaticScrollTarget = null;
          if (programmaticScrollTimer !== null) {
            clearTimeout(programmaticScrollTimer);
            programmaticScrollTimer = null;
          }
        } else {
          return;
        }
      }

      const sectionEls = Array.from(scrollRoot.querySelectorAll<HTMLElement>('[data-editor-section]'));
      if (sectionEls.length === 0) return;

      const atBottom = scrollRoot.scrollTop + scrollRoot.clientHeight >= scrollRoot.scrollHeight - 4;
      if (atBottom) {
        const lastId = sectionEls[sectionEls.length - 1].getAttribute('data-editor-section');
        if (lastId) activeSectionId = lastId;
        return;
      }

      const rootTop = scrollRoot.getBoundingClientRect().top;
      let currentId = sectionEls[0].getAttribute('data-editor-section') ?? 'basic';
      for (const el of sectionEls) {
        const topOffset = el.getBoundingClientRect().top - rootTop;
        if (topOffset <= 36) {
          currentId = el.getAttribute('data-editor-section') ?? currentId;
        } else {
          break;
        }
      }
      activeSectionId = currentId;
    };

    const handleScroll = () => {
      if (scrollRafId !== null) return;
      scrollRafId = requestAnimationFrame(() => {
        scrollRafId = null;
        syncActiveSection();
      });
    };

    void tick().then(() => {
      scrollRoot = editorHostEl?.querySelector<HTMLElement>('.mobile-sections') ?? null;
      if (!scrollRoot) return;
      scrollRoot.addEventListener('scroll', handleScroll, { passive: true });
      syncActiveSection();
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      scrollRoot?.removeEventListener('scroll', handleScroll);
      if (scrollRafId !== null) cancelAnimationFrame(scrollRafId);
      if (programmaticScrollTimer !== null) clearTimeout(programmaticScrollTimer);
    };
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="editor-view"
  bind:this={editorHostEl}
  onfocusin={handleFocusIn}
  onfocusout={handleFocusOut}
  ontouchstart={handleTouchStart}
  ontouchend={(e) => void handleTouchEnd(e)}
>
  <MobileTopBar
    title={mobileState.cardName || $_('editor.new_card')}
    subtitle={positionSubtitle}
    dirty={mobileState.isDirty}
  >
    {#snippet left()}
      <button type="button" class="icon-btn" onclick={() => void handleBackPress()} aria-label={$_('mobile.back')}>
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
      </button>
    {/snippet}

    {#snippet right()}
      <button
        type="button"
        class="icon-btn"
        onclick={() => void handleUndoPress()}
        disabled={!mobileState.canUndoDraft && !hasUndoableAction()}
        aria-label={$_('mobile.undo')}
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"></path><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"></path></svg>
      </button>
      <button type="button" class="icon-btn" onclick={openMoreMenu} aria-label={$_('mobile.more')}>
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg>
      </button>
    {/snippet}
  </MobileTopBar>

  <SectionNav {sections} activeId={activeSectionId} onSelect={scrollToSection} />

  <div class="editor-body">
    <CardEditor
      bind:this={cardEditorRef}
      presentation="mobile"
      onMobileStateChange={(next) => { mobileState = next; }}
    />
  </div>

  <BottomActionBar>
    {#if collapseBarForKeyboard}
      <button
        type="button"
        class="bar-btn secondary"
        onclick={() => (document.activeElement as HTMLElement | null)?.blur()}
      >
        {$_('mobile.done')}
      </button>
      <button
        type="button"
        class="bar-btn primary"
        disabled={mobileState.isCommitting}
        onclick={() => void cardEditorRef?.mobileActions.modify()}
      >
        {mobileState.isEditingExisting ? $_('mobile.save_changes') : $_('mobile.add_card')}
      </button>
    {:else}
      <button
        type="button"
        class="bar-btn primary wide"
        disabled={mobileState.isCommitting}
        onclick={() => void cardEditorRef?.mobileActions.modify()}
      >
        {mobileState.isEditingExisting ? $_('mobile.save_changes') : $_('mobile.add_card')}
      </button>
      <button
        type="button"
        class="bar-btn secondary"
        onclick={() => cardEditorRef?.mobileActions.newCard()}
      >
        {$_('mobile.new_card')}
      </button>
      <button
        type="button"
        class="bar-btn danger"
        disabled={!mobileState.canDelete || mobileState.isDeleting}
        onclick={() => void cardEditorRef?.mobileActions.remove()}
      >
        {$_('mobile.delete')}
      </button>
    {/if}
  </BottomActionBar>
</div>

<style>
  .editor-view {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--bg-surface);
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
    opacity: 0.35;
  }

  .editor-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .bar-btn {
    flex: 1;
    min-height: 44px;
    padding: 0 10px;
    border-radius: var(--control-radius);
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
  }

  .bar-btn.wide {
    flex: 2;
  }

  .bar-btn.primary {
    background: var(--accent-primary);
    color: var(--text-on-accent);
  }

  .bar-btn.secondary {
    background: var(--bg-surface-active);
    color: var(--text-primary);
  }

  .bar-btn.danger {
    background: var(--state-danger-soft-bg);
    color: var(--state-danger-fg);
    border: 1px solid var(--state-danger-soft-border);
  }

  .bar-btn:disabled {
    opacity: 0.45;
  }
</style>
