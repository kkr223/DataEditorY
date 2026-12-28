<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { _ } from 'svelte-i18n';
  import {
    clearWorkspaceLifecycleMetadata,
    clearWorkspaceSaveHandler,
    setWorkspaceLifecycleMetadata,
    setWorkspaceSaveHandler,
  } from '#lib/application/workspace/lifecycle.ts';
  import {
    createSettingsFormState,
    hydrateSettingsForm,
    isSettingsFormDirty,
  } from '#lib/features/settings/controller.ts';
  import {
    clearCoverImageFlow,
    openErrorLogFlow,
    pickCoverImageFlow,
    saveSettingsFlow,
  } from '#lib/features/settings/useCases.ts';
  import SettingsCoverAndLog from '#lib/features/settings/components/SettingsCoverAndLog.svelte';
  import SettingsCardSaveCard from '#lib/features/settings/components/SettingsCardSaveCard.svelte';
  import SettingsHeader from '#lib/features/settings/components/SettingsHeader.svelte';
  import SettingsCardImageCard from '#lib/features/settings/components/SettingsCardImageCard.svelte';
  import { documentRuntime } from '#lib/platform/appRuntime.ts';
  import SettingsPackageCard from '#lib/features/settings/components/SettingsPackageCard.svelte';
  import SettingsShortcutsCard from '#lib/features/settings/components/SettingsShortcutsCard.svelte';
  import SettingsTemplateCard from '#lib/features/settings/components/SettingsTemplateCard.svelte';
  import SettingsSnippetsCard from '#lib/features/settings/components/SettingsSnippetsCard.svelte';
  import SettingsSections from '#lib/platform/components/SettingsSections.svelte';
  import type { SettingsWorkbenchContext } from '#lib/modules/settings/workbench/context.ts';
  import { appSettingsState, loadAppSettings } from '#lib/stores/appSettings.svelte.ts';
  import { showToast } from '#lib/stores/toast.svelte.ts';
  import { SETTINGS_WORKSPACE_ID } from '#lib/core/workspace/store.svelte.ts';

  const form = $state(createSettingsFormState());
  let isHydrated = $state(false);
  let loadFailed = $state(false);
  let activeTab = $state<'general' | 'snippets' | 'shortcuts' | 'ai'>('general');
  const hasLuaModule = documentRuntime.registry.modules.has('lua');
  const hasAiModule = documentRuntime.registry.modules.has('ai');
  const hasCardImageModule = documentRuntime.registry.modules.has('card-image');
  const settingsWorkbenchContext = $derived.by((): SettingsWorkbenchContext => ({
    form,
    t: (key, options) => $_(key, options as never),
  }));

  async function handlePickCover() {
    await pickCoverImageFlow({ t: $_ });
  }

  async function handleClearCover() {
    await clearCoverImageFlow({ t: $_ });
  }

  async function handleSaveSettings() {
    if (!appSettingsState.loaded || loadFailed) {
      showToast($_('settings.load_failed'), 'error');
      return false;
    }
    return saveSettingsFlow({ form, t: $_ });
  }

  async function handleOpenErrorLog() {
    await openErrorLogFlow({
      errorLogPath: appSettingsState.values.errorLogPath,
      t: $_,
    });
  }

  onMount(() => {
    void loadAppSettings().catch((error) => {
      console.error('Failed to load settings', error);
      loadFailed = true;
      showToast($_('settings.load_failed'), 'error');
    });
  });

  $effect(() => {
    if (appSettingsState.loading || !appSettingsState.loaded) {
      return;
    }
    const values = appSettingsState.values;
    untrack(() => {
      // Do not overwrite fields the user is editing when settings are reapplied
      // (for example after changing the cover image).
      if (isHydrated && isSettingsFormDirty(form, values)) {
        return;
      }

      const nextState = hydrateSettingsForm(form, values, { isHydrated });
      isHydrated = nextState.isHydrated;
    });
  });

  $effect(() => {
    setWorkspaceSaveHandler(SETTINGS_WORKSPACE_ID, handleSaveSettings);

    return () => {
      clearWorkspaceSaveHandler(SETTINGS_WORKSPACE_ID);
    };
  });

  $effect(() => {
    const dirty = isHydrated && isSettingsFormDirty(form, appSettingsState.values);

    setWorkspaceLifecycleMetadata(SETTINGS_WORKSPACE_ID, {
      dirty,
      savePolicy: 'manual',
      closeGuard: dirty ? 'confirm-dirty' : 'none',
    });
  });

  onDestroy(() => {
    clearWorkspaceLifecycleMetadata(SETTINGS_WORKSPACE_ID);
    clearWorkspaceSaveHandler(SETTINGS_WORKSPACE_ID);
  });
</script>

<section class="sp">
  <SettingsHeader
    title={$_('settings.title')}
    saveLabel={$_('settings.save')}
    savingLabel={$_('settings.saving')}
    saving={appSettingsState.saving}
    disabled={!appSettingsState.loaded || loadFailed}
    onSave={handleSaveSettings}
  />

  <div class="sp-tabs">
    <button
      type="button"
      class="sp-tab"
      class:active={activeTab === 'general'}
      onclick={() => { activeTab = 'general'; }}
    >{$_('settings.tab_general')}</button>
    {#if hasLuaModule}
    <button type="button" class="sp-tab" class:active={activeTab === 'snippets'}
      onclick={() => { activeTab = 'snippets'; }}>{$_('settings.tab_snippets')}</button>
    {/if}
    <button
      type="button"
      class="sp-tab"
      class:active={activeTab === 'shortcuts'}
      onclick={() => { activeTab = 'shortcuts'; }}
    >{$_('settings.tab_shortcuts')}</button>
    {#if hasAiModule}
    <button
      type="button"
      class="sp-tab"
      class:active={activeTab === 'ai'}
      onclick={() => { activeTab = 'ai'; }}
    >{$_('settings.tab_ai')}</button>
    {/if}
  </div>

  <div class="sp-body">
    {#if activeTab === 'general'}
      <SettingsCoverAndLog
        coverImageSrc={appSettingsState.coverImageSrc}
        coverTitle={$_('settings.cover_title')}
        coverDescription={$_('settings.cover_description')}
        coverPickLabel={$_('settings.cover_pick')}
        coverResetLabel={$_('settings.cover_reset')}
        errorLogTitle={$_('settings.error_log_title')}
        errorLogDescription={$_('settings.error_log_description')}
        errorLogPath={appSettingsState.values.errorLogPath}
        errorLogOpenLabel={$_('settings.error_log_open')}
        onPickCover={handlePickCover}
        onClearCover={handleClearCover}
        onOpenErrorLog={handleOpenErrorLog}
      />

      <SettingsCardSaveCard
        title={$_('settings.save_as_card_title')}
        description={$_('settings.save_as_card_description')}
        copyImageLabel={$_('settings.copy_image_on_save_as')}
        copyImageHint={$_('settings.copy_image_on_save_as_hint')}
        copyScriptLabel={$_('settings.copy_script_on_save_as')}
        copyScriptHint={$_('settings.copy_script_on_save_as_hint')}
        copyImageOnSaveAs={form.copyImageOnSaveAs}
        copyScriptOnSaveAs={form.copyScriptOnSaveAs}
        onCopyImageChange={(value) => { form.copyImageOnSaveAs = value; }}
        onCopyScriptChange={(value) => { form.copyScriptOnSaveAs = value; }}
      />

      {#if hasLuaModule}
      <SettingsTemplateCard
        title={$_('settings.script_template_title')}
        description={$_('settings.script_template_description')}
        templateHelp={$_('settings.script_template_description')}
        externalEditorLabel={$_('settings.use_external_script_editor')}
        externalEditorHint={$_('settings.use_external_script_editor_hint')}
        saveScriptImageToLocalLabel={$_('settings.save_script_image_to_local')}
        saveScriptImageToLocalHint={$_('settings.save_script_image_to_local_hint')}
        autoCompleteFunctionParametersLabel={$_('settings.auto_complete_function_parameters')}
        autoCompleteFunctionParametersHint={$_('settings.auto_complete_function_parameters_hint')}
        fontSizeLabel={$_('settings.script_editor_font_size')}
        fontSizeHint={$_('settings.script_editor_font_size_hint')}
        scriptEditorFontSize={form.scriptEditorFontSize}
        onFontSizeChange={(value) => { form.scriptEditorFontSize = value; }}
        scriptDirectoryLabel={$_('settings.script_directory')}
        scriptDirectoryHint={$_('settings.script_directory_hint')}
        scriptDirectory={form.scriptDirectory}
        scriptTemplate={form.scriptTemplate}
        onScriptDirectoryInput={(value) => {
          form.scriptDirectory = value;
        }}
        onScriptTemplateInput={(value) => {
          form.scriptTemplate = value;
        }}
        useExternalScriptEditor={form.useExternalScriptEditor}
        onExternalEditorChange={(value) => {
          form.useExternalScriptEditor = value;
        }}
        saveScriptImageToLocal={form.saveScriptImageToLocal}
        onSaveScriptImageToLocalChange={(value) => {
          form.saveScriptImageToLocal = value;
        }}
        autoCompleteFunctionParameters={form.autoCompleteFunctionParameters}
        onAutoCompleteFunctionParametersChange={(value) => {
          form.autoCompleteFunctionParameters = value;
        }}
      />
      {/if}

      {#if hasCardImageModule}
        <SettingsCardImageCard bind:maxSizeKb={form.cardImageMaxSizeKb} />
      {/if}

      <SettingsPackageCard
        title={$_('settings.package_include_title')}
        description={$_('settings.package_include_description')}
        hint={$_('settings.package_include_hint')}
        templateHelp={$_('settings.package_include_template_help')}
        patternsText={form.packageIncludePatternsText}
        onPatternsInput={(value) => {
          form.packageIncludePatternsText = value;
        }}
      />
    {:else if activeTab === 'snippets' && hasLuaModule}
      <SettingsSnippetsCard value={form.scriptSnippets} onChange={(value) => { form.scriptSnippets = value; }} />
    {:else if activeTab === 'shortcuts'}
      <SettingsShortcutsCard
        title={$_('settings.shortcuts_title')}
        description={$_('settings.shortcuts_description')}
        recordLabel={$_('settings.shortcuts_record')}
        recordingLabel={$_('settings.shortcuts_recording')}
        resetLabel={$_('settings.shortcuts_reset')}
        resetAllLabel={$_('settings.shortcuts_reset_all')}
        defaultLabel={$_('settings.shortcuts_default')}
        conflictLabel={$_('settings.shortcuts_conflict')}
        pressHint={$_('settings.shortcuts_hint')}
        shortcutBindings={form.shortcutBindings}
        onShortcutBindingsChange={(bindings) => {
          form.shortcutBindings = bindings;
        }}
      />
    {:else if activeTab === 'ai' && hasAiModule}
      <SettingsSections context={settingsWorkbenchContext} />
    {/if}
  </div>
</section>

<style>
  .sp {
    height: 100%;
    overflow: auto;
    padding: 14px 18px 22px;
    display: flex;
    flex-direction: column;
    gap: 0;
    background:
      radial-gradient(ellipse 55% 45% at 85% 0%, rgba(34, 197, 94, 0.07), transparent),
      radial-gradient(ellipse 45% 55% at 0% 8%, rgba(99, 102, 241, 0.07), transparent),
      var(--bg-base);
  }

  .sp-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .sp-tabs {
    display: flex;
    gap: 4px;
    padding: 0 0 10px;
    border-bottom: 1px solid var(--border-color);
    flex-shrink: 0;
  }

  .sp-tab {
    padding: 6px 16px;
    border: 1px solid transparent;
    border-radius: var(--control-radius, 6px) var(--control-radius, 6px) 0 0;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    font: inherit;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .sp-tab:hover {
    background: var(--bg-surface-hover);
    color: var(--text-primary);
  }

  .sp-tab.active {
    color: var(--text-primary);
    background: var(--bg-surface);
    border-color: var(--border-color);
    border-bottom-color: var(--bg-base);
    margin-bottom: -1px;
  }
</style>
