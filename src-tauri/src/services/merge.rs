use rand::RngCore;
use std::{
    collections::{HashMap, HashSet},
    fs, io,
    path::{Component, Path, PathBuf},
    thread,
    time::Duration,
};

use crate::services::assets::{
    cdb_dir_from_path, copy_if_exists, find_card_image_path, scan_card_ids, script_path,
    IMAGE_EXTENSIONS,
};
use crate::{
    models::cdb::{
        AnalyzeCdbMergeResponse, CardDto, ExecuteCdbMergeRequest, ExecuteCdbMergeResponse,
        MergeSourceItemDto, MergeSourcePlanDto,
    },
    repository::cdb as cdb_repository,
    TaskProgressPayload, ThrottledProgressEmitter,
};

const TYPE_SPELL: u32 = 0x2;
const SUBTYPE_FIELD: u32 = 0x80000;

/// Lightweight card representation used during the merge planning phase
/// to avoid loading 15+ fields per card into memory for every source CDB.
type CardSummary = (u32, u32); // (code, type)

/// Returns true for spell cards that have the Field subtype bit set.
fn summary_has_field_subtype(summary: &CardSummary) -> bool {
    let card_type = summary.1;
    (card_type & TYPE_SPELL) != 0 && (card_type & SUBTYPE_FIELD) != 0
}

#[derive(Debug, Clone)]
struct MergeSourceAssetIndex {
    main_image_codes: HashSet<u32>,
    field_image_codes: HashSet<u32>,
    script_codes: HashSet<u32>,
}

#[derive(Debug, Clone)]
struct MergeSourceContext {
    path: String,
    name: String,
    dir: PathBuf,
    cards: Vec<CardSummary>,
    assets: MergeSourceAssetIndex,
}

#[derive(Debug, Clone)]
struct MergePlan {
    sources: Vec<MergeSourceContext>,
    merged_cards: Vec<CardSummary>,
    duplicate_card_total: u32,
    winning_card_source_by_code: HashMap<u32, usize>,
    winning_main_image_source_by_code: HashMap<u32, usize>,
    winning_field_image_source_by_code: HashMap<u32, usize>,
    winning_script_source_by_code: HashMap<u32, usize>,
}

fn basename(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|value| value.to_str())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| "unknown.cdb".to_string())
}

fn ensure_parent_dir(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    }
    Ok(())
}

fn ensure_dir(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path).map_err(|err| err.to_string())
}

fn build_stage_dir(output_path: &Path, label: &str) -> Result<PathBuf, String> {
    let mut nonce = [0_u8; 8];
    rand::thread_rng().fill_bytes(&mut nonce);
    let parent = output_path
        .parent()
        .ok_or_else(|| "Unable to resolve the output directory".to_string())?;
    Ok(parent.join(format!(
        ".__dataeditory-{label}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        nonce[0], nonce[1], nonce[2], nonce[3], nonce[4], nonce[5], nonce[6], nonce[7]
    )))
}

struct StageDirGuard(Option<PathBuf>);

impl StageDirGuard {
    fn new(path: PathBuf) -> Self {
        Self(Some(path))
    }

    fn cleanup(&mut self) {
        if let Some(path) = self.0.take() {
            let _ = fs::remove_dir_all(path);
        }
    }
}

impl Drop for StageDirGuard {
    fn drop(&mut self) {
        self.cleanup();
    }
}

fn is_transient_rename_error(err: &io::Error) -> bool {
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

/// Renames a file or directory with short backoff retries for transient
/// Windows antivirus / Explorer / Search Indexer lock errors.
fn rename_with_retry(from: &Path, to: &Path) -> Result<(), String> {
    const DELAYS_MS: [u64; 8] = [50, 100, 150, 200, 250, 300, 400, 500];
    let mut last_err = match fs::rename(from, to) {
        Ok(()) => return Ok(()),
        Err(err) => err,
    };

    for delay_ms in DELAYS_MS {
        if !is_transient_rename_error(&last_err) {
            break;
        }
        thread::sleep(Duration::from_millis(delay_ms));
        match fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(err) => last_err = err,
        }
    }

    Err(format!(
        "Failed to move {} to {}: {}",
        from.display(),
        to.display(),
        last_err
    ))
}

fn component_eq(a: &Component<'_>, b: &Component<'_>) -> bool {
    #[cfg(windows)]
    {
        a.as_os_str().eq_ignore_ascii_case(b.as_os_str())
    }
    #[cfg(not(windows))]
    {
        a == b
    }
}

fn paths_equal(a: &Path, b: &Path) -> bool {
    let mut a_iter = a.components();
    let mut b_iter = b.components();
    loop {
        match (a_iter.next(), b_iter.next()) {
            (Some(ac), Some(bc)) if component_eq(&ac, &bc) => continue,
            (None, None) => return true,
            _ => return false,
        }
    }
}

fn path_is_same_or_inside(path: &Path, base: &Path) -> bool {
    let mut path_iter = path.components();
    for base_comp in base.components() {
        let Some(path_comp) = path_iter.next() else {
            return false;
        };
        if !component_eq(&path_comp, &base_comp) {
            return false;
        }
    }
    true
}

fn is_cdb_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case("cdb"))
        .unwrap_or(false)
}

fn build_source_asset_index(cdb_dir: &Path) -> MergeSourceAssetIndex {
    let pics_dir = cdb_dir.join("pics");
    let field_pics_dir = pics_dir.join("field");
    let script_dir = cdb_dir.join("script");

    let mut main_image_codes = HashSet::new();
    let mut field_image_codes = HashSet::new();
    for extension in IMAGE_EXTENSIONS {
        main_image_codes.extend(scan_card_ids(&pics_dir, "", extension));
        field_image_codes.extend(scan_card_ids(&field_pics_dir, "", extension));
    }

    MergeSourceAssetIndex {
        main_image_codes,
        field_image_codes,
        script_codes: scan_card_ids(&script_dir, "c", "lua"),
    }
}

fn load_merge_sources(source_paths: &[String]) -> Result<Vec<MergeSourceContext>, String> {
    let mut seen = HashSet::new();
    let mut sources = Vec::new();

    for source_path in source_paths {
        let trimmed = source_path.trim();
        if trimmed.is_empty() {
            continue;
        }
        if !seen.insert(trimmed.to_string()) {
            continue;
        }

        let source_dir = cdb_dir_from_path(trimmed)?;
        let cards = cdb_repository::load_card_summaries_from_path(Path::new(trimmed))?;
        let assets = build_source_asset_index(&source_dir);
        sources.push(MergeSourceContext {
            path: trimmed.to_string(),
            name: basename(trimmed),
            dir: source_dir,
            cards,
            assets,
        });
    }

    if sources.is_empty() {
        return Err("Please provide at least one CDB source".to_string());
    }

    Ok(sources)
}

fn build_merge_plan(
    source_paths: &[String],
    include_images: bool,
    include_scripts: bool,
) -> Result<MergePlan, String> {
    let sources = load_merge_sources(source_paths)?;
    let mut merged_cards_by_code = HashMap::<u32, CardSummary>::new();
    let mut duplicate_codes = HashSet::<u32>::new();
    let mut winning_card_source_by_code = HashMap::<u32, usize>::new();
    let mut winning_main_image_source_by_code = HashMap::<u32, usize>::new();
    let mut winning_field_image_source_by_code = HashMap::<u32, usize>::new();
    let mut winning_script_source_by_code = HashMap::<u32, usize>::new();

    for (source_index, source) in sources.iter().enumerate() {
        for card in &source.cards {
            let code = card.0;
            if merged_cards_by_code.contains_key(&code) {
                duplicate_codes.insert(code);
            }

            merged_cards_by_code.insert(code, *card);
            winning_card_source_by_code.insert(code, source_index);

            if include_images {
                if source.assets.main_image_codes.contains(&code) {
                    winning_main_image_source_by_code.insert(code, source_index);
                }
                if source.assets.field_image_codes.contains(&code) {
                    winning_field_image_source_by_code.insert(code, source_index);
                }
            }

            if include_scripts && source.assets.script_codes.contains(&code) {
                winning_script_source_by_code.insert(code, source_index);
            }
        }
    }

    let mut merged_cards = merged_cards_by_code.into_values().collect::<Vec<_>>();
    merged_cards.sort_by_key(|card| card.0);

    Ok(MergePlan {
        sources,
        merged_cards,
        duplicate_card_total: duplicate_codes.len() as u32,
        winning_card_source_by_code,
        winning_main_image_source_by_code,
        winning_field_image_source_by_code,
        winning_script_source_by_code,
    })
}

fn build_analysis_response(plan: &MergePlan) -> AnalyzeCdbMergeResponse {
    let source_count = plan.sources.len();
    // Single-pass per-source counts. Previously this was O(S*M): for each
    // source we iterated the entire merged-cards list and each winning map's
    // values. Now each winning map is walked once, and field-image winners
    // (which require the field-spell subtype check) are counted in a single
    // pass over merged_cards.
    let mut winning_card_count_by_source = vec![0_u32; source_count];
    let mut winning_main_image_count_by_source = vec![0_u32; source_count];
    let mut winning_field_image_count_by_source = vec![0_u32; source_count];
    let mut winning_script_count_by_source = vec![0_u32; source_count];

    for winner_index in plan.winning_card_source_by_code.values() {
        if let Some(slot) = winning_card_count_by_source.get_mut(*winner_index) {
            *slot += 1;
        }
    }
    for winner_index in plan.winning_main_image_source_by_code.values() {
        if let Some(slot) = winning_main_image_count_by_source.get_mut(*winner_index) {
            *slot += 1;
        }
    }
    let mut field_image_total = 0_u32;
    for card in &plan.merged_cards {
        if !summary_has_field_subtype(card) {
            continue;
        }
        if let Some(winner_index) = plan.winning_field_image_source_by_code.get(&card.0) {
            if let Some(slot) = winning_field_image_count_by_source.get_mut(*winner_index) {
                *slot += 1;
            }
            field_image_total += 1;
        }
    }
    for winner_index in plan.winning_script_source_by_code.values() {
        if let Some(slot) = winning_script_count_by_source.get_mut(*winner_index) {
            *slot += 1;
        }
    }

    let source_plans = plan
        .sources
        .iter()
        .enumerate()
        .map(|(source_index, source)| MergeSourcePlanDto {
            path: source.path.clone(),
            name: source.name.clone(),
            card_total: source.cards.len() as u32,
            winning_card_count: winning_card_count_by_source[source_index],
            winning_main_image_count: winning_main_image_count_by_source[source_index],
            winning_field_image_count: winning_field_image_count_by_source[source_index],
            winning_script_count: winning_script_count_by_source[source_index],
        })
        .collect();

    AnalyzeCdbMergeResponse {
        source_count: source_count as u32,
        merged_total: plan.merged_cards.len() as u32,
        duplicate_card_total: plan.duplicate_card_total,
        main_image_total: plan.winning_main_image_source_by_code.len() as u32,
        field_image_total,
        script_total: plan.winning_script_source_by_code.len() as u32,
        sources: source_plans,
    }
}

fn derive_output_cdb_path(output_dir: &Path) -> PathBuf {
    let folder_name = output_dir
        .file_name()
        .and_then(|value| value.to_str())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("merged");
    output_dir.join(format!("{folder_name}.cdb"))
}

fn normalize_output_cdb_name(output_path: &Path) -> String {
    let raw_name = output_path
        .file_name()
        .and_then(|value| value.to_str())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("merged.cdb");
    if raw_name
        .rsplit_once('.')
        .map(|(_, extension)| extension.eq_ignore_ascii_case("cdb"))
        .unwrap_or(false)
    {
        raw_name.to_string()
    } else {
        format!("{raw_name}.cdb")
    }
}

fn resolve_output_layout(request: &ExecuteCdbMergeRequest) -> Result<(PathBuf, PathBuf), String> {
    if let Some(output_path) = request
        .output_path
        .as_ref()
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
    {
        let chosen_path = PathBuf::from(output_path);
        let parent = chosen_path
            .parent()
            .ok_or_else(|| "Unable to resolve the output directory".to_string())?;
        let folder_name = chosen_path
            .file_stem()
            .and_then(|value| value.to_str())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or("merged");
        let normalized_cdb_name = normalize_output_cdb_name(&chosen_path);

        // If the user explicitly selected an existing `<name>/<name>.cdb` to
        // overwrite it, keep `<name>/` instead of nesting `<name>/<name>/`.
        let parent_matches_stem = parent
            .file_name()
            .and_then(|value| value.to_str())
            .map(|value| value.eq_ignore_ascii_case(folder_name))
            .unwrap_or(false);
        if chosen_path.exists() && parent_matches_stem {
            let output_dir = parent.to_path_buf();
            let output_cdb_path = output_dir.join(normalized_cdb_name);
            return Ok((output_dir, output_cdb_path));
        }

        let output_dir = parent.join(folder_name);
        let output_cdb_path = output_dir.join(normalized_cdb_name);
        return Ok((output_dir, output_cdb_path));
    }
    if request.output_dir.trim().is_empty() {
        return Err("Please choose an output CDB path".to_string());
    }
    let output_dir = PathBuf::from(&request.output_dir);
    let output_cdb_path = derive_output_cdb_path(&output_dir);
    Ok((output_dir, output_cdb_path))
}

/// Canonicalizes the deepest existing ancestor so paths that do not exist yet
/// can still be compared with fully canonicalized source directories.
fn normalize_for_compare(path: &Path) -> PathBuf {
    let mut current = path.to_path_buf();
    let mut suffix = Vec::new();
    loop {
        if let Ok(canonical) = current.canonicalize() {
            return suffix.iter().rev().fold(canonical, |base, part| base.join(part));
        }
        match (current.file_name().map(ToOwned::to_owned), current.parent()) {
            (Some(name), Some(parent)) => {
                suffix.push(name);
                current = parent.to_path_buf();
            }
            _ => return path.to_path_buf(),
        }
    }
}

fn validate_output_dir(
    output_dir: &Path,
    output_cdb_path: &Path,
    sources: &[MergeSourceContext],
    include_images: bool,
    include_scripts: bool,
) -> Result<(), String> {
    let normalized_output_dir = normalize_for_compare(output_dir);
    let normalized_output_cdb = normalize_for_compare(output_cdb_path);
    let normalized_output_pics = normalized_output_dir.join("pics");
    let normalized_output_script = normalized_output_dir.join("script");

    for source in sources {
        let normalized_source_dir = normalize_for_compare(&source.dir);
        let normalized_source_cdb = normalize_for_compare(Path::new(&source.path));

        if paths_equal(&normalized_output_cdb, &normalized_source_cdb) {
            return Err(format!(
                "Output CDB cannot overwrite a source CDB: {}",
                source.path
            ));
        }

        if paths_equal(&normalized_output_dir, &normalized_source_dir) {
            return Err(format!(
                "Output folder cannot be the same as a source project folder: {}",
                source.dir.to_string_lossy()
            ));
        }

        let source_pics = normalized_source_dir.join("pics");
        let source_script = normalized_source_dir.join("script");
        if path_is_same_or_inside(&normalized_output_dir, &source_pics)
            || path_is_same_or_inside(&normalized_output_dir, &source_script)
        {
            return Err(format!(
                "Output folder cannot overlap a source asset folder (pics/script): {}",
                source.dir.to_string_lossy()
            ));
        }

        if (include_images && path_is_same_or_inside(&normalized_source_dir, &normalized_output_pics))
            || (include_scripts
                && path_is_same_or_inside(&normalized_source_dir, &normalized_output_script))
        {
            return Err(format!(
                "Output asset folder (pics/script) would overwrite source project folder: {}",
                source.dir.to_string_lossy()
            ));
        }
    }
    Ok(())
}

fn is_skippable_scan_dir(path: &Path) -> bool {
    path.file_name()
        .and_then(|value| value.to_str())
        .map(|name| name.starts_with('.'))
        .unwrap_or(false)
}

fn is_internal_temp_cdb(path: &Path) -> bool {
    path.file_name()
        .and_then(|value| value.to_str())
        .map(|name| name.starts_with(".__dataeditory-"))
        .unwrap_or(false)
}

pub fn collect_merge_sources_from_folder(
    directory_path: &str,
) -> Result<Vec<MergeSourceItemDto>, String> {
    let root = PathBuf::from(directory_path);
    if !root.exists() || !root.is_dir() {
        return Err("Selected path is not a folder".to_string());
    }

    let mut pending_dirs = vec![root.clone()];
    let mut sources = Vec::new();
    while let Some(project_path) = pending_dirs.pop() {
        let is_root = project_path == root;
        let read_dir = match fs::read_dir(&project_path) {
            Ok(iter) => iter,
            Err(err) if is_root => return Err(err.to_string()),
            Err(_) => continue,
        };
        let mut entries = read_dir.flatten().collect::<Vec<_>>();
        entries.sort_by_key(|entry| entry.path());

        for entry in entries {
            let Ok(file_type) = entry.file_type() else {
                continue;
            };
            if file_type.is_symlink() {
                continue;
            }
            let cdb_path = entry.path();
            if file_type.is_dir() {
                if !is_skippable_scan_dir(&cdb_path) {
                    pending_dirs.push(cdb_path);
                }
                continue;
            }
            if !file_type.is_file() || !is_cdb_file(&cdb_path) || is_internal_temp_cdb(&cdb_path) {
                continue;
            }

            let Ok(card_total) = cdb_repository::count_cards_from_path(&cdb_path) else {
                continue;
            };
            sources.push(MergeSourceItemDto {
                path: cdb_path.to_string_lossy().to_string(),
                name: cdb_path
                    .file_name()
                    .and_then(|value| value.to_str())
                    .map(ToOwned::to_owned)
                    .unwrap_or_else(|| "unknown.cdb".to_string()),
                project_dir: project_path.to_string_lossy().to_string(),
                card_total,
            });
        }
    }

    Ok(sources)
}

pub fn analyze_cdb_merge_paths(
    source_paths: &[String],
    include_images: bool,
    include_scripts: bool,
) -> Result<AnalyzeCdbMergeResponse, String> {
    let plan = build_merge_plan(source_paths, include_images, include_scripts)?;
    Ok(build_analysis_response(&plan))
}

pub fn execute_cdb_merge_with_progress(
    request: ExecuteCdbMergeRequest,
    progress: &mut dyn FnMut(TaskProgressPayload),
) -> Result<ExecuteCdbMergeResponse, String> {
    let plan = build_merge_plan(
        &request.source_paths,
        request.include_images,
        request.include_scripts,
    )?;
    let (output_dir, output_cdb_path) = resolve_output_layout(&request)?;
    validate_output_dir(
        &output_dir,
        &output_cdb_path,
        &plan.sources,
        request.include_images,
        request.include_scripts,
    )?;
    ensure_dir(&output_dir)?;

    // Load full cards one source at a time and keep only that source's
    // winners, so at most one complete source is resident besides the result.
    let mut merged_by_code: HashMap<u32, CardDto> =
        HashMap::with_capacity(plan.merged_cards.len());
    for (source_index, source) in plan.sources.iter().enumerate() {
        for card in cdb_repository::load_all_cards_from_path(Path::new(&source.path))? {
            if plan.winning_card_source_by_code.get(&card.code) == Some(&source_index) {
                merged_by_code.insert(card.code, card);
            }
        }
    }
    let merged_cards: Vec<CardDto> = plan
        .merged_cards
        .iter()
        .filter_map(|summary| merged_by_code.remove(&summary.0))
        .collect();

    ensure_parent_dir(&output_cdb_path)?;

    let stage_dir = build_stage_dir(&output_cdb_path, "merge")?;
    ensure_dir(&stage_dir)?;
    let mut stage_guard = StageDirGuard::new(stage_dir.clone());
    let staged_cdb_path = stage_dir.join(
        output_cdb_path
            .file_name()
            .ok_or_else(|| "Unable to resolve output file name".to_string())?,
    );

    let staged_pics_dir = stage_dir.join("pics");
    let staged_field_pics_dir = staged_pics_dir.join("field");
    let staged_script_dir = stage_dir.join("script");

    let main_image_total = if request.include_images {
        plan.winning_main_image_source_by_code.len()
    } else {
        0
    };
    let field_image_total = if request.include_images {
        plan.merged_cards
            .iter()
            .filter(|card| {
                summary_has_field_subtype(card)
                    && plan
                        .winning_field_image_source_by_code
                        .contains_key(&card.0)
            })
            .count()
    } else {
        0
    };
    let script_total = if request.include_scripts {
        plan.winning_script_source_by_code.len()
    } else {
        0
    };
    let total_steps = 1 + main_image_total + field_image_total + script_total + 1;
    let mut completed_steps = 0_usize;
    let mut throttled = ThrottledProgressEmitter::new("merge", progress);
    throttled.emit("merging", completed_steps, total_steps);

    cdb_repository::recreate_cdb_with_cards(&staged_cdb_path, &merged_cards)?;
    completed_steps += 1;
    throttled.emit("merging", completed_steps, total_steps);

    if request.include_images {
        for card in &plan.merged_cards {
            let code = card.0;
            if let Some(&winner_index) = plan.winning_main_image_source_by_code.get(&code) {
                let winner_dir = &plan.sources[winner_index].dir;
                if let Some(source) = find_card_image_path(winner_dir, code, false) {
                    if let Some(destination) = source.file_name().map(|name| staged_pics_dir.join(name)) {
                        let _ = copy_if_exists(&source, &destination)?;
                    }
                }
                completed_steps += 1;
                throttled.emit("merging", completed_steps, total_steps);
            }

            if summary_has_field_subtype(card) {
                if let Some(&winner_index) = plan.winning_field_image_source_by_code.get(&code) {
                    let winner_dir = &plan.sources[winner_index].dir;
                    if let Some(source) = find_card_image_path(winner_dir, code, true) {
                        if let Some(destination) = source
                            .file_name()
                            .map(|name| staged_field_pics_dir.join(name))
                        {
                            let _ = copy_if_exists(&source, &destination)?;
                        }
                    }
                    completed_steps += 1;
                    throttled.emit("merging", completed_steps, total_steps);
                }
            }
        }
    }

    if request.include_scripts {
        for card in &plan.merged_cards {
            let code = card.0;
            if let Some(&winner_index) = plan.winning_script_source_by_code.get(&code) {
                let winner_dir = &plan.sources[winner_index].dir;
                let _ = copy_if_exists(
                    &script_path(winner_dir, code),
                    &staged_script_dir.join(format!("c{code}.lua")),
                )?;
                completed_steps += 1;
                throttled.emit("merging", completed_steps, total_steps);
            }
        }
    }

    let target_pics_dir = output_dir.join("pics");
    let target_script_dir = output_dir.join("script");
    let backup_cdb_path = output_dir.join(".__dataeditory-merge-backup.cdb");
    let backup_pics_dir = output_dir.join(".__dataeditory-merge-backup-pics");
    let backup_script_dir = output_dir.join(".__dataeditory-merge-backup-script");

    let mut moved_cdb = false;
    let mut moved_pics = false;
    let mut moved_scripts = false;

    let commit_result = (|| -> Result<(), String> {
        if output_cdb_path.exists() {
            if backup_cdb_path.exists() {
                fs::remove_file(&backup_cdb_path).map_err(|err| err.to_string())?;
            }
            rename_with_retry(&output_cdb_path, &backup_cdb_path)?;
        }

        if request.include_images && target_pics_dir.exists() {
            if backup_pics_dir.exists() {
                fs::remove_dir_all(&backup_pics_dir).map_err(|err| err.to_string())?;
            }
            rename_with_retry(&target_pics_dir, &backup_pics_dir)?;
        }

        if request.include_scripts && target_script_dir.exists() {
            if backup_script_dir.exists() {
                fs::remove_dir_all(&backup_script_dir).map_err(|err| err.to_string())?;
            }
            rename_with_retry(&target_script_dir, &backup_script_dir)?;
        }

        rename_with_retry(&staged_cdb_path, &output_cdb_path)?;
        moved_cdb = true;

        if request.include_images && staged_pics_dir.exists() {
            rename_with_retry(&staged_pics_dir, &target_pics_dir)?;
            moved_pics = true;
        }

        if request.include_scripts && staged_script_dir.exists() {
            rename_with_retry(&staged_script_dir, &target_script_dir)?;
            moved_scripts = true;
        }

        Ok(())
    })();

    if let Err(error) = commit_result {
        if moved_scripts {
            let _ = fs::remove_dir_all(&target_script_dir);
        }
        if moved_pics {
            let _ = fs::remove_dir_all(&target_pics_dir);
        }
        if moved_cdb {
            let _ = fs::remove_file(&output_cdb_path);
        }
        if backup_cdb_path.exists() {
            let _ = rename_with_retry(&backup_cdb_path, &output_cdb_path);
        }
        if backup_pics_dir.exists() {
            let _ = rename_with_retry(&backup_pics_dir, &target_pics_dir);
        }
        if backup_script_dir.exists() {
            let _ = rename_with_retry(&backup_script_dir, &target_script_dir);
        }
        stage_guard.cleanup();
        return Err(error);
    }

    completed_steps += 1;
    throttled.emit("committing", completed_steps, total_steps);

    if backup_cdb_path.exists() {
        let _ = fs::remove_file(&backup_cdb_path);
    }
    if backup_pics_dir.exists() {
        let _ = fs::remove_dir_all(&backup_pics_dir);
    }
    if backup_script_dir.exists() {
        let _ = fs::remove_dir_all(&backup_script_dir);
    }
    stage_guard.cleanup();

    Ok(ExecuteCdbMergeResponse {
        output_path: output_cdb_path.to_string_lossy().to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_helpers::{create_test_cdb, make_temp_dir};

    #[test]
    fn collect_merge_sources_recurses_into_nested_folders() {
        let root = make_temp_dir("merge-recursive");
        let nested = root.join("pack").join("sub");
        fs::create_dir_all(&nested).unwrap();
        let cdb_path = nested.join("cards.cdb");
        create_test_cdb(&cdb_path, &[(100, 0x1)]);

        let sources = collect_merge_sources_from_folder(root.to_str().unwrap()).unwrap();

        assert_eq!(sources.len(), 1);
        assert_eq!(sources[0].path, cdb_path.to_string_lossy());
        assert_eq!(sources[0].card_total, 1);
    }

    #[test]
    fn collect_merge_sources_skips_hidden_dirs_and_corrupt_cdbs() {
        let root = make_temp_dir("merge-skip-corrupt");
        let valid_dir = root.join("pack");
        let hidden_dir = root.join(".dey");
        fs::create_dir_all(&valid_dir).unwrap();
        fs::create_dir_all(&hidden_dir).unwrap();

        let valid_cdb = valid_dir.join("valid.cdb");
        create_test_cdb(&valid_cdb, &[(100, 0x1)]);
        fs::write(valid_dir.join("corrupt.cdb"), b"not a sqlite database").unwrap();
        fs::write(valid_dir.join(".__dataeditory-merge-backup.cdb"), b"temp").unwrap();
        create_test_cdb(&hidden_dir.join("ignored.cdb"), &[(200, 0x1)]);

        let sources = collect_merge_sources_from_folder(root.to_str().unwrap()).unwrap();

        assert_eq!(sources.len(), 1);
        assert_eq!(sources[0].path, valid_cdb.to_string_lossy());
        assert_eq!(sources[0].card_total, 1);
    }

    #[test]
    fn resolve_output_layout_wraps_explicit_output_path_in_same_name_folder() {
        let root = make_temp_dir("merge-output-path");
        let output_path = root.join("custom-name.cdb");

        let (output_dir, resolved) = resolve_output_layout(&ExecuteCdbMergeRequest {
            source_paths: Vec::new(),
            output_dir: root.to_string_lossy().to_string(),
            output_path: Some(output_path.to_string_lossy().to_string()),
            include_images: false,
            include_scripts: false,
        })
        .unwrap();

        assert_eq!(output_dir, root.join("custom-name"));
        assert_eq!(resolved, root.join("custom-name").join("custom-name.cdb"));
    }

    #[test]
    fn resolve_output_layout_reuses_existing_matching_parent_folder() {
        let root = make_temp_dir("merge-output-overwrite");
        let existing_dir = root.join("merged");
        fs::create_dir_all(&existing_dir).unwrap();
        let existing_cdb = existing_dir.join("merged.cdb");
        create_test_cdb(&existing_cdb, &[(100, 0x1)]);

        let (output_dir, resolved) = resolve_output_layout(&ExecuteCdbMergeRequest {
            source_paths: Vec::new(),
            output_dir: String::new(),
            output_path: Some(existing_cdb.to_string_lossy().to_string()),
            include_images: false,
            include_scripts: false,
        })
        .unwrap();

        assert_eq!(output_dir, existing_dir);
        assert_eq!(resolved, existing_cdb);
    }

    #[test]
    fn validate_output_dir_allows_dedicated_subfolder_beside_source_cdb() {
        let root = make_temp_dir("merge-output-subfolder");
        let source_dir = root.join("source");
        fs::create_dir_all(&source_dir).unwrap();
        let output_dir = source_dir.join("merged");
        let output_cdb = output_dir.join("merged.cdb");

        let source = MergeSourceContext {
            path: source_dir.join("cards.cdb").to_string_lossy().to_string(),
            name: "cards.cdb".to_string(),
            dir: source_dir.clone(),
            cards: Vec::new(),
            assets: MergeSourceAssetIndex {
                main_image_codes: HashSet::new(),
                field_image_codes: HashSet::new(),
                script_codes: HashSet::new(),
            },
        };

        validate_output_dir(&output_dir, &output_cdb, &[source], true, true).unwrap();
    }

    #[test]
    fn validate_output_dir_rejects_same_dir_and_asset_folder_overlap() {
        let root = make_temp_dir("merge-output-conflict");
        let source_dir = root.join("source");
        fs::create_dir_all(&source_dir).unwrap();

        let source = MergeSourceContext {
            path: source_dir.join("cards.cdb").to_string_lossy().to_string(),
            name: "cards.cdb".to_string(),
            dir: source_dir.clone(),
            cards: Vec::new(),
            assets: MergeSourceAssetIndex {
                main_image_codes: HashSet::new(),
                field_image_codes: HashSet::new(),
                script_codes: HashSet::new(),
            },
        };

        let same_err = validate_output_dir(
            &source_dir,
            &source_dir.join("merged.cdb"),
            std::slice::from_ref(&source),
            true,
            true,
        )
        .unwrap_err();
        assert!(same_err.contains("same as a source project folder"));

        let pics_dir = source_dir.join("pics");
        let pics_err = validate_output_dir(
            &pics_dir,
            &pics_dir.join("pics.cdb"),
            std::slice::from_ref(&source),
            true,
            true,
        )
        .unwrap_err();
        assert!(pics_err.contains("source asset folder"));

        let script_sub = source_dir.join("script").join("nested");
        let script_err = validate_output_dir(
            &script_sub,
            &script_sub.join("nested.cdb"),
            std::slice::from_ref(&source),
            true,
            true,
        )
        .unwrap_err();
        assert!(script_err.contains("source asset folder"));
    }

    #[test]
    fn execute_merge_into_same_parent_folder_as_sources_succeeds() {
        let root = make_temp_dir("merge-e2e-same-parent");
        let cdb_a = root.join("a.cdb");
        let cdb_b = root.join("b.cdb");
        create_test_cdb(&cdb_a, &[(100, 0x1), (200, 0x1)]);
        create_test_cdb(&cdb_b, &[(200, 0x2), (300, 0x1)]);

        let chosen_output = root.join("merged.cdb");
        let response = execute_cdb_merge_with_progress(
            ExecuteCdbMergeRequest {
                source_paths: vec![
                    cdb_a.to_string_lossy().to_string(),
                    cdb_b.to_string_lossy().to_string(),
                ],
                output_dir: String::new(),
                output_path: Some(chosen_output.to_string_lossy().to_string()),
                include_images: true,
                include_scripts: true,
            },
            &mut |_| {},
        )
        .unwrap();

        let expected_cdb = root.join("merged").join("merged.cdb");
        assert_eq!(PathBuf::from(&response.output_path), expected_cdb);
        assert!(expected_cdb.is_file());
        let cards = cdb_repository::load_all_cards_from_path(&expected_cdb).unwrap();
        assert_eq!(cards.len(), 3);
    }
}
