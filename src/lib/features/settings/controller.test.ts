import { describe, expect, test } from 'bun:test';
import {
  createSettingsFormState,
  getNormalizedAgentMaxSteps,
  getNormalizedSettingsTemperature,
  hydrateSettingsForm,
  isSettingsFormDirty,
  shouldAutoConnectSettings,
  validateSettingsForm,
} from '#lib/features/settings/controller.ts';
import { createDefaultShortcutBindingMap } from '#lib/features/shortcuts/registry.ts';

const DEFAULT_SHORTCUT_BINDINGS = createDefaultShortcutBindingMap();

describe('settings controller helpers', () => {
  test('hydrates custom snippets and validates edits without changing the saved configuration', () => {
    const form = createSettingsFormState();
    const values = {
      ...form, packageIncludePatterns: [], hasSecretKey: false, coverImagePath: null, errorLogPath: '',
      scriptSnippets: '{"mine":{"prefix":"#mine","body":"-- mine","description":"My hint"}}',
    };
    hydrateSettingsForm(form, values, { isHydrated: false });
    expect(form.scriptSnippets).toBe(values.scriptSnippets);
    expect(isSettingsFormDirty(form, values)).toBe(false);
    form.scriptSnippets = '{}';
    expect(isSettingsFormDirty(form, values)).toBe(true);
    expect(validateSettingsForm(form)).toBeNull();
    expect(values.scriptSnippets).toContain('#mine');
    form.scriptSnippets = 'broken';
    expect(validateSettingsForm(form)).toBe('snippets');
  });

  test('rejects empty, fractional and out-of-range editor font sizes', () => {
    const form = createSettingsFormState();
    for (const size of [Number.NaN, 7, 33, 14.5]) {
      form.scriptEditorFontSize = size;
      expect(validateSettingsForm(form)).toBe('font-size');
    }
    form.scriptEditorFontSize = 20;
    expect(validateSettingsForm(form)).toBeNull();
  });

  test('normalizes temperature into the supported range', () => {
    expect(getNormalizedSettingsTemperature(Number.NaN)).toBe(1);
    expect(getNormalizedSettingsTemperature(-1)).toBe(0);
    expect(getNormalizedSettingsTemperature(3)).toBe(2);
  });

  test('tracks a changed editor font preference and hydrates the saved default', () => {
    const form = createSettingsFormState();
    const values = { ...form, packageIncludePatterns: [], hasSecretKey: false, coverImagePath: null, errorLogPath: '' };
    expect(isSettingsFormDirty(form, values)).toBe(false);
    form.scriptEditorFontSize = 22;
    expect(isSettingsFormDirty(form, values)).toBe(true);
    values.scriptEditorFontSize = 22;
    hydrateSettingsForm(form, values, { isHydrated: true });
    expect(form.scriptEditorFontSize).toBe(22);
    expect(isSettingsFormDirty(form, values)).toBe(false);
  });

  test('normalizes long-task rounds into the supported range', () => {
    expect(getNormalizedAgentMaxSteps(Number.NaN)).toBe(100);
    expect(getNormalizedAgentMaxSteps(0)).toBe(1);
    expect(getNormalizedAgentMaxSteps(42.6)).toBe(43);
    expect(getNormalizedAgentMaxSteps(500)).toBe(200);
  });

  test('hydrates the form from persisted settings and clears secret on first hydration', () => {
    const form = createSettingsFormState();
    form.secretKey = 'temporary-secret';

    const result = hydrateSettingsForm(
      form,
      {
        apiBaseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4.1-mini',
        temperature: 1.4,
        agentMaxSteps: 140,
        ygoproPath: 'D:/ygopro',
        scriptDirectory: 'D:/YGO/script',
        scriptTemplate: '-- template',
        useExternalScriptEditor: true,
        saveScriptImageToLocal: true,
        autoCompleteFunctionParameters: false,
        scriptEditorFontSize: 18,
        packageIncludePatterns: ['pics/{code}.jpg', 'script/c{code}.lua'],
        shortcutBindings: DEFAULT_SHORTCUT_BINDINGS,
        hasSecretKey: true,
        coverImagePath: null,
        errorLogPath: 'D:/logs/error.log',
      },
      { isHydrated: false },
    );

    expect(form.apiBaseUrl).toBe('https://api.openai.com/v1');
    expect(form.model).toBe('gpt-4.1-mini');
    expect(form.temperature).toBe(1.4);
    expect(form.agentMaxSteps).toBe(140);
    expect(form.ygoproPath).toBe('D:/ygopro');
    expect(form.scriptDirectory).toBe('D:/YGO/script');
    expect(form.scriptTemplate).toBe('-- template');
    expect(form.useExternalScriptEditor).toBe(true);
    expect(form.saveScriptImageToLocal).toBe(true);
    expect(form.autoCompleteFunctionParameters).toBe(false);
    expect(form.scriptEditorFontSize).toBe(18);
    expect(form.packageIncludePatternsText).toBe('pics/{code}.jpg\nscript/c{code}.lua');
    expect(form.secretKey).toBe('');
    expect(result.isHydrated).toBe(true);
  });

  test('keeps the current secret field after the first hydration', () => {
    const form = createSettingsFormState();
    form.secretKey = 'draft-secret';

    hydrateSettingsForm(
      form,
      {
        apiBaseUrl: 'https://api.example.com/v1',
        model: 'custom-model',
        temperature: 0.5,
        agentMaxSteps: 100,
        ygoproPath: '',
        scriptDirectory: '',
        scriptTemplate: '-- updated',
        useExternalScriptEditor: false,
        saveScriptImageToLocal: false,
        autoCompleteFunctionParameters: true,
      scriptEditorFontSize: 14,
        packageIncludePatterns: ['pics/{code}.jpg'],
        shortcutBindings: DEFAULT_SHORTCUT_BINDINGS,
        hasSecretKey: true,
        coverImagePath: null,
        errorLogPath: '',
      },
      { isHydrated: true },
    );

    expect(form.secretKey).toBe('draft-secret');
  });

  test('detects unsaved settings form changes from persisted values', () => {
    const form = createSettingsFormState();
    form.apiBaseUrl = 'https://api.openai.com/v1';
    form.model = 'gpt-4o-mini';
    form.temperature = 1;
    form.scriptDirectory = '';
    form.scriptTemplate = '-- template';
    form.packageIncludePatternsText = 'pics/{code}.jpg';

    expect(isSettingsFormDirty(form, {
      apiBaseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      temperature: 1,
      agentMaxSteps: 100,
      ygoproPath: '',
      scriptDirectory: '',
      scriptTemplate: '-- template',
      useExternalScriptEditor: false,
      saveScriptImageToLocal: false,
      autoCompleteFunctionParameters: true,
      scriptEditorFontSize: 14,
      packageIncludePatterns: ['pics/{code}.jpg'],
      shortcutBindings: DEFAULT_SHORTCUT_BINDINGS,
      hasSecretKey: false,
      coverImagePath: null,
      errorLogPath: '',
    })).toBe(false);

    form.autoCompleteFunctionParameters = false;
    expect(isSettingsFormDirty(form, {
      apiBaseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      temperature: 1,
      agentMaxSteps: 100,
      ygoproPath: '',
      scriptDirectory: '',
      scriptTemplate: '-- template',
      useExternalScriptEditor: false,
      saveScriptImageToLocal: false,
      autoCompleteFunctionParameters: true,
      scriptEditorFontSize: 14,
      packageIncludePatterns: ['pics/{code}.jpg'],
      shortcutBindings: DEFAULT_SHORTCUT_BINDINGS,
      hasSecretKey: false,
      coverImagePath: null,
      errorLogPath: '',
    })).toBe(true);
    form.autoCompleteFunctionParameters = true;

    form.agentMaxSteps = 150;
    expect(isSettingsFormDirty(form, {
      apiBaseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      temperature: 1,
      agentMaxSteps: 100,
      ygoproPath: '',
      scriptDirectory: '',
      scriptTemplate: '-- template',
      useExternalScriptEditor: false,
      saveScriptImageToLocal: false,
      autoCompleteFunctionParameters: true,
      scriptEditorFontSize: 14,
      packageIncludePatterns: ['pics/{code}.jpg'],
      shortcutBindings: DEFAULT_SHORTCUT_BINDINGS,
      hasSecretKey: false,
      coverImagePath: null,
      errorLogPath: '',
    })).toBe(true);
    form.agentMaxSteps = 100;

    form.packageIncludePatternsText = 'pics/{code}.jpg\nscript/c{code}.lua';
    expect(isSettingsFormDirty(form, {
      apiBaseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      temperature: 1,
      agentMaxSteps: 100,
      ygoproPath: '',
      scriptDirectory: '',
      scriptTemplate: '-- template',
      useExternalScriptEditor: false,
      saveScriptImageToLocal: false,
      autoCompleteFunctionParameters: true,
      scriptEditorFontSize: 14,
      packageIncludePatterns: ['pics/{code}.jpg'],
      shortcutBindings: DEFAULT_SHORTCUT_BINDINGS,
      hasSecretKey: false,
      coverImagePath: null,
      errorLogPath: '',
    })).toBe(true);

    form.packageIncludePatternsText = 'pics/{code}.jpg';
    form.scriptDirectory = 'D:/YGO/script';
    expect(isSettingsFormDirty(form, {
      apiBaseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      temperature: 1,
      agentMaxSteps: 100,
      ygoproPath: '',
      scriptDirectory: '',
      scriptTemplate: '-- template',
      useExternalScriptEditor: false,
      saveScriptImageToLocal: false,
      autoCompleteFunctionParameters: true,
      scriptEditorFontSize: 14,
      packageIncludePatterns: ['pics/{code}.jpg'],
      shortcutBindings: DEFAULT_SHORTCUT_BINDINGS,
      hasSecretKey: false,
      coverImagePath: null,
      errorLogPath: '',
    })).toBe(true);

    form.scriptDirectory = '';
    form.secretKey = 'unsaved-secret';
    expect(isSettingsFormDirty(form, {
      apiBaseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      temperature: 1,
      agentMaxSteps: 100,
      ygoproPath: '',
      scriptDirectory: '',
      scriptTemplate: '-- template',
      useExternalScriptEditor: false,
      saveScriptImageToLocal: false,
      autoCompleteFunctionParameters: true,
      scriptEditorFontSize: 14,
      packageIncludePatterns: ['pics/{code}.jpg'],
      shortcutBindings: DEFAULT_SHORTCUT_BINDINGS,
      hasSecretKey: true,
      coverImagePath: null,
      errorLogPath: '',
    })).toBe(true);
  });

  test('only auto-connects when the lifecycle guards are satisfied', () => {
    expect(shouldAutoConnectSettings({
      hasAiCapability: true,
      triedAutoConnect: false,
      loading: false,
      loaded: true,
      apiBaseUrl: 'http://127.0.0.1:2048/v1',
    })).toBe(true);
    expect(
      shouldAutoConnectSettings({
        hasAiCapability: true,
        triedAutoConnect: false,
        loading: false,
        loaded: true,
        apiBaseUrl: 'https://api.openai.com/v1',
      }),
    ).toBe(true);

    expect(
      shouldAutoConnectSettings({
        hasAiCapability: true,
        triedAutoConnect: true,
        loading: false,
        loaded: true,
        apiBaseUrl: 'https://api.openai.com/v1',
      }),
    ).toBe(false);

    expect(
      shouldAutoConnectSettings({
        hasAiCapability: false,
        triedAutoConnect: false,
        loading: false,
        loaded: true,
        apiBaseUrl: 'https://api.openai.com/v1',
      }),
    ).toBe(false);
  });
});


test('card image export size setting defaults to zero, hydrates and tracks edits', () => {
  const form = createSettingsFormState();
  const values = { ...form, packageIncludePatterns: [], hasSecretKey: false, coverImagePath: null, errorLogPath: '' };
  expect(form.cardImageMaxSizeKb).toBe(0);
  form.cardImageMaxSizeKb = 200;
  expect(isSettingsFormDirty(form, values)).toBe(true);
  values.cardImageMaxSizeKb = 200;
  hydrateSettingsForm(form, values, { isHydrated: true });
  expect(form.cardImageMaxSizeKb).toBe(200);
  expect(isSettingsFormDirty(form, values)).toBe(false);
  for (const invalid of [-1, 0.5, NaN, 4294967296]) {
    form.cardImageMaxSizeKb = invalid;
    expect(validateSettingsForm(form)).toBe('image-size');
  }
  form.cardImageMaxSizeKb = 0;
  expect(validateSettingsForm(form)).toBeNull();
});

test('hydrateSettingsForm preserves shortcutBindings reference when bindings are unchanged', () => {
  const form = createSettingsFormState();
  const values = { ...form, packageIncludePatterns: [], hasSecretKey: false, coverImagePath: null, errorLogPath: '' };
  hydrateSettingsForm(form, values, { isHydrated: false });
  const initialBindingsRef = form.shortcutBindings;
  hydrateSettingsForm(form, values, { isHydrated: true });
  expect(form.shortcutBindings).toBe(initialBindingsRef);
});
