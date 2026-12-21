<script lang="ts">
  import { _ } from 'svelte-i18n';
  import MobileTopBar from './MobileTopBar.svelte';

  let {
    selectedCount,
    allPageSelected = false,
    onExit,
    onToggleSelectPage,
  }: {
    selectedCount: number;
    allPageSelected?: boolean;
    onExit: () => void;
    onToggleSelectPage: () => void;
  } = $props();
</script>

<MobileTopBar title={$_('mobile.selected_cards', { values: { count: String(selectedCount) } })}>
  {#snippet left()}
    <button type="button" class="icon-btn" onclick={onExit} aria-label={$_('mobile.close')}>
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
    </button>
  {/snippet}

  {#snippet right()}
    <button type="button" class="text-btn" onclick={onToggleSelectPage}>
      {allPageSelected ? $_('mobile.clear_selection') : $_('mobile.select_page')}
    </button>
  {/snippet}
</MobileTopBar>

<style>
  .icon-btn {
    width: 44px;
    height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--control-radius);
    color: var(--text-primary);
  }

  .text-btn {
    min-height: 44px;
    padding: 0 12px;
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--accent-primary);
  }
</style>
