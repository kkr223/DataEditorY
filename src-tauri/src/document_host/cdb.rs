use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex},
};

use serde_json::{json, to_value, Value};

use crate::{
    models::cdb::CardDto,
    services::{assets::CardAssetIdChange, cdb_cards, cdb_session},
    session::cdb::{with_session_meta, OpenCdbSessions},
};

use super::{
    models::{CardCollectionCommand, CardCollectionQuery, CardSearchPage, ProviderCommandResult},
    search::compile_search,
};

#[derive(Clone)]
enum UndoEntry {
    Upsert {
        affected_ids: Vec<u32>,
        previous_cards: Vec<Option<CardDto>>,
        asset_change: Option<CardAssetIdChange>,
        id_change: Option<Value>,
    },
    Delete {
        cards: Vec<CardDto>,
        rolled_back_assets: Vec<CardAssetIdChange>,
    },
}

pub struct DocumentHostState {
    undo: Mutex<HashMap<String, VecDeque<UndoEntry>>>,
    pending_assets: Mutex<HashMap<String, Vec<(CardAssetIdChange, bool)>>>,
    /// Serializes mutations and undo per document so a failed undo cannot
    /// interleave with a newer command and corrupt the stack order.
    operations: Mutex<HashMap<String, Arc<Mutex<()>>>>,
}

impl DocumentHostState {
    pub fn new() -> Self {
        Self {
            undo: Mutex::new(HashMap::new()),
            pending_assets: Mutex::new(HashMap::new()),
            operations: Mutex::new(HashMap::new()),
        }
    }

    /// Per-document operation lock shared by `execute` and `undo`.
    fn operation_lock(&self, document_id: &str) -> Arc<Mutex<()>> {
        let mut locks = self
            .operations
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        locks
            .entry(document_id.to_string())
            .or_insert_with(|| Arc::new(Mutex::new(())))
            .clone()
    }

    /// Reverts uncommitted asset changes and drops all host state for the
    /// document. Every pending change is attempted even if earlier ones fail,
    /// and the state is always removed so a failed rollback cannot wedge the
    /// document open. The first error is reported.
    pub fn clear(&self, document_id: &str) -> Result<(), String> {
        let changes = self
            .pending_assets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(document_id)
            .unwrap_or_default();
        self.undo
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(document_id);
        self.operations
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(document_id);
        let mut first_error = None;
        // Only moves that are still applied need to be undone. A move that was
        // already rolled back by undo matches the last saved CDB state.
        for (assets, _applied) in changes.into_iter().rev().filter(|(_, applied)| *applied) {
            if let Err(error) = assets.rollback() {
                first_error.get_or_insert(error);
            }
        }
        first_error.map_or(Ok(()), Err)
    }

    /// Reverts uncommitted asset changes and clears host state for every tracked
    /// document (used as a last-resort safety net on process exit).
    pub fn clear_all(&self) {
        let mut ids: Vec<String> = self
            .pending_assets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .keys()
            .cloned()
            .collect();
        ids.extend(
            self.undo
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .keys()
                .cloned(),
        );
        ids.extend(
            self.operations
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .keys()
                .cloned(),
        );
        ids.sort();
        ids.dedup();
        for document_id in ids {
            if let Err(error) = self.clear(&document_id) {
                eprintln!("Failed to clear document host state for {document_id} on exit: {error}");
            }
        }
    }

    fn record_asset_change(&self, document_id: &str, change: CardAssetIdChange, applied: bool) {
        self.pending_assets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .entry(document_id.to_string())
            .or_default()
            .push((change, applied));
    }

    fn take_uncommitted_copied_assets(
        &self,
        document_id: &str,
        card_ids: &[u32],
    ) -> Vec<CardAssetIdChange> {
        let mut pending = self
            .pending_assets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(entries) = pending.get_mut(document_id) else {
            return Vec::new();
        };
        let mut matched = Vec::new();
        for (change, applied) in entries.iter_mut().rev() {
            if *applied && !change.remove_original && card_ids.contains(&change.target_id) {
                *applied = false;
                matched.push(change.clone());
            }
        }
        matched
    }

    fn commit_asset_changes(&self, document_id: &str) {
        self.pending_assets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(document_id);
        // Asset moves are now part of the saved file. Undoing card operations
        // afterwards must not move files back to their previous IDs.
        if let Some(stack) = self
            .undo
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .get_mut(document_id)
        {
            for entry in stack.iter_mut() {
                match entry {
                    UndoEntry::Upsert { asset_change, .. } => {
                        *asset_change = None;
                    }
                    UndoEntry::Delete {
                        rolled_back_assets, ..
                    } => {
                        rolled_back_assets.clear();
                    }
                }
            }
        }
    }
}

fn workspace_search_snapshot(
    sessions: &OpenCdbSessions,
    document_id: &str,
) -> Result<(Vec<CardDto>, String), String> {
    with_session_meta(sessions, document_id, |session| {
        let path = session
            .path
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .clone();
        let cdb = session.cdb.lock().unwrap_or_else(|p| p.into_inner());
        let cards = cdb
            .query_raw("1=1 ORDER BY datas.id", &HashMap::new())
            .map_err(|err| err.to_string())?;
        Ok((cards, path))
    })
}

pub fn query(
    sessions: &OpenCdbSessions,
    document_id: String,
    query: CardCollectionQuery,
) -> Result<Value, String> {
    match query {
        CardCollectionQuery::WorkspaceSearch { request } => {
            let (cards, path) = workspace_search_snapshot(sessions, &document_id)?;
            to_value(crate::services::workspace_search::search(
                cards, &path, request,
            )?)
            .map_err(|err| err.to_string())
        }
        CardCollectionQuery::WorkspaceReplacePreview { request } => {
            let (cards, path) = workspace_search_snapshot(sessions, &document_id)?;
            to_value(crate::services::workspace_replace::preview(
                cards, &path, request,
            )?)
            .map_err(|err| err.to_string())
        }
        CardCollectionQuery::Search {
            expression,
            page,
            page_size,
        } => {
            let compiled = compile_search(&expression)?;
            let response = cdb_cards::search_cards_page(
                sessions,
                crate::models::cdb::SearchCardsPageRequest {
                    tab_id: document_id,
                    where_clause: compiled.clause,
                    params: compiled.params,
                    page: Some(page),
                    page_size: Some(page_size),
                },
            )?;
            to_value(CardSearchPage {
                cards: response.cards,
                total: response.total,
            })
            .map_err(|err| err.to_string())
        }
        CardCollectionQuery::SearchAll { expression } => {
            let compiled = compile_search(&expression)?;
            to_value(cdb_cards::query_cards_raw(
                sessions,
                crate::models::cdb::QueryCardsRequest {
                    tab_id: document_id,
                    query_clause: format!("{} ORDER BY datas.id", compiled.clause),
                    params: compiled.params,
                },
            )?)
            .map_err(|err| err.to_string())
        }
        CardCollectionQuery::GetById { card_id } => {
            to_value(cdb_cards::get_card_by_id(sessions, document_id, card_id)?)
                .map_err(|err| err.to_string())
        }
        CardCollectionQuery::GetByIds { card_ids } => to_value(cdb_cards::get_cards_by_ids(
            sessions,
            crate::models::cdb::GetCardsByIdsRequest {
                tab_id: document_id,
                card_ids,
            },
        )?)
        .map_err(|err| err.to_string()),
        CardCollectionQuery::FindByNames { names } => {
            if names.is_empty() {
                return Ok(json!([]));
            }
            let mut params = HashMap::new();
            let placeholders = names
                .into_iter()
                .enumerate()
                .map(|(index, name)| {
                    let key = format!("name{index}");
                    params.insert(key.clone(), json!(name));
                    format!(":{key}")
                })
                .collect::<Vec<_>>();
            to_value(cdb_cards::query_cards_raw(
                sessions,
                crate::models::cdb::QueryCardsRequest {
                    tab_id: document_id,
                    query_clause: format!(
                        "texts.name IN ({}) ORDER BY datas.id",
                        placeholders.join(", ")
                    ),
                    params,
                },
            )?)
            .map_err(|err| err.to_string())
        }
        CardCollectionQuery::All => to_value(cdb_cards::query_cards_raw(
            sessions,
            crate::models::cdb::QueryCardsRequest {
                tab_id: document_id,
                query_clause: "1=1 ORDER BY datas.id".to_string(),
                params: HashMap::new(),
            },
        )?)
        .map_err(|err| err.to_string()),
    }
}

pub fn execute(
    state: &DocumentHostState,
    sessions: &OpenCdbSessions,
    document_id: String,
    command: CardCollectionCommand,
) -> Result<ProviderCommandResult, String> {
    let operation_lock = state.operation_lock(&document_id);
    let _operation_guard = operation_lock
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut value = None;
    match command {
        CardCollectionCommand::Upsert {
            cards,
            expected_cards,
        } => {
            let affected_ids = cards.iter().map(|card| card.code).collect::<Vec<_>>();
            let previous_cards = with_session_meta(sessions, &document_id, |session| {
                let mut cdb = session
                    .cdb
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner());
                let previous_by_id: HashMap<u32, CardDto> = cdb
                    .find_by_ids(&affected_ids)
                    .map_err(|err| err.to_string())?
                    .into_iter()
                    .map(|card| (card.code, card))
                    .collect();
                let previous = affected_ids
                    .iter()
                    .map(|id| previous_by_id.get(id).cloned())
                    .collect::<Vec<_>>();
                if let Some(expected) = &expected_cards {
                    if expected.len() != previous.len() {
                        return Err(
                            "Card preconditions do not match the requested cards".to_string()
                        );
                    }
                    for ((id, current), expected) in
                        affected_ids.iter().zip(&previous).zip(expected)
                    {
                        require_matching_card(*id, current.as_ref(), expected.as_ref())?;
                    }
                }
                // Check and write under one session lock, including the complete batch.
                cdb.add_cards(&cards).map_err(|err| err.to_string())?;
                Ok(previous)
            })?;
            push_undo(
                state,
                document_id,
                UndoEntry::Upsert {
                    affected_ids,
                    previous_cards,
                    asset_change: None,
                    id_change: None,
                },
            );
        }
        CardCollectionCommand::Delete { card_ids } => {
            // The service reads the undo snapshot and deletes under one session lock.
            let cards = cdb_cards::delete_cards(
                sessions,
                crate::models::cdb::DeleteCardsRequest {
                    tab_id: document_id.clone(),
                    card_ids: card_ids.clone(),
                },
            )?;
            let copied_assets = state.take_uncommitted_copied_assets(&document_id, &card_ids);
            let mut rolled_back_assets = Vec::new();
            for asset_change in copied_assets {
                if asset_change.rollback().is_ok() {
                    rolled_back_assets.push(asset_change);
                } else {
                    state.record_asset_change(&document_id, asset_change, true);
                }
            }
            push_undo(
                state,
                document_id,
                UndoEntry::Delete {
                    cards,
                    rolled_back_assets,
                },
            );
        }
        CardCollectionCommand::ReplaceCardId {
            card,
            original_card_id,
            remove_original,
            expected_target,
            copy_images,
            copy_scripts,
        } => {
            if card.code == original_card_id {
                return Err("Replacement card ID must differ from the original ID".to_string());
            }
            let affected_ids = vec![card.code, original_card_id];
            let (previous_cards, asset_change, id_change) =
                with_session_meta(sessions, &document_id, |session| {
                    let mut cdb = session
                        .cdb
                        .lock()
                        .unwrap_or_else(|poisoned| poisoned.into_inner());
                    let previous_by_id = cdb
                        .find_by_ids(&affected_ids)
                        .map_err(|err| err.to_string())?
                        .into_iter()
                        .map(|previous| (previous.code, previous))
                        .collect::<HashMap<_, _>>();
                    require_matching_card(
                        card.code,
                        previous_by_id.get(&card.code),
                        expected_target.as_ref(),
                    )?;
                    let previous_cards = affected_ids
                        .iter()
                        .map(|id| previous_by_id.get(id).cloned())
                        .collect::<Vec<_>>();
                    let cdb_path = session
                        .path
                        .lock()
                        .unwrap_or_else(|poisoned| poisoned.into_inner())
                        .clone();
                    let asset_change = CardAssetIdChange::apply(
                        &cdb_path,
                        original_card_id,
                        card.code,
                        remove_original,
                        remove_original || copy_images,
                        remove_original || copy_scripts,
                    )?;
                    let id_change = json!({
                        "originalCardId": original_card_id,
                        "newCardId": card.code,
                        "removeOriginal": remove_original,
                        "cdbPath": cdb_path,
                    });
                    let ids_to_delete = if remove_original {
                        vec![original_card_id]
                    } else {
                        vec![]
                    };
                    if let Err(error) = cdb.undo_modify(&[card], &ids_to_delete) {
                        asset_change.rollback()?;
                        return Err(error.to_string());
                    }
                    Ok((previous_cards, asset_change, id_change))
                })?;
            value = Some(json!({ "cardIdChange": id_change }));
            state.record_asset_change(&document_id, asset_change.clone(), true);
            push_undo(
                state,
                document_id,
                UndoEntry::Upsert {
                    affected_ids,
                    previous_cards,
                    asset_change: Some(asset_change),
                    id_change: Some(id_change),
                },
            );
        }
    }
    Ok(ProviderCommandResult {
        changed: true,
        value,
    })
}

fn require_matching_card(
    id: u32,
    current: Option<&CardDto>,
    expected: Option<&CardDto>,
) -> Result<(), String> {
    if expected.is_some_and(|card| card.code != id) || current != expected {
        return Err(format!(
            "Card {id} changed since it was reviewed. Review the current card before applying."
        ));
    }
    Ok(())
}

pub fn undo(
    state: &DocumentHostState,
    sessions: &OpenCdbSessions,
    document_id: String,
) -> Result<ProviderCommandResult, String> {
    let operation_lock = state.operation_lock(&document_id);
    let _operation_guard = operation_lock
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let entry = {
        let mut undo = state
            .undo
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        undo.get_mut(&document_id).and_then(VecDeque::pop_back)
    };
    let Some(entry) = entry else {
        return Ok(ProviderCommandResult {
            changed: false,
            value: None,
        });
    };

    let mut value = json!({ "undone": true });
    let result = (|| -> Result<(), String> {
        match entry.clone() {
            UndoEntry::Upsert {
                affected_ids,
                previous_cards,
                asset_change,
                id_change,
            } => {
                let cards_to_restore = previous_cards.iter().flatten().cloned().collect::<Vec<_>>();
                let ids_to_delete = affected_ids
                    .into_iter()
                    .zip(previous_cards)
                    .filter_map(|(card_id, previous)| previous.is_none().then_some(card_id))
                    .collect::<Vec<_>>();
                if let Some(assets) = &asset_change {
                    assets.rollback()?;
                }
                if let Err(error) = cdb_cards::undo_modify_operation(
                    sessions,
                    crate::models::cdb::UndoModifyOperationRequest {
                        tab_id: document_id.clone(),
                        cards_to_restore,
                        ids_to_delete,
                    },
                ) {
                    if let Some(assets) = &asset_change {
                        assets.reapply()?;
                    }
                    return Err(error);
                }
                if let Some(mut change) = id_change {
                    change["reversed"] = json!(true);
                    value["cardIdChange"] = change;
                }
                if let Some(assets) = asset_change {
                    state.record_asset_change(&document_id, assets, false);
                }
            }
            UndoEntry::Delete {
                cards,
                rolled_back_assets,
            } => {
                cdb_cards::modify_cards(
                    sessions,
                    crate::models::cdb::ModifyCardsRequest {
                        tab_id: document_id.clone(),
                        cards,
                    },
                )?;
                for assets in rolled_back_assets.into_iter().rev() {
                    if assets.reapply().is_ok() {
                        state.record_asset_change(&document_id, assets, true);
                    }
                }
            }
        }
        Ok(())
    })();
    if let Err(error) = result {
        push_undo(state, document_id, entry);
        return Err(error);
    }
    Ok(ProviderCommandResult {
        changed: true,
        value: Some(value),
    })
}

pub fn save(
    state: &DocumentHostState,
    sessions: &OpenCdbSessions,
    document_id: String,
    destination_uri: Option<String>,
) -> Result<String, String> {
    let path = cdb_session::save_cdb_tab_to(sessions, document_id.clone(), destination_uri)?;
    state.commit_asset_changes(&document_id);
    Ok(path)
}

fn push_undo(state: &DocumentHostState, document_id: String, entry: UndoEntry) {
    let mut undo = state
        .undo
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let stack = undo.entry(document_id).or_default();
    stack.push_back(entry);
    if stack.len() > 100 {
        stack.pop_front();
    }
}

#[cfg(test)]
mod tests {
    use std::{collections::HashMap, fs, sync::Mutex};

    use super::*;
    use crate::{
        document_host::models::{CardSearchExpression, CompareOperator, NumericField},
        services::cdb_session::open_cdb_tab_in_dir,
        test_helpers::{create_test_cdb, make_temp_dir},
    };

    #[test]
    fn alternate_artwork_upsert_copies_card_data_without_copying_assets() {
        let root = make_temp_dir("alternate-artwork");
        let source = root.join("cards.cdb");
        create_test_cdb(&source, &[(100, 1)]);
        let assets = ["script/c100.lua", "pics/100.jpg", "pics/field/100.png"];
        for asset in assets {
            let path = root.join(asset);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, b"original asset").unwrap();
        }
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "artwork".into(),
            source.to_string_lossy().into(),
        )
        .unwrap();
        let state = DocumentHostState::new();
        let original = cdb_cards::get_card_by_id(&sessions, "artwork".into(), 100)
            .unwrap()
            .unwrap();
        let alternate = CardDto {
            code: 101,
            alias: original.code,
            ..original.clone()
        };
        execute(
            &state,
            &sessions,
            "artwork".into(),
            CardCollectionCommand::Upsert {
                cards: vec![alternate.clone()],
                expected_cards: Some(vec![None]),
            },
        )
        .unwrap();
        assert_eq!(
            cdb_cards::get_card_by_id(&sessions, "artwork".into(), 101)
                .unwrap()
                .unwrap(),
            alternate
        );
        for asset in assets {
            assert_eq!(fs::read(root.join(asset)).unwrap(), b"original asset");
            assert!(!root.join(asset.replace("100", "101")).exists());
        }
        undo(&state, &sessions, "artwork".into()).unwrap();
        assert!(cdb_cards::get_card_by_id(&sessions, "artwork".into(), 101)
            .unwrap()
            .is_none());
        assert_eq!(
            cdb_cards::get_card_by_id(&sessions, "artwork".into(), 100)
                .unwrap()
                .unwrap(),
            original
        );
        drop(sessions);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn workspace_search_uses_unsaved_working_copy_and_original_script_directory() {
        let root = make_temp_dir("workspace-search-host");
        let source = root.join("cards.cdb");
        create_test_cdb(&source, &[(10, 1)]);
        fs::create_dir(root.join("script")).unwrap();
        fs::write(root.join("script/c10.lua"), "-- needle").unwrap();
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "search".into(),
            source.to_string_lossy().into(),
        )
        .unwrap();
        execute(
            &DocumentHostState::new(),
            &sessions,
            "search".into(),
            CardCollectionCommand::Upsert {
                cards: vec![CardDto {
                    code: 10,
                    name: "needle".into(),
                    ..Default::default()
                }],
                expected_cards: None,
            },
        )
        .unwrap();
        let result = query(
            &sessions,
            "search".into(),
            CardCollectionQuery::WorkspaceSearch {
                request: crate::services::workspace_search::WorkspaceSearchRequest {
                    text: "needle".into(),
                    case_sensitive: false,
                    regex: false,
                    search_cards: true,
                    search_scripts: true,
                    buffers: vec![],
                },
            },
        )
        .unwrap();
        assert_eq!(result["cards"][0]["cardId"], 10);
        assert_eq!(result["scripts"][0]["cardId"], 10);
        let mut target = result["cards"][0]["matches"][0].clone();
        target["cardId"] = json!(10);
        target["script"] = json!(false);
        let preview = query(
            &sessions,
            "search".into(),
            CardCollectionQuery::WorkspaceReplacePreview {
                request: serde_json::from_value(json!({
                    "text": "needle", "replacement": "updated", "regex": false,
                    "caseSensitive": false, "targets": [target], "buffers": [],
                }))
                .unwrap(),
            },
        )
        .unwrap();
        assert_eq!(preview["cards"][0]["after"]["name"], "updated");
        let unchanged = query(
            &sessions,
            "search".into(),
            CardCollectionQuery::GetById { card_id: 10 },
        )
        .unwrap();
        assert_eq!(unchanged["name"], "needle");
        execute(
            &DocumentHostState::new(),
            &sessions,
            "search".into(),
            CardCollectionCommand::Upsert {
                cards: vec![serde_json::from_value(preview["cards"][0]["after"].clone()).unwrap()],
                expected_cards: Some(vec![Some(
                    serde_json::from_value(preview["cards"][0]["before"].clone()).unwrap(),
                )]),
            },
        )
        .unwrap();
        let changed = query(
            &sessions,
            "search".into(),
            CardCollectionQuery::GetById { card_id: 10 },
        )
        .unwrap();
        assert_eq!(changed["name"], "updated");
        let original = ygopro_cdb_encode_rs::YgoProCdb::from_path(&source).unwrap();
        assert_ne!(original.find_by_id(10).unwrap().unwrap().name, "needle");
        drop(original);
        drop(sessions);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn search_all_returns_every_matching_card_in_id_order() {
        let root = make_temp_dir("search-all");
        let source_path = root.join("cards.cdb");
        let cards = (1..=450)
            .map(|code| (code, if code % 2 == 0 { 2 } else { 1 }))
            .collect::<Vec<_>>();
        create_test_cdb(&source_path, &cards);
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "search-all-test".to_string(),
            source_path.to_string_lossy().to_string(),
        )
        .expect("open test CDB");

        let value = query(
            &sessions,
            "search-all-test".to_string(),
            CardCollectionQuery::SearchAll {
                expression: CardSearchExpression::Compare {
                    field: NumericField::Type,
                    operator: CompareOperator::Eq,
                    value: 2,
                },
            },
        )
        .expect("query every matching card");
        let result = value.as_array().expect("searchAll returns an array");

        assert_eq!(result.len(), 225);
        assert_eq!(
            result.first().and_then(|card| card["code"].as_u64()),
            Some(2)
        );
        assert_eq!(
            result.last().and_then(|card| card["code"].as_u64()),
            Some(450)
        );

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn replacing_a_card_id_is_one_undoable_operation() {
        let root = make_temp_dir("replace-card-id");
        let source_path = root.join("cards.cdb");
        create_test_cdb(&source_path, &[(100, 1), (200, 2)]);
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "replace-test".to_string(),
            source_path.to_string_lossy().to_string(),
        )
        .expect("open test CDB");
        let state = DocumentHostState::new();

        execute(
            &state,
            &sessions,
            "replace-test".to_string(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto {
                    code: 200,
                    type_: 3,
                    ..Default::default()
                },
                original_card_id: 100,
                remove_original: true,
                expected_target: cdb_cards::get_card_by_id(&sessions, "replace-test".into(), 200)
                    .unwrap(),
                copy_images: true,
                copy_scripts: true,
            },
        )
        .expect("replace card ID");
        assert!(
            cdb_cards::get_card_by_id(&sessions, "replace-test".to_string(), 100)
                .expect("read original ID")
                .is_none()
        );
        assert_eq!(
            cdb_cards::get_card_by_id(&sessions, "replace-test".to_string(), 200)
                .expect("read replacement ID")
                .expect("replacement card")
                .type_,
            3
        );

        undo(&state, &sessions, "replace-test".to_string()).expect("undo replacement");
        assert_eq!(
            cdb_cards::get_card_by_id(&sessions, "replace-test".to_string(), 100)
                .expect("read restored original")
                .expect("restored original")
                .type_,
            1
        );
        assert_eq!(
            cdb_cards::get_card_by_id(&sessions, "replace-test".to_string(), 200)
                .expect("read restored target")
                .expect("restored target")
                .type_,
            2
        );
        assert!(
            !undo(&state, &sessions, "replace-test".to_string())
                .expect("second undo")
                .changed
        );

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn changing_card_id_moves_or_copies_assets_and_undo_restores_them() {
        for remove_original in [true, false] {
            let root = make_temp_dir("card-id-assets");
            let source_path = root.join("cards.cdb");
            create_test_cdb(&source_path, &[(100, 1)]);
            fs::create_dir_all(root.join("pics/field")).unwrap();
            fs::create_dir_all(root.join("script")).unwrap();
            fs::write(root.join("pics/100.jpg"), b"main image").unwrap();
            fs::write(root.join("pics/field/100.png"), b"field image").unwrap();
            fs::write(root.join("script/c100.lua"), b"-- script").unwrap();
            let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
            open_cdb_tab_in_dir(
                &sessions,
                &root.join("sessions"),
                "assets".into(),
                source_path.to_string_lossy().into(),
            )
            .unwrap();
            let state = DocumentHostState::new();
            let result = execute(
                &state,
                &sessions,
                "assets".into(),
                CardCollectionCommand::ReplaceCardId {
                    card: CardDto {
                        code: 200,
                        type_: 1,
                        ..Default::default()
                    },
                    original_card_id: 100,
                    remove_original,
                    expected_target: None,
                    copy_images: true,
                    copy_scripts: true,
                },
            )
            .unwrap();
            assert_eq!(
                result.value.unwrap()["cardIdChange"]["removeOriginal"],
                remove_original
            );
            for (old, new) in [
                ("pics/100.jpg", "pics/200.jpg"),
                ("pics/field/100.png", "pics/field/200.png"),
                ("script/c100.lua", "script/c200.lua"),
            ] {
                assert_eq!(root.join(old).exists(), !remove_original);
                assert!(root.join(new).is_file());
            }
            assert_eq!(
                cdb_cards::get_card_by_id(&sessions, "assets".into(), 100)
                    .unwrap()
                    .is_some(),
                !remove_original
            );
            assert!(cdb_cards::get_card_by_id(&sessions, "assets".into(), 200)
                .unwrap()
                .is_some());
            let reversed = undo(&state, &sessions, "assets".into()).unwrap();
            assert_eq!(reversed.value.unwrap()["cardIdChange"]["reversed"], true);
            assert_eq!(fs::read(root.join("pics/100.jpg")).unwrap(), b"main image");
            assert_eq!(
                fs::read(root.join("pics/field/100.png")).unwrap(),
                b"field image"
            );
            assert_eq!(
                fs::read(root.join("script/c100.lua")).unwrap(),
                b"-- script"
            );
            assert!(!root.join("pics/200.jpg").exists());
            assert!(!root.join("pics/field/200.png").exists());
            assert!(!root.join("script/c200.lua").exists());
            assert!(cdb_cards::get_card_by_id(&sessions, "assets".into(), 100)
                .unwrap()
                .is_some());
            assert!(cdb_cards::get_card_by_id(&sessions, "assets".into(), 200)
                .unwrap()
                .is_none());
            let _ = fs::remove_dir_all(root);
        }
    }

    #[test]
    fn unreviewed_or_changed_id_targets_leave_cards_and_assets_untouched() {
        let root = make_temp_dir("card-id-precondition");
        let source = root.join("cards.cdb");
        create_test_cdb(&source, &[(100, 1), (200, 2)]);
        fs::create_dir_all(root.join("pics")).unwrap();
        fs::write(root.join("pics/100.jpg"), b"original").unwrap();
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "guard".into(),
            source.to_string_lossy().into(),
        )
        .unwrap();
        let state = DocumentHostState::new();
        let actual = cdb_cards::get_card_by_id(&sessions, "guard".into(), 200)
            .unwrap()
            .unwrap();
        let mut stale = actual.clone();
        stale.type_ = 9;
        for expected in [None, Some(stale)] {
            for remove_original in [true, false] {
                let result = execute(
                    &state,
                    &sessions,
                    "guard".into(),
                    CardCollectionCommand::ReplaceCardId {
                        card: CardDto {
                            code: 200,
                            type_: 3,
                            ..Default::default()
                        },
                        original_card_id: 100,
                        remove_original,
                        expected_target: expected.clone(),
                        copy_images: true,
                        copy_scripts: true,
                    },
                );
                assert!(result.err().unwrap().contains("changed since"));
                assert_eq!(
                    cdb_cards::get_card_by_id(&sessions, "guard".into(), 100)
                        .unwrap()
                        .unwrap()
                        .type_,
                    1
                );
                assert_eq!(
                    cdb_cards::get_card_by_id(&sessions, "guard".into(), 200)
                        .unwrap()
                        .unwrap()
                        .type_,
                    2
                );
                assert_eq!(fs::read(root.join("pics/100.jpg")).unwrap(), b"original");
                assert!(!root.join("pics/200.jpg").exists());
                assert!(!undo(&state, &sessions, "guard".into()).unwrap().changed);
            }
        }
        drop(sessions);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn guarded_batch_rejects_all_cards_if_any_reviewed_snapshot_changed() {
        let root = make_temp_dir("batch-precondition");
        let source = root.join("cards.cdb");
        create_test_cdb(&source, &[(100, 1), (200, 2)]);
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "guard".into(),
            source.to_string_lossy().into(),
        )
        .unwrap();
        let state = DocumentHostState::new();
        let originals = [100, 200].map(|code| {
            cdb_cards::get_card_by_id(&sessions, "guard".into(), code)
                .unwrap()
                .unwrap()
        });
        let mut changed = originals.to_vec();
        changed[0].type_ = 3;
        changed[1].type_ = 4;
        let mut stale = originals[1].clone();
        stale.type_ = 9;
        for expected in [
            vec![Some(originals[0].clone()), Some(stale)],
            vec![Some(originals[0].clone()), None],
            vec![Some(originals[0].clone())],
        ] {
            assert!(execute(
                &state,
                &sessions,
                "guard".into(),
                CardCollectionCommand::Upsert {
                    cards: changed.clone(),
                    expected_cards: Some(expected),
                }
            )
            .is_err());
            for original in &originals {
                assert_eq!(
                    cdb_cards::get_card_by_id(&sessions, "guard".into(), original.code)
                        .unwrap()
                        .unwrap()
                        .type_,
                    original.type_
                );
            }
            assert!(!undo(&state, &sessions, "guard".into()).unwrap().changed);
        }
        execute(
            &state,
            &sessions,
            "guard".into(),
            CardCollectionCommand::Upsert {
                cards: changed.clone(),
                expected_cards: Some(originals.iter().cloned().map(Some).collect()),
            },
        )
        .unwrap();
        for card in &changed {
            assert_eq!(
                cdb_cards::get_card_by_id(&sessions, "guard".into(), card.code)
                    .unwrap()
                    .unwrap()
                    .type_,
                card.type_
            );
        }
        undo(&state, &sessions, "guard".into()).unwrap();
        for original in &originals {
            assert_eq!(
                cdb_cards::get_card_by_id(&sessions, "guard".into(), original.code)
                    .unwrap()
                    .unwrap()
                    .type_,
                original.type_
            );
        }
        drop(sessions);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn concurrent_guarded_writes_cannot_both_commit_the_same_baseline() {
        let root = make_temp_dir("concurrent-precondition");
        let source = root.join("cards.cdb");
        create_test_cdb(&source, &[(100, 1)]);
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "guard".into(),
            source.to_string_lossy().into(),
        )
        .unwrap();
        let state = DocumentHostState::new();
        let original = cdb_cards::get_card_by_id(&sessions, "guard".into(), 100)
            .unwrap()
            .unwrap();
        let barrier = std::sync::Barrier::new(2);
        let successes = std::thread::scope(|scope| {
            let handles: Vec<_> = [3, 4]
                .into_iter()
                .map(|type_| {
                    let state = &state;
                    let sessions = &sessions;
                    let original = &original;
                    let barrier = &barrier;
                    scope.spawn(move || {
                        barrier.wait();
                        execute(
                            state,
                            sessions,
                            "guard".into(),
                            CardCollectionCommand::Upsert {
                                cards: vec![CardDto {
                                    type_,
                                    ..original.clone()
                                }],
                                expected_cards: Some(vec![Some(original.clone())]),
                            },
                        )
                        .is_ok()
                    })
                })
                .collect();
            handles
                .into_iter()
                .map(|handle| usize::from(handle.join().unwrap()))
                .sum::<usize>()
        });
        assert_eq!(successes, 1);
        undo(&state, &sessions, "guard".into()).unwrap();
        assert_eq!(
            cdb_cards::get_card_by_id(&sessions, "guard".into(), 100)
                .unwrap()
                .unwrap()
                .type_,
            1
        );
        assert!(!undo(&state, &sessions, "guard".into()).unwrap().changed);
        drop(sessions);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn asset_collision_leaves_cards_and_source_assets_unchanged() {
        let root = make_temp_dir("card-id-collision");
        let source_path = root.join("cards.cdb");
        create_test_cdb(&source_path, &[(100, 1)]);
        fs::create_dir_all(root.join("pics")).unwrap();
        fs::create_dir_all(root.join("script")).unwrap();
        fs::write(root.join("pics/100.jpg"), b"original").unwrap();
        fs::write(root.join("script/c100.lua"), b"original script").unwrap();
        fs::write(root.join("script/c200.lua"), b"existing target").unwrap();
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "collision".into(),
            source_path.to_string_lossy().into(),
        )
        .unwrap();
        let state = DocumentHostState::new();
        assert!(execute(
            &state,
            &sessions,
            "collision".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto {
                    code: 200,
                    ..Default::default()
                },
                original_card_id: 100,
                remove_original: true,
                expected_target: None,
                copy_images: true,
                copy_scripts: true,
            }
        )
        .is_err());
        assert_eq!(fs::read(root.join("pics/100.jpg")).unwrap(), b"original");
        assert!(!root.join("pics/200.jpg").exists());
        assert_eq!(
            fs::read(root.join("script/c200.lua")).unwrap(),
            b"existing target"
        );
        assert!(
            cdb_cards::get_card_by_id(&sessions, "collision".into(), 100)
                .unwrap()
                .is_some()
        );
        assert!(
            cdb_cards::get_card_by_id(&sessions, "collision".into(), 200)
                .unwrap()
                .is_none()
        );
        assert!(!undo(&state, &sessions, "collision".into()).unwrap().changed);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn deleting_multiple_cards_is_one_undoable_operation() {
        let root = make_temp_dir("multi-delete");
        let source_path = root.join("cards.cdb");
        create_test_cdb(&source_path, &[(100, 1), (200, 1), (300, 1)]);
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "delete".into(),
            source_path.to_string_lossy().into(),
        )
        .unwrap();
        let state = DocumentHostState::new();
        execute(
            &state,
            &sessions,
            "delete".into(),
            CardCollectionCommand::Delete {
                card_ids: vec![100, 200],
            },
        )
        .unwrap();
        for code in [100, 200] {
            assert!(cdb_cards::get_card_by_id(&sessions, "delete".into(), code)
                .unwrap()
                .is_none());
        }
        assert!(cdb_cards::get_card_by_id(&sessions, "delete".into(), 300)
            .unwrap()
            .is_some());
        undo(&state, &sessions, "delete".into()).unwrap();
        for code in [100, 200, 300] {
            assert!(cdb_cards::get_card_by_id(&sessions, "delete".into(), code)
                .unwrap()
                .is_some());
        }
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn discarding_workspace_restores_asset_names_to_the_last_saved_card_id() {
        for remove_original in [true, false] {
            for saved in [true, false] {
                for undone in [true, false] {
                    let root = make_temp_dir("card-id-discard");
                    let source_path = root.join("cards.cdb");
                    create_test_cdb(&source_path, &[(100, 1)]);
                    fs::create_dir_all(root.join("pics")).unwrap();
                    fs::write(root.join("pics/100.jpg"), b"image").unwrap();
                    let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
                    open_cdb_tab_in_dir(
                        &sessions,
                        &root.join("sessions"),
                        "discard".into(),
                        source_path.to_string_lossy().into(),
                    )
                    .unwrap();
                    let state = DocumentHostState::new();
                    execute(
                        &state,
                        &sessions,
                        "discard".into(),
                        CardCollectionCommand::ReplaceCardId {
                            card: CardDto {
                                code: 200,
                                ..Default::default()
                            },
                            original_card_id: 100,
                            remove_original,
                            expected_target: None,
                            copy_images: true,
                            copy_scripts: true,
                        },
                    )
                    .unwrap();
                    if saved {
                        save(&state, &sessions, "discard".into(), None).unwrap();
                    }
                    if undone {
                        undo(&state, &sessions, "discard".into()).unwrap();
                    }
                    state.clear("discard").unwrap();
                    assert_eq!(
                        root.join("pics/100.jpg").exists(),
                        !saved || !remove_original
                    );
                    assert_eq!(root.join("pics/200.jpg").exists(), saved);
                    cdb_session::close_cdb_tab(&sessions, "discard".into()).unwrap();
                    open_cdb_tab_in_dir(
                        &sessions,
                        &root.join("sessions"),
                        "reload".into(),
                        source_path.to_string_lossy().into(),
                    )
                    .unwrap();
                    assert_eq!(
                        cdb_cards::get_card_by_id(&sessions, "reload".into(), 100)
                            .unwrap()
                            .is_some(),
                        !saved || !remove_original
                    );
                    assert_eq!(
                        cdb_cards::get_card_by_id(&sessions, "reload".into(), 200)
                            .unwrap()
                            .is_some(),
                        saved
                    );
                    let _ = fs::remove_dir_all(root);
                }
            }
        }
    }

    #[test]
    fn deleted_cdb_metadata_does_not_reserve_ids_in_a_sibling_cdb() {
        let root = make_temp_dir("deleted-cdb-metadata");
        let first = root.join("a.cdb");
        let second = root.join("b.cdb");
        create_test_cdb(&first, &[(200, 1)]);
        crate::services::metadata::save_workspace_metadata(
            first.to_string_lossy().into(),
            json!({"ui":{"cardExplorer":{"selectedId":200}},
                "image":{"perCard":{"200":{"form":{"name":"Old A"}}}}}),
            None,
        ).unwrap();
        let old_metadata = fs::read(root.join(".dey/a.workspace.json")).unwrap();
        fs::remove_file(&first).unwrap();
        create_test_cdb(&second, &[(100, 1)]);
        let second_metadata = crate::services::metadata::load_workspace_metadata(
            second.to_string_lossy().into(),
        ).unwrap();
        assert!(second_metadata["image"].get("perCard").is_none());
        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions, &root.join("sessions"), "b".into(), second.to_string_lossy().into(),
        ).unwrap();
        let state = DocumentHostState::new();
        execute(
            &state, &sessions, "b".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto { code: 200, name: "New B".into(), ..Default::default() },
                original_card_id: 100,
                remove_original: false,
                expected_target: None,
                copy_images: true,
                copy_scripts: true,
            },
        ).unwrap();
        save(&state, &sessions, "b".into(), None).unwrap();
        state.clear("b").unwrap();
        cdb_session::close_cdb_tab(&sessions, "b".into()).unwrap();
        open_cdb_tab_in_dir(
            &sessions, &root.join("sessions"), "reopened".into(), second.to_string_lossy().into(),
        ).unwrap();
        let card = cdb_cards::get_card_by_id(&sessions, "reopened".into(), 200).unwrap().unwrap();
        assert_eq!(card.name, "New B");
        assert_eq!(fs::read(root.join(".dey/a.workspace.json")).unwrap(), old_metadata);
        cdb_session::close_cdb_tab(&sessions, "reopened".into()).unwrap();
        drop(sessions);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn save_as_then_delete_allows_saving_at_the_same_id_again() {
        let root = make_temp_dir("save-as-delete-resave");
        let source_path = root.join("cards.cdb");
        create_test_cdb(&source_path, &[(100, 1)]);
        fs::create_dir_all(root.join("pics")).unwrap();
        fs::create_dir_all(root.join("script")).unwrap();
        fs::write(root.join("pics/100.jpg"), b"art-100").unwrap();
        fs::write(root.join("script/c100.lua"), b"script-100").unwrap();

        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "doc".into(),
            source_path.to_string_lossy().into(),
        )
        .unwrap();
        let state = DocumentHostState::new();

        // 1. Save As 100 -> 101
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto {
                    code: 101,
                    name: "Copy 1".into(),
                    ..Default::default()
                },
                original_card_id: 100,
                remove_original: false,
                expected_target: None,
                copy_images: true,
                copy_scripts: true,
            },
        )
        .unwrap();
        assert!(root.join("pics/101.jpg").is_file());
        assert!(root.join("script/c101.lua").is_file());

        // 2. Delete 101 -> uncommitted copied assets are also cleaned up
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::Delete {
                card_ids: vec![101],
            },
        )
        .unwrap();
        assert!(!root.join("pics/101.jpg").exists());
        assert!(!root.join("script/c101.lua").exists());

        // 3. Save As 100 -> 101 again succeeds
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto {
                    code: 101,
                    name: "Copy 2".into(),
                    ..Default::default()
                },
                original_card_id: 100,
                remove_original: false,
                expected_target: None,
                copy_images: true,
                copy_scripts: true,
            },
        )
        .unwrap();
        assert_eq!(
            cdb_cards::get_card_by_id(&sessions, "doc".into(), 101)
                .unwrap()
                .unwrap()
                .name,
            "Copy 2"
        );
        assert_eq!(fs::read(root.join("pics/101.jpg")).unwrap(), b"art-100");

        // 4. Delete 101 and move 100 -> 101 (remove_original: true) also succeeds
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::Delete {
                card_ids: vec![101],
            },
        )
        .unwrap();
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto {
                    code: 101,
                    name: "Moved".into(),
                    ..Default::default()
                },
                original_card_id: 100,
                remove_original: true,
                expected_target: None,
                copy_images: true,
                copy_scripts: true,
            },
        )
        .unwrap();
        assert!(cdb_cards::get_card_by_id(&sessions, "doc".into(), 100).unwrap().is_none());
        assert_eq!(
            cdb_cards::get_card_by_id(&sessions, "doc".into(), 101)
                .unwrap()
                .unwrap()
                .name,
            "Moved"
        );

        cdb_session::close_cdb_tab(&sessions, "doc".into()).unwrap();
        drop(sessions);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn save_as_preserves_preexisting_target_assets_after_commit_and_delete() {
        let root = make_temp_dir("save-as-preserves-committed-assets");
        let source_path = root.join("cards.cdb");
        create_test_cdb(&source_path, &[(100, 1)]);
        fs::create_dir_all(root.join("pics")).unwrap();
        fs::write(root.join("pics/100.jpg"), b"art-100").unwrap();

        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "doc".into(),
            source_path.to_string_lossy().into(),
        )
        .unwrap();
        let state = DocumentHostState::new();

        // Save As 100 -> 101 and commit CDB so pics/101.jpg becomes committed.
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto {
                    code: 101,
                    name: "Committed Copy".into(),
                    ..Default::default()
                },
                original_card_id: 100,
                remove_original: false,
                expected_target: None,
                copy_images: true,
                copy_scripts: true,
            },
        )
        .unwrap();
        save(&state, &sessions, "doc".into(), None).unwrap();

        // Customize pics/101.jpg and delete card 101.
        fs::write(root.join("pics/101.jpg"), b"custom-101").unwrap();
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::Delete {
                card_ids: vec![101],
            },
        )
        .unwrap();
        assert_eq!(fs::read(root.join("pics/101.jpg")).unwrap(), b"custom-101");

        // Save As 100 -> 101 again must succeed and keep the existing custom asset.
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto {
                    code: 101,
                    name: "Re-saved Copy".into(),
                    ..Default::default()
                },
                original_card_id: 100,
                remove_original: false,
                expected_target: None,
                copy_images: true,
                copy_scripts: true,
            },
        )
        .unwrap();
        assert_eq!(
            cdb_cards::get_card_by_id(&sessions, "doc".into(), 101)
                .unwrap()
                .unwrap()
                .name,
            "Re-saved Copy"
        );
        assert_eq!(fs::read(root.join("pics/101.jpg")).unwrap(), b"custom-101");

        // Undoing the re-save must not delete the pre-existing custom asset.
        undo(&state, &sessions, "doc".into()).unwrap();
        assert!(cdb_cards::get_card_by_id(&sessions, "doc".into(), 101).unwrap().is_none());
        assert_eq!(fs::read(root.join("pics/101.jpg")).unwrap(), b"custom-101");

        cdb_session::close_cdb_tab(&sessions, "doc".into()).unwrap();
        drop(sessions);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn save_as_respects_copy_images_and_copy_scripts_flags() {
        let root = make_temp_dir("save-as-asset-toggles");
        let source_path = root.join("cards.cdb");
        create_test_cdb(&source_path, &[(100, 1)]);
        fs::create_dir_all(root.join("pics")).unwrap();
        fs::create_dir_all(root.join("script")).unwrap();
        fs::write(root.join("pics/100.jpg"), b"art-100").unwrap();
        fs::write(root.join("script/c100.lua"), b"script-100").unwrap();

        let sessions = OpenCdbSessions(Mutex::new(HashMap::new()));
        open_cdb_tab_in_dir(
            &sessions,
            &root.join("sessions"),
            "doc".into(),
            source_path.to_string_lossy().into(),
        )
        .unwrap();
        let state = DocumentHostState::new();

        // Neither image nor script
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto { code: 101, ..Default::default() },
                original_card_id: 100,
                remove_original: false,
                expected_target: None,
                copy_images: false,
                copy_scripts: false,
            },
        )
        .unwrap();
        assert!(!root.join("pics/101.jpg").exists());
        assert!(!root.join("script/c101.lua").exists());

        // Image only
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto { code: 102, ..Default::default() },
                original_card_id: 100,
                remove_original: false,
                expected_target: None,
                copy_images: true,
                copy_scripts: false,
            },
        )
        .unwrap();
        assert!(root.join("pics/102.jpg").is_file());
        assert!(!root.join("script/c102.lua").exists());

        // Script only
        execute(
            &state,
            &sessions,
            "doc".into(),
            CardCollectionCommand::ReplaceCardId {
                card: CardDto { code: 103, ..Default::default() },
                original_card_id: 100,
                remove_original: false,
                expected_target: None,
                copy_images: false,
                copy_scripts: true,
            },
        )
        .unwrap();
        assert!(!root.join("pics/103.jpg").exists());
        assert!(root.join("script/c103.lua").is_file());

        cdb_session::close_cdb_tab(&sessions, "doc".into()).unwrap();
        drop(sessions);
        let _ = fs::remove_dir_all(root);
    }

}
