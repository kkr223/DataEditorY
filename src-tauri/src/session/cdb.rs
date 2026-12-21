use rand::RngCore;
use std::{
    collections::HashMap,
    fs, io,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};
use tauri::{AppHandle, Manager};
use ygopro_cdb_encode_rs::YgoProCdb;

pub(crate) struct CdbSessionMeta {
    pub(crate) path: Mutex<String>,
    pub(crate) working_path: PathBuf,
    pub(crate) cdb: Mutex<YgoProCdb>,
    // Rust drops fields in declaration order: close SQLite before removing its file.
    _working_copy: TemporaryCdbFile,
}

impl CdbSessionMeta {
    pub(crate) fn new(path: String, cdb: YgoProCdb, working_copy: TemporaryCdbFile) -> Self {
        Self {
            path: Mutex::new(path),
            working_path: working_copy.0.clone(),
            cdb: Mutex::new(cdb),
            _working_copy: working_copy,
        }
    }
}

pub(crate) struct TemporaryCdbFile(pub(crate) PathBuf);

impl Drop for TemporaryCdbFile {
    fn drop(&mut self) {
        cleanup_temp_path(&self.0);
    }
}

pub struct OpenCdbSessions(pub Mutex<HashMap<String, Arc<CdbSessionMeta>>>);

pub(crate) fn canonicalize_path(path: &str) -> String {
    fs::canonicalize(path)
        .unwrap_or_else(|_| PathBuf::from(path))
        .to_string_lossy()
        .to_string()
}

pub(crate) fn existing_app_temp_dir(app: &AppHandle) -> Option<PathBuf> {
    let base = app
        .path()
        .app_cache_dir()
        .or_else(|_| app.path().app_data_dir())
        .ok()?;
    let dir = base.join("cdb-sessions");
    dir.is_dir().then_some(dir)
}

pub(crate) fn app_temp_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_cache_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|err| err.to_string())?;
    let dir = base.join("cdb-sessions");
    fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
    Ok(dir)
}

pub(crate) fn clear_readonly_attribute(path: &Path) {
    if let Ok(metadata) = fs::metadata(path) {
        let mut permissions = metadata.permissions();
        if permissions.readonly() {
            permissions.set_readonly(false);
            let _ = fs::set_permissions(path, permissions);
        }
    }
}

fn is_transient_remove_error(err: &io::Error) -> bool {
    if err.kind() == io::ErrorKind::PermissionDenied {
        return true;
    }
    #[cfg(windows)]
    {
        // ERROR_ACCESS_DENIED (5), ERROR_SHARING_VIOLATION (32), ERROR_LOCK_VIOLATION (33)
        if matches!(err.raw_os_error(), Some(5 | 32 | 33)) {
            return true;
        }
    }
    false
}

fn remove_file_with_retry(path: &Path) -> io::Result<()> {
    const DELAYS_MS: [u64; 5] = [30, 60, 100, 150, 200];
    let mut last_err = match fs::remove_file(path) {
        Ok(()) => return Ok(()),
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(err) => err,
    };

    if is_transient_remove_error(&last_err) {
        clear_readonly_attribute(path);
        match fs::remove_file(path) {
            Ok(()) => return Ok(()),
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(err) => last_err = err,
        }
    }

    for delay_ms in DELAYS_MS {
        if !is_transient_remove_error(&last_err) {
            break;
        }
        thread::sleep(Duration::from_millis(delay_ms));
        match fs::remove_file(path) {
            Ok(()) => return Ok(()),
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(err) => last_err = err,
        }
    }

    Err(last_err)
}

fn remove_stale_entry(path: &Path) {
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return;
    };
    let file_type = metadata.file_type();
    if file_type.is_symlink() || file_type.is_file() {
        if let Err(error) = remove_file_with_retry(path) {
            eprintln!(
                "Failed to clean up stale CDB session file {}: {error}",
                path.display()
            );
        }
        return;
    }
    if file_type.is_dir() {
        if let Ok(entries) = fs::read_dir(path) {
            for entry in entries.flatten() {
                remove_stale_entry(&entry.path());
            }
        }
        clear_readonly_attribute(path);
        if let Err(error) = fs::remove_dir_all(path) {
            if error.kind() != io::ErrorKind::NotFound {
                eprintln!(
                    "Failed to clean up stale CDB session directory {}: {error}",
                    path.display()
                );
            }
        }
    }
}

/// Captures existing entries in `dir` so they can be removed asynchronously
/// without racing against newly created working copies (which use unique nonces).
pub(crate) fn snapshot_session_entries(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .map(|entry| entry.path())
        .collect()
}

pub(crate) fn remove_session_entries(paths: Vec<PathBuf>) {
    for path in paths {
        remove_stale_entry(&path);
    }
}

/// Removes leftover files and directories from previous runs in the app's
/// `cdb-sessions` cache directory on a background thread.
pub(crate) fn spawn_startup_session_cleanup(app: &AppHandle) {
    let Some(dir) = existing_app_temp_dir(app) else {
        return;
    };
    let stale_entries = snapshot_session_entries(&dir);
    if stale_entries.is_empty() {
        return;
    }
    let _ = thread::Builder::new()
        .name("cdb-session-cleanup".to_string())
        .spawn(move || remove_session_entries(stale_entries));
}

/// Drops every active CDB session, closing SQLite handles and removing their
/// temporary working copies outside the session map lock.
pub(crate) fn clear_all_sessions(sessions: &OpenCdbSessions) {
    let drained: Vec<Arc<CdbSessionMeta>> = {
        let mut map = sessions
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        map.drain().map(|(_, session)| session).collect()
    };
    drop(drained);
}

pub(crate) fn build_temp_path_in_dir(base_dir: &Path, tab_id: &str) -> Result<PathBuf, String> {
    fs::create_dir_all(base_dir).map_err(|err| err.to_string())?;

    let mut nonce = [0_u8; 8];
    rand::thread_rng().fill_bytes(&mut nonce);
    Ok(base_dir.join(format!(
        "{}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}.cdb",
        tab_id, nonce[0], nonce[1], nonce[2], nonce[3], nonce[4], nonce[5], nonce[6], nonce[7]
    )))
}

pub(crate) fn basename(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|value| value.to_str())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| "unknown.cdb".to_string())
}

pub(crate) fn cleanup_temp_path(path: &Path) {
    for file in [
        path.to_path_buf(),
        path.with_extension("cdb-journal"),
        path.with_extension("cdb-wal"),
        path.with_extension("cdb-shm"),
    ] {
        if let Err(error) = remove_file_with_retry(&file) {
            if error.kind() != std::io::ErrorKind::NotFound {
                eprintln!(
                    "Failed to clean up CDB working file {}: {error}",
                    file.display()
                );
            }
        }
    }
}

pub(crate) fn ensure_parent_dir(path: &Path) -> Result<(), String> {
    if let Some(parent) = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    }
    Ok(())
}

pub(crate) fn with_session_meta<T>(
    sessions: &OpenCdbSessions,
    tab_id: &str,
    f: impl FnOnce(&CdbSessionMeta) -> Result<T, String>,
) -> Result<T, String> {
    let session = {
        let sessions = sessions
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        sessions
            .get(tab_id)
            .cloned()
            .ok_or_else(|| format!("Unknown cdb tab: {tab_id}"))?
    };
    f(&session)
}

pub(crate) fn replace_session(
    sessions: &OpenCdbSessions,
    tab_id: String,
    session: CdbSessionMeta,
) -> Result<Option<Arc<CdbSessionMeta>>, String> {
    let mut sessions = sessions
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    Ok(sessions.insert(tab_id, Arc::new(session)))
}

pub(crate) fn remove_session(
    sessions: &OpenCdbSessions,
    tab_id: &str,
) -> Result<Option<Arc<CdbSessionMeta>>, String> {
    let mut sessions = sessions
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    Ok(sessions.remove(tab_id))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_helpers::make_temp_dir;

    #[test]
    fn startup_snapshot_cleanup_removes_stale_files_readonly_entries_and_subdirs_only() {
        let dir = make_temp_dir("stale-session-cleanup");
        let stale_cdb = dir.join("old-tab-0102030405060708.cdb");
        let readonly_cdb = dir.join("readonly-tab-1112131415161718.cdb");
        let nested_dir = dir.join("legacy-subdir");
        let nested_file = nested_dir.join("leftover.cdb");

        fs::write(&stale_cdb, b"stale").unwrap();
        fs::write(&readonly_cdb, b"readonly").unwrap();
        fs::create_dir_all(&nested_dir).unwrap();
        fs::write(&nested_file, b"nested").unwrap();

        let mut ro = fs::metadata(&readonly_cdb).unwrap().permissions();
        ro.set_readonly(true);
        fs::set_permissions(&readonly_cdb, ro.clone()).unwrap();
        fs::set_permissions(&nested_file, ro).unwrap();

        let snapshot = snapshot_session_entries(&dir);

        // Simulate a newly opened CDB created after startup snapshotting.
        let fresh_cdb = dir.join("fresh-tab-a1a2a3a4a5a6a7a8.cdb");
        fs::write(&fresh_cdb, b"fresh").unwrap();

        remove_session_entries(snapshot);

        assert!(!stale_cdb.exists());
        assert!(!readonly_cdb.exists());
        assert!(!nested_dir.exists());
        assert!(fresh_cdb.is_file());

        let _ = fs::remove_dir_all(&dir);
    }
}
