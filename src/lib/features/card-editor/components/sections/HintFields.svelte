<script lang="ts">
  import { _ } from 'svelte-i18n';
  import CardCategoryPopover from '#lib/features/card-editor/components/CardCategoryPopover.svelte';

  let {
    label,
    strings = $bindable<string[]>([]),
    category = 0,
    layout = 'desktop',
    onCategoryChange,
  }: {
    label: string;
    strings: string[];
    category: number;
    layout?: 'desktop' | 'single';
    onCategoryChange: (next: number) => void;
  } = $props();

  let showAllHints = $state(false);

  const visibleIndices = $derived.by(() => {
    if (layout !== 'single' || showAllHints) {
      return Array.from({ length: 16 }, (_, i) => i);
    }
    const indices: number[] = [];
    let firstEmptyAdded = false;
    for (let i = 0; i < 16; i += 1) {
      if ((strings[i] ?? '').trim() !== '') {
        indices.push(i);
      } else if (!firstEmptyAdded) {
        indices.push(i);
        firstEmptyAdded = true;
      }
    }
    return indices;
  });
</script>

<div class="fg" class:desktop-hints={layout === 'desktop'}>
  <div class="hints-header">
    <span class="group-label">{label}</span>
    {#if layout === 'single'}
      <button
        type="button"
        class="toggle-hints-btn"
        onclick={() => { showAllHints = !showAllHints; }}
      >
        {showAllHints ? $_('mobile.show_non_empty_hints') : $_('mobile.show_all_hints')}
      </button>
    {/if}
  </div>
  <div class="hints-container" class:single-hints={layout === 'single'}>
    {#each visibleIndices as idx (idx)}
      <div class="hint-row">
        <span class="hint-label">str{idx + 1}</span>
        <input type="text" bind:value={strings[idx]} />
      </div>
    {/each}
  </div>
  <CardCategoryPopover
    value={category}
    title={$_('editor.category_title')}
    buttonLabel={$_('editor.category_button')}
    onChange={onCategoryChange}
  />
</div>

<style>
  .fg {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 0.2rem;
  }

  .desktop-hints {
    flex: 1;
    min-height: 0;
  }

  .hints-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .group-label {
    font-size: var(--text-sm);
    color: var(--text-secondary);
    font-weight: 600;
  }

  .toggle-hints-btn {
    min-height: 32px;
    padding: 2px 8px;
    font-size: var(--text-xs);
    color: var(--accent-primary);
    font-weight: 600;
  }

  .hints-container {
    flex: 1;
    min-height: 9rem;
    overflow-y: auto;
    border: 1px solid var(--border-color);
    border-radius: var(--control-radius);
    background: var(--bg-base);
  }

  .hints-container.single-hints {
    flex: none;
    min-height: 0;
    overflow: visible;
  }

  .hint-row {
    display: flex;
    align-items: center;
    gap: 0.267rem;
    padding: 0 0.4rem;
    border-bottom: 1px solid var(--border-color);
  }

  .single-hints .hint-row {
    min-height: 44px;
    padding: 2px 10px;
  }

  .hint-row:last-child {
    border-bottom: none;
  }

  .hint-label {
    font-size: var(--text-xs);
    color: var(--text-secondary);
    min-width: 2.2rem;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .hint-row input {
    width: 100%;
    border: none;
    background: transparent;
    padding: 4px 0;
    font-size: var(--text-base);
    color: var(--text-primary);
  }

  .hint-row input:focus {
    box-shadow: none;
    outline: none;
  }
</style>
