<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<footer class="bottom-action-bar">
  {@render children()}
</footer>

<style>
  .bottom-action-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: calc(56px + max(env(safe-area-inset-bottom, 0px), var(--keyboard-inset, 0px)));
    padding: 6px 12px calc(6px + max(env(safe-area-inset-bottom, 0px), var(--keyboard-inset, 0px)));
    background: var(--bg-surface);
    border-top: 1px solid var(--border-color);
    flex-shrink: 0;
    z-index: 30;
  }
</style>
