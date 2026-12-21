<script lang="ts">
  import { _, locale } from 'svelte-i18n';
  import type { RecentCdbEntry } from '#lib/stores/db.ts';
  import { openMenu } from '#lib/features/context-menu/menu.svelte.ts';
  import MobileTopBar from '../components/MobileTopBar.svelte';

  let {
    theme = 'dark',
    recentEntries = [],
    onOpen,
    onCreate,
    onOpenRecent,
    onRemoveRecent,
    onOpenSettings,
    onToggleTheme,
    onToggleLanguage,
  }: {
    theme?: 'dark' | 'light';
    recentEntries?: RecentCdbEntry[];
    onOpen: () => void | Promise<void>;
    onCreate: () => void | Promise<void>;
    onOpenRecent: (path: string) => void | Promise<void>;
    onRemoveRecent: (path: string) => void;
    onOpenSettings: () => void;
    onToggleTheme: () => void;
    onToggleLanguage: () => void;
  } = $props();

  const currentLangLabel = $derived(($locale ?? '').startsWith('zh') ? '中' : 'EN');

  function openRecentMenu(event: MouseEvent, entry: RecentCdbEntry) {
    event.stopPropagation();
    openMenu(
      { kind: 'element', element: event.currentTarget as HTMLElement },
      [
        { id: 'open', label: $_('nav.open'), action: () => onOpenRecent(entry.path) },
        { id: 'remove', label: $_('nav.open_recent_remove'), danger: true, action: () => onRemoveRecent(entry.path) },
      ],
      entry.name,
    );
  }
</script>

<div class="home-view">
  <MobileTopBar title="DataEditorY">
    {#snippet right()}
      <button type="button" class="icon-btn" onclick={onToggleTheme} aria-label={$_('nav.theme_toggle')}>
        {#if theme === 'dark'}
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>
        {:else}
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
        {/if}
      </button>
      <button type="button" class="lang-btn" onclick={onToggleLanguage}>
        {currentLangLabel}
      </button>
    {/snippet}
  </MobileTopBar>

  <div class="home-body">
    <div class="primary-actions">
      <button type="button" class="hero-btn hero-open" onclick={() => void onOpen()}>
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
        <span>{$_('mobile.open_cdb')}</span>
      </button>
      <button type="button" class="hero-btn hero-create" onclick={() => void onCreate()}>
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
        <span>{$_('mobile.create_cdb')}</span>
      </button>
    </div>

    <section class="recent-section">
      <h2>{$_('nav.open_recent')}</h2>
      {#if recentEntries.length === 0}
        <p class="empty-hint">{$_('mobile.recent_empty')}</p>
      {:else}
        <div class="recent-list">
          {#each recentEntries as entry (entry.path)}
            <div class="recent-row">
              <button type="button" class="recent-main" onclick={() => void onOpenRecent(entry.path)}>
                <span class="recent-name">{entry.name}</span>
                {#if entry.path !== entry.name}
                  <span class="recent-meta">{entry.path}</span>
                {/if}
              </button>
              <button
                type="button"
                class="recent-more"
                aria-label={$_('mobile.more')}
                onclick={(event) => openRecentMenu(event, entry)}
              >
                ⋯
              </button>
            </div>
          {/each}
        </div>
      {/if}
    </section>

    <button type="button" class="settings-entry" onclick={onOpenSettings}>
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
      <span>{$_('nav.settings')}</span>
    </button>
  </div>
</div>

<style>
  .home-view {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--bg-base);
  }

  .icon-btn,
  .lang-btn {
    min-width: 44px;
    height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--control-radius);
    color: var(--text-primary);
    font-weight: 700;
    font-size: var(--text-sm);
  }

  .home-body {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .primary-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .hero-btn {
    height: 96px;
    border-radius: var(--radius-card);
    border: 1px solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-primary);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: var(--text-base);
    font-weight: 700;
  }

  .hero-open {
    border-color: var(--accent-soft-border);
    background: var(--accent-soft-bg);
  }

  .recent-section {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .recent-section h2 {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--text-secondary);
    font-weight: 600;
  }

  .empty-hint {
    color: var(--text-secondary);
    font-size: var(--text-sm);
    padding: 16px 0;
  }

  .recent-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .recent-row {
    display: flex;
    align-items: center;
    min-height: 64px;
    border-radius: var(--control-radius-soft);
    border: 1px solid var(--border-color);
    background: var(--bg-surface);
    overflow: hidden;
  }

  .recent-main {
    flex: 1;
    min-width: 0;
    min-height: 64px;
    padding: 10px 14px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    text-align: left;
  }

  .recent-name {
    font-size: var(--text-base);
    font-weight: 600;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .recent-meta {
    font-size: var(--text-xs);
    color: var(--text-secondary);
  }

  .recent-more {
    width: 48px;
    height: 64px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    color: var(--text-secondary);
  }

  .settings-entry {
    min-height: 48px;
    padding: 0 14px;
    border-radius: var(--control-radius-soft);
    border: 1px solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-primary);
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: var(--text-base);
    font-weight: 600;
  }
</style>
