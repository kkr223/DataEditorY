<script lang="ts">
  import { tick } from 'svelte';
  import { appSettingsState } from '#lib/stores/appSettings.svelte.ts';
  import { isShortcutEvent } from '#lib/features/shortcuts/registry.ts';

  export let open = false;
  export let imageSrc = "";
  export let closeAriaLabel = "Close image preview";
  export let dialogAriaLabel = "Card image preview";
  export let previewAlt = "Card preview";
  export let onClose: () => void = () => {};

  let closeButton: HTMLButtonElement | null = null;
  let lastOpen = false;

  $: if (open !== lastOpen) {
    if (open) {
      void tick().then(() => closeButton?.focus());
    }
    lastOpen = open;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (isShortcutEvent('cardEditor.dismissOverlay', event, appSettingsState.values.shortcutBindings)) {
      event.preventDefault();
      onClose();
    }
  }
</script>

{#if open}
  <div
    class="image-preview-backdrop"
    role="presentation"
    onkeydown={handleKeydown}
  >
    <div
      class="image-preview-dialog"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-label={dialogAriaLabel}
    >
      <button bind:this={closeButton} type="button" class="image-preview-close" aria-label={closeAriaLabel} onclick={onClose}>×</button>
      <img src={imageSrc} alt={previewAlt} class="image-preview-img" />
    </div>
  </div>
{/if}

<style>
  .image-preview-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1000;
    background: var(--dialog-backdrop);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }

  .image-preview-dialog {
    position: relative;
    max-width: min(92vw, 900px);
    max-height: 92vh;
    border-radius: var(--radius-dialog);
    overflow: hidden;
    box-shadow: var(--dialog-shadow);
    background: var(--bg-elevated);
    border: 1px solid var(--border-color);
  }

  .image-preview-close {
    position: absolute;
    top: 10px;
    right: 10px;
    width: 32px;
    height: 32px;
    border: none;
    border-radius: var(--control-radius-pill);
    background: color-mix(in srgb, var(--bg-base) 82%, transparent);
    color: var(--text-on-accent);
    cursor: pointer;
    z-index: 1;
  }

  .image-preview-img {
    display: block;
    width: 100%;
    max-width: min(92vw, 900px);
    max-height: 92vh;
    object-fit: contain;
    background: #000;
    touch-action: pinch-zoom;
  }

  :global([data-layout='mobile']) .image-preview-backdrop {
    padding: 0;
    background: #000;
  }

  :global([data-layout='mobile']) .image-preview-dialog {
    width: 100%;
    height: 100dvh;
    max-width: none;
    max-height: 100dvh;
    border-radius: 0;
    border: none;
    background: #000;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  :global([data-layout='mobile']) .image-preview-close {
    top: calc(12px + env(safe-area-inset-top, 0px));
    right: 12px;
    width: 44px;
    height: 44px;
    font-size: 22px;
  }

  :global([data-layout='mobile']) .image-preview-img {
    max-width: 100vw;
    max-height: 100dvh;
  }
</style>
