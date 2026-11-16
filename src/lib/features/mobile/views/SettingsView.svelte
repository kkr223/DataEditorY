<script lang="ts">
  import { _ } from 'svelte-i18n';
  import SettingsPanel from '#lib/components/SettingsPanel.svelte';
  import MobileTopBar from '../components/MobileTopBar.svelte';

  let {
    swipeToSwitch = true,
    rowDensity = 'comfortable',
    onBack,
    onChangeSwipeToSwitch,
    onChangeRowDensity,
  }: {
    swipeToSwitch?: boolean;
    rowDensity?: 'comfortable' | 'compact';
    onBack: () => void;
    onChangeSwipeToSwitch: (value: boolean) => void;
    onChangeRowDensity: (value: 'comfortable' | 'compact') => void;
  } = $props();
</script>

<div class="settings-view">
  <MobileTopBar title={$_('nav.settings')}>
    {#snippet left()}
      <button type="button" class="icon-btn" onclick={onBack} aria-label={$_('mobile.back')}>
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
      </button>
    {/snippet}
  </MobileTopBar>

  <div class="settings-scroll">
    <section class="mobile-prefs-card">
      <h3>{$_('mobile.mobile_section')}</h3>
      <label class="pref-row">
        <span>{$_('mobile.swipe_switch')}</span>
        <input
          type="checkbox"
          checked={swipeToSwitch}
          onchange={(e) => onChangeSwipeToSwitch((e.currentTarget as HTMLInputElement).checked)}
        />
      </label>
      <div class="pref-row">
        <span>{$_('mobile.row_density')}</span>
        <select
          value={rowDensity}
          onchange={(e) => onChangeRowDensity((e.currentTarget as HTMLSelectElement).value as 'comfortable' | 'compact')}
        >
          <option value="comfortable">{$_('mobile.density_comfortable')}</option>
          <option value="compact">{$_('mobile.density_compact')}</option>
        </select>
      </div>
    </section>

    <div class="settings-panel-wrap">
      <SettingsPanel />
    </div>
  </div>
</div>

<style>
  .settings-view {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--bg-base);
  }

  .icon-btn {
    width: 44px;
    height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--control-radius);
    color: var(--text-primary);
  }

  .settings-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 12px 16px calc(24px + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    gap: 16px;
    -webkit-overflow-scrolling: touch;
  }

  .mobile-prefs-card {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: var(--radius-card);
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .mobile-prefs-card h3 {
    margin: 0;
    font-size: var(--text-md);
    font-weight: 700;
    color: var(--text-primary);
  }

  .pref-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
    font-size: var(--text-sm);
    color: var(--text-primary);
  }

  .pref-row input[type='checkbox'] {
    width: 20px;
    height: 20px;
    accent-color: var(--accent-primary);
  }

  .pref-row select {
    min-height: 40px;
    padding: 4px 10px;
    font-size: var(--text-sm);
  }

  .settings-panel-wrap :global(.settings-pane) {
    padding: 0;
    overflow: visible;
  }
</style>
