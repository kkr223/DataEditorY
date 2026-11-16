<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title = '',
    subtitle = '',
    dirty = false,
    left,
    titleSlot,
    right,
  }: {
    title?: string;
    subtitle?: string;
    dirty?: boolean;
    left?: Snippet;
    titleSlot?: Snippet;
    right?: Snippet;
  } = $props();
</script>

<header class="mobile-top-bar">
  {#if left}
    <div class="bar-left">
      {@render left()}
    </div>
  {/if}

  <div class="bar-center">
    {#if titleSlot}
      {@render titleSlot()}
    {:else}
      <div class="title-row">
        <h1 class="bar-title">{title}</h1>
        {#if dirty}
          <span class="dirty-dot" aria-label="Unsaved">●</span>
        {/if}
      </div>
      {#if subtitle}
        <span class="bar-subtitle">{subtitle}</span>
      {/if}
    {/if}
  </div>

  {#if right}
    <div class="bar-right">
      {@render right()}
    </div>
  {/if}
</header>

<style>
  .mobile-top-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: calc(56px + env(safe-area-inset-top, 0px));
    padding: env(safe-area-inset-top, 0px) 8px 0;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border-color);
    flex-shrink: 0;
    z-index: 30;
  }

  .bar-left,
  .bar-right {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
  }

  .bar-center {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 0 4px;
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .bar-title {
    margin: 0;
    font-size: var(--text-md);
    font-weight: 700;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dirty-dot {
    color: var(--accent-primary);
    font-size: 10px;
    flex-shrink: 0;
  }

  .bar-subtitle {
    font-size: var(--text-2xs);
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }
</style>
