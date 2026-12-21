<script lang="ts">
  import { _ } from 'svelte-i18n';
  import type { FilterChip } from '#lib/features/card-editor/cardListHelpers.ts';
  import type { SearchFilters } from '#lib/types/index.ts';

  let {
    chips,
    onClearChip,
    touch = false,
  }: {
    chips: FilterChip[];
    onClearChip: (key: keyof SearchFilters) => void;
    touch?: boolean;
  } = $props();
</script>

{#if chips.length > 0}
  <div class="active-filter-chips" class:touch-chips={touch} aria-label={$_('search.active_filters')}>
    {#each chips as chip (chip.key)}
      <button
        type="button"
        class="filter-chip"
        title={`${chip.label}: ${chip.value}`}
        onclick={() => onClearChip(chip.key)}
      >
        <span class="filter-chip-label">{chip.label}</span>
        <strong>{chip.value}</strong>
        <span class="filter-chip-close" aria-hidden="true">×</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .active-filter-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px 8px 6px;
    border-top: 1px solid var(--border-color);
    background: var(--bg-base);
  }

  .active-filter-chips.touch-chips {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding: 4px 12px 6px;
    gap: 6px;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }

  .active-filter-chips.touch-chips::-webkit-scrollbar {
    display: none;
  }

  .filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    padding: 2px 7px;
    border: 1px solid var(--accent-soft-border);
    border-radius: var(--control-radius-pill);
    background: var(--accent-soft-bg);
    color: var(--text-primary);
    font-size: var(--text-2xs);
    line-height: 1.3;
    flex-shrink: 0;
  }

  .touch-chips .filter-chip {
    min-height: 32px;
    padding: 6px 10px;
    font-size: var(--text-xs);
  }

  @media (hover: hover) {
    .filter-chip:hover {
      background: var(--accent-soft-bg-hover);
    }
  }

  .filter-chip-label {
    color: var(--text-secondary);
  }

  .filter-chip strong {
    max-width: 11rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }

  .filter-chip-close {
    color: var(--text-secondary);
    font-weight: 700;
  }
</style>
