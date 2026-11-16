<script lang="ts">
  export type EditorSectionItem = {
    id: string;
    label: string;
  };

  let {
    sections,
    activeId,
    onSelect,
  }: {
    sections: EditorSectionItem[];
    activeId: string;
    onSelect: (id: string) => void;
  } = $props();
</script>

<nav class="section-nav" aria-label="Editor sections">
  {#each sections as section (section.id)}
    <button
      type="button"
      class="section-pill"
      class:active={activeId === section.id}
      aria-current={activeId === section.id ? 'true' : undefined}
      onclick={() => onSelect(section.id)}
    >
      {section.label}
    </button>
  {/each}
</nav>

<style>
  .section-nav {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 44px;
    padding: 4px 12px;
    background: var(--bg-base);
    border-bottom: 1px solid var(--border-color);
    overflow-x: auto;
    flex-shrink: 0;
    scrollbar-width: none;
  }

  .section-nav::-webkit-scrollbar {
    display: none;
  }

  .section-pill {
    flex: 0 0 auto;
    min-height: 34px;
    padding: 0 12px;
    border-radius: var(--control-radius-pill);
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--text-secondary);
    background: transparent;
  }

  .section-pill.active {
    background: var(--accent-primary);
    color: var(--text-on-accent);
  }
</style>
