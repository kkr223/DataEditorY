<script lang="ts">
  import { _ } from 'svelte-i18n';
  import { LINK_MARKERS } from '#lib/domain/card/taxonomy.ts';

  let {
    linkMarker,
    disabled = false,
    size = 'compact',
    onToggle,
  }: {
    linkMarker: number;
    disabled?: boolean;
    size?: 'compact' | 'touch';
    onToggle: (bit: number) => void;
  } = $props();

  const activeCount = $derived(
    LINK_MARKERS.reduce((count, lm) => count + ((linkMarker & lm.bit) !== 0 ? 1 : 0), 0),
  );
</script>

<div
  class="link-marker-grid"
  class:touch-grid={size === 'touch'}
  class:disabled-opacity={disabled}
>
  {#each LINK_MARKERS as lm}
    <button
      type="button"
      class="link-arrow"
      class:active={!disabled && (linkMarker & lm.bit) !== 0}
      {disabled}
      style="grid-row:{lm.row + 1};grid-column:{lm.col + 1}"
      onclick={() => onToggle(lm.bit)}
      aria-pressed={!disabled && (linkMarker & lm.bit) !== 0}
      aria-label={$_('editor.link_markers')}
    >{lm.label}</button>
  {/each}
  <div class="link-center" style="grid-row:2;grid-column:2">
    {#if size === 'touch'}
      <span>{activeCount}</span>
    {:else}
      ⬡
    {/if}
  </div>
</div>

<style>
  .link-marker-grid {
    display: grid;
    grid-template-columns: 1.75rem 1.75rem 1.75rem;
    grid-template-rows: 1.75rem 1.75rem 1.75rem;
    gap: 0.15rem;
    justify-content: start;
  }

  .link-marker-grid.touch-grid {
    grid-template-columns: repeat(3, 48px);
    grid-template-rows: repeat(3, 48px);
    gap: 6px;
  }

  .link-arrow {
    width: 100%;
    height: 100%;
    font-size: var(--text-base);
    padding: 0 !important;
    border: 1px solid var(--border-color);
    background: var(--bg-base);
    color: var(--text-secondary);
    border-radius: var(--control-radius);
    transition: all 0.15s;
  }

  .touch-grid .link-arrow {
    font-size: 20px;
    border-radius: var(--control-radius-soft);
  }

  .link-arrow.active {
    background: var(--accent-primary);
    color: var(--text-on-accent);
    border-color: var(--accent-primary);
    box-shadow: var(--accent-soft-glow);
  }

  @media (hover: hover) {
    .link-arrow:hover {
      background: var(--bg-surface-hover);
    }

    .link-arrow.active:hover {
      background: var(--accent-primary-hover);
    }
  }

  .link-center {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--text-md);
    color: var(--text-secondary);
    opacity: 0.25;
  }

  .touch-grid .link-center {
    opacity: 0.85;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    background: var(--bg-base);
    border-radius: var(--control-radius-soft);
  }

  .disabled-opacity {
    opacity: 0.5;
    pointer-events: none;
  }

  .link-arrow:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
</style>
