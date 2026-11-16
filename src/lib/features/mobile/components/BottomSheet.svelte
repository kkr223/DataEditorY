<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { _ } from 'svelte-i18n';

  let {
    open = false,
    title = '',
    detents = 'auto',
    onClose,
    headerActions,
    children,
    footer,
  }: {
    open?: boolean;
    title?: string;
    detents?: 'auto' | 'half' | 'full';
    onClose: () => void;
    headerActions?: Snippet;
    children: Snippet;
    footer?: Snippet;
  } = $props();

  let sheetEl = $state<HTMLDivElement | null>(null);
  let dragOffsetY = $state(0);
  let dragStartY: number | null = null;
  let previouslyFocused: HTMLElement | null = null;

  $effect(() => {
    if (!open) return;
    previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dragOffsetY = 0;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    void tick().then(() => {
      sheetEl?.focus({ preventScroll: true });
    });

    return () => {
      document.body.style.overflow = prevOverflow;
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
      previouslyFocused = null;
    };
  });

  function handleHandlePointerDown(event: PointerEvent) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragStartY = event.clientY;
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  function handleHandlePointerMove(event: PointerEvent) {
    if (dragStartY === null) return;
    dragOffsetY = Math.max(0, event.clientY - dragStartY);
  }

  function handleHandlePointerUp() {
    if (dragStartY === null) return;
    const sheetHeight = sheetEl?.getBoundingClientRect().height ?? 300;
    if (dragOffsetY > Math.max(90, sheetHeight * 0.3)) {
      dragStartY = null;
      dragOffsetY = 0;
      onClose();
      return;
    }
    dragStartY = null;
    dragOffsetY = 0;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  }
</script>

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="sheet-backdrop" onclick={onClose}>
    <div
      bind:this={sheetEl}
      class="sheet-panel detent-{detents}"
      role="dialog"
      aria-modal="true"
      aria-label={title || $_('mobile.sheet_dialog')}
      tabindex="-1"
      style:transform={dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined}
      onclick={(event) => event.stopPropagation()}
      onkeydown={handleKeydown}
    >
      {#if detents !== 'full'}
        <div
          class="sheet-drag-zone"
          onpointerdown={handleHandlePointerDown}
          onpointermove={handleHandlePointerMove}
          onpointerup={handleHandlePointerUp}
          onpointercancel={handleHandlePointerUp}
        >
          <div class="sheet-handle" aria-hidden="true"></div>
        </div>
      {/if}

      {#if title || detents === 'full' || headerActions}
        <header class="sheet-header">
          {#if detents === 'full'}
            <button type="button" class="sheet-close-btn" onclick={onClose} aria-label={$_('mobile.close')}>
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          {/if}
          <h2 class="sheet-title">{title}</h2>
          {#if headerActions}
            <div class="sheet-header-actions">
              {@render headerActions()}
            </div>
          {/if}
        </header>
      {/if}

      <div class="sheet-body">
        {@render children()}
      </div>

      {#if footer}
        <footer class="sheet-footer">
          {@render footer()}
        </footer>
      {/if}
    </div>
  </div>
{/if}

<style>
  .sheet-backdrop {
    position: fixed;
    inset: 0;
    z-index: 9500;
    background: var(--dialog-backdrop);
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }

  .sheet-panel {
    width: 100%;
    max-width: 640px;
    background: var(--bg-surface);
    border-top-left-radius: var(--radius-sheet, 16px);
    border-top-right-radius: var(--radius-sheet, 16px);
    border: 1px solid var(--border-color);
    border-bottom: none;
    box-shadow: var(--dialog-shadow);
    display: flex;
    flex-direction: column;
    max-height: 90dvh;
    overflow: hidden;
    outline: none;
    transition: transform 0.16s ease-out;
  }

  .sheet-panel.detent-half {
    max-height: 70dvh;
  }

  .sheet-panel.detent-full {
    height: 100dvh;
    max-height: 100dvh;
    max-width: none;
    border-radius: 0;
    border: none;
    padding-top: env(safe-area-inset-top, 0px);
  }

  .sheet-drag-zone {
    display: flex;
    justify-content: center;
    padding: 10px 0 6px;
    touch-action: none;
    flex-shrink: 0;
  }

  .sheet-handle {
    width: 36px;
    height: 4px;
    border-radius: 999px;
    background: var(--border-color);
  }

  .sheet-header {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--border-color);
    flex-shrink: 0;
  }

  .sheet-close-btn {
    width: 44px;
    height: 44px;
    margin-left: -8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--control-radius);
    color: var(--text-primary);
  }

  .sheet-title {
    flex: 1;
    font-size: var(--text-md);
    font-weight: 700;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sheet-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .sheet-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 12px 16px;
    -webkit-overflow-scrolling: touch;
  }

  .sheet-footer {
    padding: 10px 16px calc(10px + max(env(safe-area-inset-bottom, 0px), var(--keyboard-inset, 0px)));
    border-top: 1px solid var(--border-color);
    background: var(--bg-surface);
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }
</style>
