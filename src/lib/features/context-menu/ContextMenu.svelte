<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { closeContextMenu, contextMenuState, runMenuItem } from './menu.svelte';
  import { layoutState } from '#lib/stores/layoutMode.svelte.ts';
  import ActionSheet from '#lib/features/mobile/components/ActionSheet.svelte';

  let host = $state<HTMLDivElement>();
  let x = $state(0);
  let y = $state(0);
  const token = $derived(contextMenuState.current?.token);
  const useActionSheet = $derived(layoutState.mode === 'mobile' || layoutState.coarsePointer);

  $effect(() => {
    if (!token || useActionSheet) return;
    const menu = untrack(() => contextMenuState.current);
    if (!menu) return;
    x = menu.x;
    y = menu.y;
    void tick().then(() => {
      if (contextMenuState.current?.token !== menu.token || !host) return;
      const bounds = host.getBoundingClientRect();
      x = Math.max(6, Math.min(menu.x, window.innerWidth - bounds.width - 6));
      y = Math.max(6, Math.min(menu.y, window.innerHeight - bounds.height - 6));
      host.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    });
  });

  function keydown(event: KeyboardEvent) {
    if (!contextMenuState.current || useActionSheet) return;
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      closeContextMenu(true);
      return;
    }
    const buttons = [...(host?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    if (!buttons.length) return;
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? (index + 1) % buttons.length
      : event.key === 'ArrowUp' ? (index - 1 + buttons.length) % buttons.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    buttons[next].focus();
  }

  function outside(event: PointerEvent) {
    if (useActionSheet) return;
    if (contextMenuState.current && !host?.contains(event.target as Node)) closeContextMenu();
  }

  function handleWindowResize() {
    // Soft keyboard open/close triggers resize on mobile; only close on desktop.
    if (layoutState.mode !== 'mobile') closeContextMenu();
  }
</script>

<svelte:window
  onpointerdown={outside}
  onresize={handleWindowResize}
  onorientationchange={() => closeContextMenu()}
  onblur={() => closeContextMenu()}
/>

{#if contextMenuState.current}
  {#if useActionSheet}
    <ActionSheet
      open={true}
      title={contextMenuState.current.title ?? ''}
      items={contextMenuState.current.items}
      onSelect={(item) => void runMenuItem(item)}
      onClose={() => closeContextMenu(true)}
    />
  {:else}
    <div class="context-menu" bind:this={host} role="menu" tabindex="-1"
      style:left={`${x}px`} style:top={`${y}px`} onkeydown={keydown}
      oncontextmenu={(event) => event.preventDefault()}>
      {#each contextMenuState.current.items as item, index (item?.id ?? `separator-${index}`)}
        {#if item}
          <button type="button" role="menuitem" disabled={item.disabled} class:danger={item.danger}
            onclick={() => void runMenuItem(item)}>
            <span>{item.label}</span>{#if item.shortcut}<kbd>{item.shortcut}</kbd>{/if}
          </button>
        {:else}
          <div class="separator" role="separator"></div>
        {/if}
      {/each}
    </div>
  {/if}
{/if}

<style>
  .context-menu { position: fixed; z-index: 10000; min-width: 218px; max-width: calc(100vw - 12px); max-height: calc(100vh - 12px); overflow-y: auto; padding: 5px; border: 1px solid var(--border-color); border-radius: var(--control-radius-soft); background: var(--bg-elevated); box-shadow: var(--shadow-popover); }
  .context-menu:focus { outline: none; }
  button { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 7px 10px; border-radius: var(--control-radius); font-size: var(--text-sm); text-align: left; color: var(--text-primary); }
  button:hover:not(:disabled), button:focus-visible:not(:disabled) { background: var(--bg-surface-hover); outline: none; }
  button:disabled { color: var(--text-disabled); cursor: default; }
  button.danger:not(:disabled) { color: var(--state-danger-fg); }
  button.danger:hover:not(:disabled), button.danger:focus-visible:not(:disabled) { background: var(--danger-soft-bg); }
  kbd { font-family: var(--font-family); font-size: var(--text-2xs); color: var(--text-secondary); }
  .separator { height: 1px; margin: 4px 6px; background: var(--border-color); }
</style>
