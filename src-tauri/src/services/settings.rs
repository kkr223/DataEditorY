use std::{fs, path::Path, sync::Mutex};
use tauri::AppHandle;

use crate::{
    custom_cover_path, decrypt_secret_key, encrypt_secret_key, load_persisted_settings,
    normalize_agent_max_steps, normalize_base_url, normalize_model,
    normalize_package_include_patterns, normalize_script_directory,
    normalize_script_editor_font_size, normalize_script_template, normalize_shortcut_bindings,
    normalize_temperature, normalize_ygopro_path, save_persisted_settings, to_settings_payload,
    AppSettingsPayload, SaveAppSettingsRequest,
};

/// Serializes read-modify-write updates so concurrent saves cannot drop fields.
static SETTINGS_WRITE_LOCK: Mutex<()> = Mutex::new(());

pub fn load_app_settings(app: &AppHandle) -> Result<AppSettingsPayload, String> {
    let settings = load_persisted_settings(app)?;
    to_settings_payload(app, settings)
}

pub fn save_app_settings(
    app: &AppHandle,
    request: SaveAppSettingsRequest,
) -> Result<AppSettingsPayload, String> {
    let _guard = SETTINGS_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut settings = load_persisted_settings(app)?;
    settings.api_base_url = normalize_base_url(request.api_base_url);
    settings.model = normalize_model(request.model);
    settings.temperature =
        normalize_temperature(request.temperature.or(Some(settings.temperature)));
    settings.agent_max_steps =
        normalize_agent_max_steps(request.agent_max_steps.or(Some(settings.agent_max_steps)));
    settings.ygopro_path =
        normalize_ygopro_path(request.ygopro_path.unwrap_or(settings.ygopro_path));
    settings.script_directory = normalize_script_directory(
        request
            .script_directory
            .unwrap_or(settings.script_directory),
    );
    settings.script_template = normalize_script_template(request.script_template);
    settings.use_external_script_editor = request
        .use_external_script_editor
        .unwrap_or(settings.use_external_script_editor);
    settings.save_script_image_to_local = request
        .save_script_image_to_local
        .unwrap_or(settings.save_script_image_to_local);
    settings.auto_complete_function_parameters = request
        .auto_complete_function_parameters
        .unwrap_or(settings.auto_complete_function_parameters);
    settings.script_editor_font_size = normalize_script_editor_font_size(
        request
            .script_editor_font_size
            .or(Some(settings.script_editor_font_size)),
    );
    settings.card_image_max_size_kb = request
        .card_image_max_size_kb
        .unwrap_or(settings.card_image_max_size_kb);
    settings.copy_image_on_save_as = request
        .copy_image_on_save_as
        .unwrap_or(settings.copy_image_on_save_as);
    settings.copy_script_on_save_as = request
        .copy_script_on_save_as
        .unwrap_or(settings.copy_script_on_save_as);
    if let Some(package_include_patterns) = request.package_include_patterns {
        settings.package_include_patterns =
            normalize_package_include_patterns(Some(package_include_patterns));
    }
    if let Some(script_snippets) = request.script_snippets {
        super::script_snippets::validate_script_snippets(&script_snippets)?;
        settings.script_snippets = Some(script_snippets);
    }
    if let Some(shortcut_bindings) = request.shortcut_bindings {
        settings.shortcut_bindings = normalize_shortcut_bindings(Some(shortcut_bindings));
    }

    if request.clear_secret_key.unwrap_or(false) {
        settings.encrypted_secret_key = None;
    }

    if let Some(secret_key) = request.secret_key {
        let secret_key = secret_key.trim();
        if !secret_key.is_empty() {
            settings.encrypted_secret_key = Some(encrypt_secret_key(app, secret_key)?);
        }
    }

    save_persisted_settings(app, &settings)?;
    to_settings_payload(app, settings)
}

pub fn load_secret_key(app: &AppHandle) -> Result<Option<String>, String> {
    let settings = load_persisted_settings(app)?;
    match settings.encrypted_secret_key {
        Some(secret_key) => decrypt_secret_key(app, &secret_key).map(Some),
        None => Ok(None),
    }
}

pub fn set_cover_image(app: &AppHandle, source_path: String) -> Result<String, String> {
    let cover_path = custom_cover_path(app)?;
    if let Some(parent) = cover_path.parent() {
        fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    }

    fs::copy(Path::new(&source_path), &cover_path).map_err(|err| err.to_string())?;
    Ok(cover_path.to_string_lossy().to_string())
}

pub fn clear_cover_image(app: &AppHandle) -> Result<(), String> {
    let cover_path = custom_cover_path(app)?;
    if cover_path.exists() {
        fs::remove_file(cover_path).map_err(|err| err.to_string())?;
    }
    Ok(())
}
