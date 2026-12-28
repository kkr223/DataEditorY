use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

use crate::{
    AppSettingsPayload, PersistedAppSettings, CUSTOM_COVER_FILE_NAME, DEFAULT_AI_MAX_STEPS,
    DEFAULT_AI_MODEL, DEFAULT_AI_TEMPERATURE, DEFAULT_PACKAGE_INCLUDE_PATTERNS,
    DEFAULT_SCRIPT_EDITOR_FONT_SIZE, DEFAULT_SCRIPT_TEMPLATE, ERROR_LOG_FILE_NAME, LOGS_DIR_NAME,
    SETTINGS_FILE_NAME,
};

const LEGACY_DEFAULT_PACKAGE_INCLUDE_PATTERNS: &[&str] = &[
    "pics/{code}.jpg",
    "pics/field/{code}.jpg",
    "script/{code}.lua",
    "strings.conf",
    "lflist.conf",
];
const LEGACY_DEFAULT_SCRIPT_TEMPLATE: &str =
    "-- {卡名}\nlocal s,id,o=GetID()\nfunction s.initial_effect(c)\n\nend\n";

pub(crate) fn ensure_app_config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|err| err.to_string())?;
    fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
    Ok(dir)
}

pub(crate) fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(ensure_app_config_dir(app)?.join(SETTINGS_FILE_NAME))
}

pub(crate) fn custom_cover_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(ensure_app_config_dir(app)?.join(CUSTOM_COVER_FILE_NAME))
}

pub(crate) fn logs_dir_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(ensure_app_config_dir(app)?.join(LOGS_DIR_NAME))
}

pub(crate) fn error_log_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = logs_dir_path(app)?;
    fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
    let path = dir.join(ERROR_LOG_FILE_NAME);
    if !path.exists() {
        fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
            .map_err(|err| err.to_string())?;
    }
    Ok(path)
}

pub(crate) fn load_persisted_settings(app: &AppHandle) -> Result<PersistedAppSettings, String> {
    let path = settings_file_path(app)?;
    let mut settings = if path.exists() {
        let content = fs::read_to_string(&path).map_err(|err| err.to_string())?;
        match serde_json::from_str::<PersistedAppSettings>(&content) {
            Ok(settings) => settings,
            Err(error) => {
                // Keep the damaged file for inspection, then fall back to defaults
                // so the settings page can still be saved.
                let backup = path.with_extension("json.corrupt");
                let _ = fs::remove_file(&backup);
                let _ = fs::rename(&path, &backup);
                eprintln!(
                    "Failed to parse settings file {}, backed it up to {}: {error}",
                    path.display(),
                    backup.display()
                );
                PersistedAppSettings::default()
            }
        }
    } else {
        PersistedAppSettings::default()
    };

    if settings.model.trim().is_empty() {
        settings.model = DEFAULT_AI_MODEL.to_string();
    }
    settings.script_template = normalize_script_template(settings.script_template);
    settings.script_directory = normalize_script_directory(settings.script_directory);
    settings.ygopro_path = normalize_ygopro_path(settings.ygopro_path);
    settings.package_include_patterns =
        normalize_package_include_patterns(Some(settings.package_include_patterns));
    settings.shortcut_bindings = normalize_shortcut_bindings(Some(settings.shortcut_bindings));
    settings.temperature = normalize_temperature(Some(settings.temperature));
    settings.agent_max_steps = normalize_agent_max_steps(Some(settings.agent_max_steps));
    settings.script_editor_font_size =
        normalize_script_editor_font_size(Some(settings.script_editor_font_size));
    let imported = super::script_snippets::initialize_script_snippets(&mut settings, || {
        // Preserve an existing installation's customized resource on first migration.
        let resource = super::media::resolve_resource_file(app, "lua-intel/snippets.json".into())
            .or_else(|_| super::media::resolve_resource_file(app, "snippets.json".into()));
        match resource {
            Ok(path) => fs::read_to_string(path).map_err(|err| err.to_string()),
            Err(_) => Ok(include_str!("../../../static/resources/snippets.json").to_string()),
        }
    })?;
    if imported {
        save_persisted_settings(app, &settings)?;
    }

    Ok(settings)
}

pub(crate) fn save_persisted_settings(
    app: &AppHandle,
    settings: &PersistedAppSettings,
) -> Result<(), String> {
    let path = settings_file_path(app)?;
    let content = serde_json::to_string_pretty(settings).map_err(|err| err.to_string())?;
    super::atomic::write_atomic(&path, content.as_bytes())
}

pub(crate) fn normalize_base_url(value: String) -> String {
    value.trim().trim_end_matches('/').to_string()
}

pub(crate) fn normalize_model(value: Option<String>) -> String {
    value
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
        .unwrap_or_else(|| DEFAULT_AI_MODEL.to_string())
}

pub(crate) fn normalize_script_template(value: String) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() || value == LEGACY_DEFAULT_SCRIPT_TEMPLATE {
        DEFAULT_SCRIPT_TEMPLATE.to_string()
    } else {
        value.replace("\r\n", "\n")
    }
}

pub(crate) fn normalize_script_directory(value: String) -> String {
    value.trim().trim_end_matches(['/', '\\']).to_string()
}

pub(crate) fn normalize_ygopro_path(value: String) -> String {
    value.trim().trim_end_matches(['/', '\\']).to_string()
}

pub(crate) fn normalize_script_content(value: String) -> String {
    value.replace("\r\n", "\n")
}

pub(crate) fn normalize_temperature(value: Option<f64>) -> f64 {
    match value {
        Some(item) if item.is_finite() => item.clamp(0.0, 2.0),
        _ => DEFAULT_AI_TEMPERATURE,
    }
}

pub(crate) fn normalize_agent_max_steps(value: Option<u32>) -> u32 {
    value.unwrap_or(DEFAULT_AI_MAX_STEPS).clamp(1, 200)
}

pub(crate) fn normalize_script_editor_font_size(value: Option<u32>) -> u32 {
    value
        .unwrap_or(DEFAULT_SCRIPT_EDITOR_FONT_SIZE)
        .clamp(8, 32)
}

pub(crate) fn normalize_package_include_patterns(value: Option<Vec<String>>) -> Vec<String> {
    let mut seen = HashSet::new();
    let patterns = value
        .unwrap_or_default()
        .into_iter()
        .map(|item| item.trim().replace('\\', "/"))
        .filter(|item| !item.is_empty())
        .filter(|item| seen.insert(item.clone()))
        .collect::<Vec<_>>();

    if patterns.is_empty()
        || patterns
            .iter()
            .map(String::as_str)
            .eq(LEGACY_DEFAULT_PACKAGE_INCLUDE_PATTERNS.iter().copied())
    {
        DEFAULT_PACKAGE_INCLUDE_PATTERNS
            .iter()
            .map(|item| item.to_string())
            .collect()
    } else {
        patterns
    }
}

pub(crate) fn normalize_shortcut_bindings(
    value: Option<HashMap<String, String>>,
) -> HashMap<String, String> {
    value
        .unwrap_or_default()
        .into_iter()
        .map(|(key, binding)| (key.trim().to_string(), binding.trim().to_string()))
        .filter(|(key, binding)| !key.is_empty() && !binding.is_empty())
        .collect()
}

pub(crate) fn to_settings_payload(
    app: &AppHandle,
    settings: PersistedAppSettings,
) -> Result<AppSettingsPayload, String> {
    let cover_path = custom_cover_path(app)?;
    Ok(AppSettingsPayload {
        api_base_url: settings.api_base_url,
        model: if settings.model.trim().is_empty() {
            DEFAULT_AI_MODEL.to_string()
        } else {
            settings.model
        },
        temperature: normalize_temperature(Some(settings.temperature)),
        agent_max_steps: normalize_agent_max_steps(Some(settings.agent_max_steps)),
        ygopro_path: normalize_ygopro_path(settings.ygopro_path),
        script_directory: normalize_script_directory(settings.script_directory),
        script_template: normalize_script_template(settings.script_template),
        use_external_script_editor: settings.use_external_script_editor,
        save_script_image_to_local: settings.save_script_image_to_local,
        auto_complete_function_parameters: settings.auto_complete_function_parameters,
        script_editor_font_size: normalize_script_editor_font_size(Some(
            settings.script_editor_font_size,
        )),
        card_image_max_size_kb: settings.card_image_max_size_kb,
        copy_image_on_save_as: settings.copy_image_on_save_as,
        copy_script_on_save_as: settings.copy_script_on_save_as,
        script_snippets: settings.script_snippets.unwrap_or_else(|| "{}".into()),
        package_include_patterns: normalize_package_include_patterns(Some(
            settings.package_include_patterns,
        )),
        shortcut_bindings: normalize_shortcut_bindings(Some(settings.shortcut_bindings)),
        has_secret_key: settings.encrypted_secret_key.is_some(),
        cover_image_path: if cover_path.exists() {
            Some(cover_path.to_string_lossy().to_string())
        } else {
            None
        },
        error_log_path: error_log_path(app)?.to_string_lossy().to_string(),
    })
}

pub(crate) fn now_local_timestamp() -> String {
    chrono::Local::now()
        .format("%Y-%m-%d %H:%M:%S%.3f")
        .to_string()
}

pub(crate) fn build_card_script_path(cdb_path: &str, card_id: u32) -> Result<PathBuf, String> {
    let cdb_path = Path::new(cdb_path);
    let cdb_dir = cdb_path
        .parent()
        .ok_or_else(|| "Unable to resolve the database directory".to_string())?;
    Ok(cdb_dir.join("script").join(format!("c{card_id}.lua")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        DEFAULT_AI_MAX_STEPS, DEFAULT_AI_MODEL, DEFAULT_AI_TEMPERATURE, DEFAULT_SCRIPT_TEMPLATE,
    };

    #[test]
    fn normalizes_settings_fields() {
        assert_eq!(
            normalize_base_url(" https://api.openai.com/v1/ ".to_string()),
            "https://api.openai.com/v1"
        );
        assert_eq!(normalize_model(Some("".to_string())), DEFAULT_AI_MODEL);
        assert_eq!(normalize_temperature(Some(5.0)), 2.0);
        assert_eq!(normalize_temperature(Some(-1.0)), 0.0);
        assert_eq!(
            normalize_temperature(Some(f64::NAN)),
            DEFAULT_AI_TEMPERATURE
        );
        assert_eq!(normalize_agent_max_steps(None), DEFAULT_AI_MAX_STEPS);
        assert_eq!(normalize_agent_max_steps(Some(0)), 1);
        assert_eq!(normalize_agent_max_steps(Some(500)), 200);
        assert_eq!(normalize_script_editor_font_size(None), 14);
        assert_eq!(normalize_script_editor_font_size(Some(0)), 8);
        assert_eq!(normalize_script_editor_font_size(Some(20)), 20);
        assert_eq!(normalize_script_editor_font_size(Some(100)), 32);
        assert_eq!(
            normalize_script_template("line1\r\nline2".to_string()),
            "line1\nline2"
        );
        assert_eq!(
            normalize_script_directory(" C:\\Project\\script\\ ".to_string()),
            "C:\\Project\\script"
        );
        assert_eq!(
            normalize_ygopro_path(" D:\\ygopro\\ ".to_string()),
            "D:\\ygopro"
        );
        assert_eq!(
            normalize_script_template("   ".to_string()),
            DEFAULT_SCRIPT_TEMPLATE
        );
        assert_eq!(
            normalize_script_template(LEGACY_DEFAULT_SCRIPT_TEMPLATE.to_string()),
            DEFAULT_SCRIPT_TEMPLATE
        );
        assert_eq!(
            normalize_script_content("alpha\r\nbeta\r\n".to_string()),
            "alpha\nbeta\n"
        );
        assert_eq!(
            normalize_package_include_patterns(Some(vec![
                " pics/{code}.jpg ".to_string(),
                "".to_string(),
                "script\\*.lua".to_string(),
            ])),
            vec!["pics/{code}.jpg".to_string(), "script/*.lua".to_string()]
        );
        assert_eq!(
            normalize_package_include_patterns(Some(Vec::new())),
            DEFAULT_PACKAGE_INCLUDE_PATTERNS
                .iter()
                .map(|item| item.to_string())
                .collect::<Vec<_>>()
        );
        assert_eq!(
            normalize_package_include_patterns(Some(vec![
                "pics/{code}.jpg".to_string(),
                "pics/field/{code}.jpg".to_string(),
                "script/{code}.lua".to_string(),
                "strings.conf".to_string(),
                "lflist.conf".to_string(),
            ])),
            DEFAULT_PACKAGE_INCLUDE_PATTERNS
                .iter()
                .map(|item| item.to_string())
                .collect::<Vec<_>>()
        );
    }
}
