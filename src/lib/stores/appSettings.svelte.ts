import { host } from '#lib/platform/host/index.ts';
import { bundledResourceUrl } from '#lib/core/bundledResources.ts';
import { normalizeShortcutBindingMap } from '#lib/features/shortcuts/registry.ts';
import { DEFAULT_AGENT_MAX_STEPS, normalizeAgentMaxSteps } from '#lib/features/ai/agentLimits.ts';
import { DEFAULT_SCRIPT_EDITOR_FONT_SIZE, normalizeScriptEditorFontSize } from '#lib/features/script-editor/fontPreferences.ts';
import { DEFAULT_SCRIPT_SNIPPETS } from '#lib/features/script-editor/snippetPreferences.ts';

export interface AppSettingsPayload {
  apiBaseUrl: string;
  model: string;
  temperature: number;
  agentMaxSteps: number;
  ygoproPath: string;
  scriptDirectory: string;
  scriptTemplate: string;
  useExternalScriptEditor: boolean;
  saveScriptImageToLocal: boolean;
  autoCompleteFunctionParameters: boolean;
  scriptEditorFontSize: number;
  cardImageMaxSizeKb?: number;
  copyImageOnSaveAs?: boolean;
  copyScriptOnSaveAs?: boolean;
  scriptSnippets?: string;
  packageIncludePatterns: string[];
  shortcutBindings: Record<string, string>;
  hasSecretKey: boolean;
  coverImagePath: string | null;
  errorLogPath: string;
}

const DEFAULT_COVER_SRC = bundledResourceUrl('cover.jpg');
const DEFAULT_API_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_SCRIPT_TEMPLATE = '-- {name}\nlocal s,id,o=GetID()\nfunction s.initial_effect(c)\n\nend\n';
const LEGACY_DEFAULT_SCRIPT_TEMPLATE = '-- {卡名}\nlocal s,id,o=GetID()\nfunction s.initial_effect(c)\n\nend\n';
const MODEL_CACHE_KEY = 'dataeditory:ai-model-cache:v1';
export const DEFAULT_PACKAGE_INCLUDE_PATTERNS = [
  'pics/{code}.jpg',
  'pics/field/{code}.jpg',
  'script/c{code}.lua',
];
const LEGACY_DEFAULT_PACKAGE_INCLUDE_PATTERNS = [
  'pics/{code}.jpg',
  'pics/field/{code}.jpg',
  'script/{code}.lua',
];

type CachedModelList = {
  models: string[];
  contextLimits: Record<string, number>;
  outputLimits: Record<string, number>;
  cachedAt: number;
};

type ModelCacheMap = Record<string, CachedModelList>;
let settingsLoadPromise: Promise<AppSettingsPayload> | null = null;

function isSamePatternList(left: string[], right: string[]) {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

function createDefaultSettings(): AppSettingsPayload {
  return {
    apiBaseUrl: '',
    model: 'gpt-4o-mini',
    temperature: 1,
    agentMaxSteps: DEFAULT_AGENT_MAX_STEPS,
    ygoproPath: '',
    scriptDirectory: '',
    scriptTemplate: DEFAULT_SCRIPT_TEMPLATE,
    useExternalScriptEditor: false,
    saveScriptImageToLocal: false,
    autoCompleteFunctionParameters: true,
    scriptEditorFontSize: DEFAULT_SCRIPT_EDITOR_FONT_SIZE,
    cardImageMaxSizeKb: 0,
    copyImageOnSaveAs: true,
    copyScriptOnSaveAs: true,
    scriptSnippets: DEFAULT_SCRIPT_SNIPPETS,
    packageIncludePatterns: [...DEFAULT_PACKAGE_INCLUDE_PATTERNS],
    shortcutBindings: normalizeShortcutBindingMap(undefined),
    hasSecretKey: false,
    coverImagePath: null,
    errorLogPath: '',
  };
}

function normalizeTemperature(value: number | null | undefined) {
  if (!Number.isFinite(value)) {
    return 1;
  }

  return Math.min(2, Math.max(0, Number(value)));
}

function normalizePackageIncludePatterns(value: string[] | null | undefined) {
  const patterns = (value ?? [])
    .map((item) => String(item ?? '').trim().replace(/\\/g, '/'))
    .filter((item) => item.length > 0);
  const uniquePatterns = Array.from(new Set(patterns));
  if (uniquePatterns.length === 0 || isSamePatternList(uniquePatterns, LEGACY_DEFAULT_PACKAGE_INCLUDE_PATTERNS)) {
    return [...DEFAULT_PACKAGE_INCLUDE_PATTERNS];
  }
  return uniquePatterns;
}

function normalizeScriptTemplate(value: string | null | undefined) {
  const template = value ?? '';
  if (!template.trim() || template === LEGACY_DEFAULT_SCRIPT_TEMPLATE) {
    return DEFAULT_SCRIPT_TEMPLATE;
  }
  return template;
}

function resolveCoverSrc(path: string | null, revision: number): string {
  if (!path || host.kind !== 'tauri') {
    return DEFAULT_COVER_SRC;
  }

  return host.media.toDisplayUrl(path, revision);
}

export const appSettingsState = $state({
  loaded: false,
  loading: false,
  saving: false,
  connecting: false,
  coverRevision: 0,
  coverImageSrc: DEFAULT_COVER_SRC,
  modelOptions: [] as string[],
  modelContextLimits: {} as Record<string, number>,
  modelOutputLimits: {} as Record<string, number>,
  modelsLoaded: false,
  connectionError: '',
  values: createDefaultSettings(),
});

function getModelCacheKey(apiBaseUrl: string) {
  return (apiBaseUrl.trim().replace(/\/+$/, '') || DEFAULT_API_BASE_URL).toLowerCase();
}

function readModelCacheMap(): ModelCacheMap {
  try {
    const raw = globalThis.localStorage?.getItem(MODEL_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed as ModelCacheMap : {};
  } catch {
    return {};
  }
}

function readCachedModelList(apiBaseUrl: string) {
  const cached = readModelCacheMap()[getModelCacheKey(apiBaseUrl)];
  if (!cached || !Array.isArray(cached.models) || cached.models.length === 0) return null;
  return {
    models: cached.models.filter((model) => typeof model === 'string' && model.trim().length > 0),
    contextLimits: cached.contextLimits && typeof cached.contextLimits === 'object' ? cached.contextLimits : {},
    outputLimits: cached.outputLimits && typeof cached.outputLimits === 'object' ? cached.outputLimits : {},
  };
}

function writeCachedModelList(apiBaseUrl: string, cached: Omit<CachedModelList, 'cachedAt'>) {
  try {
    const cache = readModelCacheMap();
    cache[getModelCacheKey(apiBaseUrl)] = {
      ...cached,
      cachedAt: Date.now(),
    };
    globalThis.localStorage?.setItem(MODEL_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Cache failures should not block settings or model loading.
  }
}

function applySettings(payload: AppSettingsPayload) {
  appSettingsState.values = {
    apiBaseUrl: payload.apiBaseUrl ?? '',
    model: payload.model?.trim() || 'gpt-4o-mini',
    temperature: normalizeTemperature(payload.temperature),
    agentMaxSteps: normalizeAgentMaxSteps(payload.agentMaxSteps),
    ygoproPath: payload.ygoproPath?.trim() ?? '',
    scriptDirectory: payload.scriptDirectory?.trim() ?? '',
    scriptTemplate: normalizeScriptTemplate(payload.scriptTemplate),
    useExternalScriptEditor: Boolean(payload.useExternalScriptEditor),
    saveScriptImageToLocal: Boolean(payload.saveScriptImageToLocal),
    autoCompleteFunctionParameters: payload.autoCompleteFunctionParameters !== false,
    scriptEditorFontSize: normalizeScriptEditorFontSize(payload.scriptEditorFontSize),
    cardImageMaxSizeKb: payload.cardImageMaxSizeKb ?? 0,
    copyImageOnSaveAs: payload.copyImageOnSaveAs !== false,
    copyScriptOnSaveAs: payload.copyScriptOnSaveAs !== false,
    scriptSnippets: payload.scriptSnippets ?? DEFAULT_SCRIPT_SNIPPETS,
    packageIncludePatterns: normalizePackageIncludePatterns(payload.packageIncludePatterns),
    shortcutBindings: normalizeShortcutBindingMap(payload.shortcutBindings),
    hasSecretKey: Boolean(payload.hasSecretKey),
    coverImagePath: payload.coverImagePath ?? null,
    errorLogPath: payload.errorLogPath ?? '',
  };
  if (appSettingsState.values.model) {
    const cached = readCachedModelList(appSettingsState.values.apiBaseUrl);
    if (cached) {
      appSettingsState.modelOptions = Array.from(new Set([
        ...cached.models,
        appSettingsState.values.model,
      ]));
      appSettingsState.modelContextLimits = cached.contextLimits;
      appSettingsState.modelOutputLimits = cached.outputLimits;
      appSettingsState.modelsLoaded = appSettingsState.modelOptions.length > 0;
    }
  }
  if (appSettingsState.values.model && appSettingsState.modelOptions.length === 0) {
    appSettingsState.modelOptions = Array.from(new Set([
      ...appSettingsState.modelOptions,
      appSettingsState.values.model,
    ]));
    appSettingsState.modelsLoaded = appSettingsState.modelOptions.length > 0;
  }
  appSettingsState.coverRevision = Date.now();
  appSettingsState.coverImageSrc = resolveCoverSrc(appSettingsState.values.coverImagePath, appSettingsState.coverRevision);
  appSettingsState.loaded = true;
}

function getModelsEndpoint(apiBaseUrl: string) {
  const normalized = apiBaseUrl.trim().replace(/\/+$/, '') || DEFAULT_API_BASE_URL;
  if (normalized.endsWith('/models')) {
    return normalized;
  }
  return `${normalized}/models`;
}

function normalizeModelLimit(raw: unknown) {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

function readModelLimits(item: unknown) {
  if (!item || typeof item !== 'object') {
    return { contextLimit: null, outputLimit: null };
  }
  const record = item as Record<string, unknown>;
  const topProvider = record.top_provider && typeof record.top_provider === 'object'
    ? record.top_provider as Record<string, unknown>
    : {};
  return {
    contextLimit: normalizeModelLimit(
      record.context_length ?? record.contextLength ?? topProvider.context_length,
    ),
    outputLimit: normalizeModelLimit(
      record.max_completion_tokens
        ?? record.maxCompletionTokens
        ?? record.max_output_tokens
        ?? record.maxOutputTokens
        ?? topProvider.max_completion_tokens
        ?? topProvider.maxCompletionTokens,
    ),
  };
}

async function resolveSecretKey(providedSecretKey?: string) {
  const direct = providedSecretKey?.trim();
  if (direct) {
    return direct;
  }

  const stored = await host.settings.loadSecretKey();
  return stored?.trim() || '';
}

export function loadAppSettings(force = false) {
  if (appSettingsState.loaded && !force) return Promise.resolve(appSettingsState.values);
  if (settingsLoadPromise) return settingsLoadPromise;

  appSettingsState.loading = true;
  settingsLoadPromise = host.settings.load().then((value) => value as AppSettingsPayload)
    .then((payload) => {
      applySettings(payload);
      return appSettingsState.values;
    })
    .finally(() => {
      appSettingsState.loading = false;
      settingsLoadPromise = null;
    });
  return settingsLoadPromise;
}

export async function saveAppSettings(input: {
  apiBaseUrl: string;
  model?: string;
  temperature?: number;
  agentMaxSteps?: number;
  ygoproPath?: string;
  scriptDirectory?: string;
  scriptTemplate: string;
  useExternalScriptEditor?: boolean;
  saveScriptImageToLocal?: boolean;
  autoCompleteFunctionParameters?: boolean;
  scriptEditorFontSize?: number;
  cardImageMaxSizeKb?: number;
  copyImageOnSaveAs?: boolean;
  copyScriptOnSaveAs?: boolean;
  scriptSnippets?: string;
  packageIncludePatterns?: string[];
  shortcutBindings?: Record<string, string>;
  secretKey?: string;
  clearSecretKey?: boolean;
}) {
  appSettingsState.saving = true;
  try {
    const payload = await host.settings.save({
        apiBaseUrl: input.apiBaseUrl,
        model: input.model,
        temperature: normalizeTemperature(input.temperature ?? appSettingsState.values.temperature),
        agentMaxSteps: normalizeAgentMaxSteps(input.agentMaxSteps ?? appSettingsState.values.agentMaxSteps),
        ygoproPath: input.ygoproPath ?? appSettingsState.values.ygoproPath,
        scriptDirectory: input.scriptDirectory ?? appSettingsState.values.scriptDirectory,
        scriptTemplate: input.scriptTemplate,
        useExternalScriptEditor: input.useExternalScriptEditor,
        saveScriptImageToLocal: input.saveScriptImageToLocal,
        autoCompleteFunctionParameters: input.autoCompleteFunctionParameters,
        scriptEditorFontSize: input.scriptEditorFontSize === undefined ? undefined : normalizeScriptEditorFontSize(input.scriptEditorFontSize),
        cardImageMaxSizeKb: input.cardImageMaxSizeKb,
        copyImageOnSaveAs: input.copyImageOnSaveAs,
        copyScriptOnSaveAs: input.copyScriptOnSaveAs,
        scriptSnippets: input.scriptSnippets,
        packageIncludePatterns: input.packageIncludePatterns
          ? normalizePackageIncludePatterns(input.packageIncludePatterns)
          : undefined,
        shortcutBindings: input.shortcutBindings
          ? normalizeShortcutBindingMap(input.shortcutBindings)
          : undefined,
        secretKey: input.secretKey,
        clearSecretKey: input.clearSecretKey,
    }) as AppSettingsPayload;
    applySettings(payload);
    return appSettingsState.values;
  } finally {
    appSettingsState.saving = false;
  }
}

export async function setCustomCoverImage(sourcePath: string) {
  const coverImagePath = await host.settings.setCoverImage(sourcePath);
  applySettings({
    ...appSettingsState.values,
    coverImagePath,
  });
}

export async function clearCustomCoverImage() {
  await host.settings.clearCoverImage();
  applySettings({
    ...appSettingsState.values,
    coverImagePath: null,
  });
}

export function hasConfiguredSecretKey() {
  return appSettingsState.values.hasSecretKey;
}

export async function connectAiProvider(input: {
  apiBaseUrl: string;
  secretKey?: string;
  temperature?: number;
  agentMaxSteps?: number;
  scriptTemplate: string;
  preferredModel?: string;
  persist?: boolean;
}) {
  appSettingsState.connecting = true;
  appSettingsState.connectionError = '';

  try {
    const apiBaseUrl = input.apiBaseUrl.trim() || DEFAULT_API_BASE_URL;

    if (apiBaseUrl.startsWith('http://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(apiBaseUrl)) {
      console.warn('[DataEditorY] API base URL uses HTTP instead of HTTPS — the secret key will be transmitted in plaintext.');
    }

    const secretKey = await resolveSecretKey(input.secretKey);
    const response = await fetch(getModelsEndpoint(apiBaseUrl), {
      headers: secretKey ? { Authorization: `Bearer ${secretKey}` } : undefined,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.error?.message || payload?.message || `Failed to load models (${response.status})`);
    }

    const modelContextLimits: Record<string, number> = {};
    const modelOutputLimits: Record<string, number> = {};
    const models = Array.isArray(payload?.data)
      ? payload.data
          .map((item: unknown) => {
            const id = item && typeof item === 'object' && 'id' in item ? String(item.id ?? '').trim() : '';
            const { contextLimit: limit, outputLimit } = readModelLimits(item);
            if (id && limit) modelContextLimits[id] = limit;
            if (id && outputLimit) modelOutputLimits[id] = outputLimit;
            return id;
          })
          .filter((item: string) => item.length > 0)
      : [];

    if (models.length === 0) {
      throw new Error('No models were returned by the API');
    }

    const selectedModel = models.includes(input.preferredModel ?? '')
      ? (input.preferredModel as string)
      : models[0];

    appSettingsState.modelOptions = models;
    appSettingsState.modelContextLimits = modelContextLimits;
    appSettingsState.modelOutputLimits = modelOutputLimits;
    appSettingsState.modelsLoaded = true;
    writeCachedModelList(apiBaseUrl, {
      models,
      contextLimits: modelContextLimits,
      outputLimits: modelOutputLimits,
    });

    if (input.persist === false) {
      appSettingsState.values = {
        ...appSettingsState.values,
        apiBaseUrl,
        model: selectedModel,
        temperature: normalizeTemperature(input.temperature ?? appSettingsState.values.temperature),
      };
      return { models, selectedModel };
    }

    await saveAppSettings({
      apiBaseUrl,
      model: selectedModel,
      temperature: input.temperature ?? appSettingsState.values.temperature,
      agentMaxSteps: input.agentMaxSteps ?? appSettingsState.values.agentMaxSteps,
      scriptTemplate: input.scriptTemplate,
      secretKey: input.secretKey,
    });
    return { models, selectedModel };
  } catch (error) {
    appSettingsState.connectionError = error instanceof Error ? error.message : 'Failed to load models';
    if (appSettingsState.values.model) {
      appSettingsState.modelOptions = Array.from(new Set([
        ...appSettingsState.modelOptions,
        appSettingsState.values.model,
      ]));
      appSettingsState.modelsLoaded = appSettingsState.modelOptions.length > 0;
    }
    throw error;
  } finally {
    appSettingsState.connecting = false;
  }
}
