import { host } from '#lib/platform/host/index.ts';
import {
  clearCustomCoverImage,
  saveAppSettings,
  setCustomCoverImage,
} from '#lib/stores/appSettings.svelte.ts';
import { showToast } from '#lib/stores/toast.svelte.ts';
import { writeErrorLog } from '#lib/utils/errorLog.ts';
import type { SettingsFormState } from '#lib/features/settings/controller.ts';
import { getNormalizedAgentMaxSteps, getNormalizedSettingsTemperature, parsePackageIncludePatternsText, validateSettingsForm } from '#lib/features/settings/controller.ts';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export async function pickCoverImageFlow(input: {
  t: Translate;
}) {
  const selected = await host.dialogs.open({
    multiple: false,
    filters: [{ name: 'JPEG', extensions: ['jpg', 'jpeg'] }],
  });
  if (!selected || typeof selected !== 'string') {
    return false;
  }

  try {
    await setCustomCoverImage(selected);
    showToast(input.t('settings.cover_saved'), 'success');
    return true;
  } catch (error) {
    console.error('Failed to set cover image', error);
    void writeErrorLog({ source: 'settings.cover.pick', error });
    showToast(input.t('settings.cover_save_failed'), 'error');
    return false;
  }
}

export async function clearCoverImageFlow(input: {
  t: Translate;
}) {
  try {
    await clearCustomCoverImage();
    showToast(input.t('settings.cover_cleared'), 'success');
    return true;
  } catch (error) {
    console.error('Failed to clear cover image', error);
    void writeErrorLog({ source: 'settings.cover.clear', error });
    showToast(input.t('settings.cover_save_failed'), 'error');
    return false;
  }
}

export async function saveSettingsFlow(input: {
  form: SettingsFormState;
  t: Translate;
}) {
  const validationError = validateSettingsForm(input.form);
  if (validationError === 'image-size') {
    showToast(input.t('settings.card_image_max_size_invalid'), 'error');
    return false;
  }
  if (validationError === 'snippets') {
    showToast(input.t('settings.snippets_invalid'), 'error');
    return false;
  }
  if (validationError === 'font-size') {
    showToast(input.t('settings.script_editor_font_size_invalid'), 'error');
    return false;
  }
  if (validationError === 'shortcut-conflict') {
    showToast(input.t('settings.shortcuts_conflict_toast'), 'error');
    return false;
  }

  try {
    await saveAppSettings({
      apiBaseUrl: input.form.apiBaseUrl,
      model: input.form.model,
      temperature: getNormalizedSettingsTemperature(input.form.temperature),
      agentMaxSteps: getNormalizedAgentMaxSteps(input.form.agentMaxSteps),
      ygoproPath: input.form.ygoproPath,
      scriptDirectory: input.form.scriptDirectory,
      scriptTemplate: input.form.scriptTemplate,
      useExternalScriptEditor: input.form.useExternalScriptEditor,
      saveScriptImageToLocal: input.form.saveScriptImageToLocal,
      autoCompleteFunctionParameters: input.form.autoCompleteFunctionParameters,
      scriptEditorFontSize: input.form.scriptEditorFontSize,
      cardImageMaxSizeKb: input.form.cardImageMaxSizeKb,
      copyImageOnSaveAs: input.form.copyImageOnSaveAs,
      copyScriptOnSaveAs: input.form.copyScriptOnSaveAs,
      scriptSnippets: input.form.scriptSnippets,
      packageIncludePatterns: parsePackageIncludePatternsText(input.form.packageIncludePatternsText),
      shortcutBindings: input.form.shortcutBindings,
      secretKey: input.form.secretKey,
    });
    input.form.secretKey = '';
    showToast(input.t('settings.save_success'), 'success');
    return true;
  } catch (error) {
    console.error('Failed to save settings', error);
    void writeErrorLog({ source: 'settings.save', error });
    showToast(input.t('settings.save_failed'), 'error');
    return false;
  }
}

export async function openErrorLogFlow(input: {
  errorLogPath: string;
  t: Translate;
}) {
  if (!input.errorLogPath) {
    return false;
  }

  try {
    if (host.kind === 'web') return false;
    const { openInSystemEditor } = await import('#lib/native/scriptApi.ts');
    await openInSystemEditor(input.errorLogPath);
    return true;
  } catch (error) {
    console.error('Failed to open error log', error);
    void writeErrorLog({
      source: 'settings.error-log.open',
      error,
      extra: { path: input.errorLogPath },
    });
    showToast(input.t('settings.error_log_open_failed'), 'error');
    return false;
  }
}
