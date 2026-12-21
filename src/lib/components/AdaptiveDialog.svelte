<script lang="ts">
  import type { Snippet } from 'svelte';
  import { _ } from 'svelte-i18n';
  import { layoutState } from '#lib/stores/layoutMode.svelte.ts';

  let {
    open = false,
    title = '',
    subtitle = '',
    maxWidth = '560px',
    closeDisabled = false,
    onClose,
    children,
    footer,
  }: {
    open?: boolean;
    title?: string;
    subtitle?: string;
    maxWidth?: string;
    closeDisabled?: boolean;
    onClose: () => void;
    children: Snippet;
    footer?: Snippet;
  } = $props();

  const isMobile = $derived(layoutState.mode === 'mobile');

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !closeDisabled) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  }
</script>

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="adaptive-backdrop"
    class:mobile-fullscreen={isMobile}
    role="presentation"
    onclick={() => { if (!isMobile && !closeDisabled) onClose(); }}
  >
    <div
      class="adaptive-dialog"
      class:mobile-page={isMobile}
      style:--dialog-max-width={maxWidth}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabindex="-1"
      onclick={(event) => event.stopPropagation()}
      onkeydown={handleKeydown}
    >
      <header class="adaptive-header">
        {#if isMobile}
          <button
            type="button"
            class="mobile-back-btn"
            disabled={closeDisabled}
            onclick={onClose}
            aria-label={$_('mobile.back')}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
        {/if}
        <div class="header-text">
          <h2>{title}</h2>
          {#if subtitle && !isMobile}
            <p>{subtitle}</p>
          {/if}
        </div>
        {#if !isMobile}
          <button
            type="button"
            class="desktop-close-btn"
            disabled={closeDisabled}
            onclick={onClose}
            aria-label={$_('mobile.close')}
          >
            ✕
          </button>
        {/if}
      </header>

      <div class="adaptive-body">
        {#if subtitle && isMobile}
          <p class="mobile-subtitle">{subtitle}</p>
        {/if}
        {@render children()}
      </div>

      {#if footer}
        <footer class="adaptive-footer">
          {@render footer()}
        </footer>
      {/if}
    </div>
  </div>
{/if}

<style>
  .adaptive-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1600;
    display: grid;
    place-items: center;
    padding: 24px;
    background: var(--dialog-backdrop);
    backdrop-filter: blur(4px);
  }

  .adaptive-backdrop.mobile-fullscreen {
    display: flex;
    padding: 0;
    backdrop-filter: none;
    background: var(--bg-surface);
  }

  .adaptive-dialog {
    width: min(var(--dialog-max-width, 560px), 100%);
    max-height: calc(100vh - 48px);
    display: flex;
    flex-direction: column;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: var(--dialog-radius);
    box-shadow: var(--dialog-shadow);
    color: var(--text-primary);
    overflow: hidden;
    outline: none;
  }

  .adaptive-dialog.mobile-page {
    width: 100%;
    height: 100dvh;
    max-height: 100dvh;
    border: none;
    border-radius: 0;
    box-shadow: none;
    padding-top: env(safe-area-inset-top, 0px);
  }

  .adaptive-header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 18px;
    border-bottom: 1px solid var(--border-color);
    flex-shrink: 0;
  }

  .mobile-page .adaptive-header {
    min-height: 56px;
    padding: 8px 16px;
  }

  .header-text {
    flex: 1;
    min-width: 0;
  }

  .header-text h2 {
    margin: 0;
    font-size: var(--text-lg);
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .header-text p {
    margin: 4px 0 0;
    font-size: var(--text-sm);
    color: var(--text-secondary);
    line-height: 1.4;
  }

  .mobile-back-btn {
    width: 44px;
    height: 44px;
    margin-left: -10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--control-radius);
    color: var(--text-primary);
  }

  .desktop-close-btn {
    width: 30px;
    height: 30px;
    border-radius: var(--control-radius);
    background: var(--bg-surface-active);
    color: var(--text-primary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .adaptive-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .mobile-page .adaptive-body {
    padding: 16px;
    -webkit-overflow-scrolling: touch;
  }

  .mobile-subtitle {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .adaptive-footer {
    padding: 12px 18px;
    border-top: 1px solid var(--border-color);
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    flex-shrink: 0;
    background: var(--bg-surface);
  }

  .mobile-page .adaptive-footer {
    padding: 10px 16px calc(10px + max(env(safe-area-inset-bottom, 0px), var(--keyboard-inset, 0px)));
    justify-content: stretch;
  }
</style>
