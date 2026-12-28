use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::models::cdb::CardDto;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderOpenRequest {
    pub provider_id: String,
    pub document_id: String,
    pub type_id: String,
    pub source_uri: Option<String>,
    #[serde(default)]
    pub create: bool,
    pub input: Option<Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderOpenResponse {
    pub title: String,
    pub metadata: Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderQueryRequest {
    pub provider_id: String,
    pub document_id: String,
    pub query: CardCollectionQuery,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderExecuteRequest {
    pub provider_id: String,
    pub document_id: String,
    pub command: CardCollectionCommand,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderDocumentRequest {
    pub provider_id: String,
    pub document_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderSaveRequest {
    pub provider_id: String,
    pub document_id: String,
    pub destination_uri: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderSaveResponse {
    pub source_uri: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderCommandResult {
    pub changed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<Value>,
}

#[derive(Debug, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum CardCollectionQuery {
    WorkspaceSearch {
        request: crate::services::workspace_search::WorkspaceSearchRequest,
    },
    WorkspaceReplacePreview {
        request: crate::services::workspace_replace::WorkspaceReplaceRequest,
    },
    Search {
        expression: CardSearchExpression,
        page: u32,
        page_size: u32,
    },
    SearchAll {
        expression: CardSearchExpression,
    },
    GetById {
        card_id: u32,
    },
    GetByIds {
        card_ids: Vec<u32>,
    },
    FindByNames {
        names: Vec<String>,
    },
    All,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CardSearchPage {
    pub cards: Vec<CardDto>,
    pub total: u32,
}

#[allow(clippy::large_enum_variant)]
#[derive(Debug, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum CardCollectionCommand {
    Upsert {
        cards: Vec<CardDto>,
        #[serde(default)]
        expected_cards: Option<Vec<Option<CardDto>>>,
    },
    Delete {
        card_ids: Vec<u32>,
    },
    ReplaceCardId {
        card: CardDto,
        original_card_id: u32,
        #[serde(default = "default_true")]
        remove_original: bool,
        #[serde(default)]
        expected_target: Option<CardDto>,
        #[serde(default = "default_true")]
        copy_images: bool,
        #[serde(default = "default_true")]
        copy_scripts: bool,
    },
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum CardSearchExpression {
    All,
    And {
        expressions: Vec<CardSearchExpression>,
    },
    Or {
        expressions: Vec<CardSearchExpression>,
    },
    Not {
        expression: Box<CardSearchExpression>,
    },
    TextContains {
        field: TextField,
        value: String,
    },
    OrderedTextContains {
        field: TextField,
        values: Vec<String>,
    },
    IdPrefix {
        value: String,
    },
    Compare {
        field: NumericField,
        operator: CompareOperator,
        value: i64,
    },
    MaskContains {
        field: MaskField,
        value: i64,
    },
    MaskExcludes {
        field: MaskField,
        value: i64,
    },
    SetcodeContains {
        value: i64,
    },
    InIds {
        values: Vec<u32>,
    },
    RuleCompare {
        left: CardRuleOperand,
        operator: CompareOperator,
        right: CardRuleOperand,
    },
    RuleMaskContains {
        field: MaskField,
        operand: CardRuleOperand,
    },
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum CardRuleOperand {
    Field { field: NumericField },
    Value { value: i64 },
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TextField {
    Name,
    Desc,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NumericField {
    Id,
    Alias,
    Atk,
    Def,
    Level,
    Ot,
    Lscale,
    Rscale,
    Attribute,
    Race,
    Type,
    LinkMarker,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MaskField {
    Attribute,
    Race,
    Type,
    LinkMarker,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CompareOperator {
    Eq,
    Ne,
    Gt,
    Gte,
    Lt,
    Lte,
}

#[cfg(test)]
mod tests {
    use super::{CardCollectionCommand, CardCollectionQuery};
    use crate::models::cdb::CardDto;
    use serde_json::json;

    #[test]
    fn card_collection_query_accepts_frontend_camel_case_fields() {
        let search: CardCollectionQuery = serde_json::from_value(json!({
            "kind": "search",
            "expression": { "kind": "all" },
            "page": 1,
            "pageSize": 50
        }))
        .expect("search query should deserialize");
        assert!(matches!(
            search,
            CardCollectionQuery::Search { page_size: 50, .. }
        ));

        let search_all: CardCollectionQuery = serde_json::from_value(json!({
            "kind": "searchAll",
            "expression": { "kind": "all" }
        }))
        .expect("searchAll query should deserialize");
        assert!(matches!(search_all, CardCollectionQuery::SearchAll { .. }));

        let get_by_id: CardCollectionQuery = serde_json::from_value(json!({
            "kind": "getById",
            "cardId": 483
        }))
        .expect("getById query should deserialize");
        assert!(matches!(
            get_by_id,
            CardCollectionQuery::GetById { card_id: 483 }
        ));

        let get_by_ids: CardCollectionQuery = serde_json::from_value(json!({
            "kind": "getByIds",
            "cardIds": [483, 2511]
        }))
        .expect("getByIds query should deserialize");
        assert!(
            matches!(get_by_ids, CardCollectionQuery::GetByIds { card_ids } if card_ids.len() == 2)
        );
    }

    #[test]
    fn card_collection_command_accepts_frontend_camel_case_fields() {
        let delete: CardCollectionCommand = serde_json::from_value(json!({
            "kind": "delete",
            "cardIds": [483]
        }))
        .expect("delete command should deserialize");
        assert!(
            matches!(delete, CardCollectionCommand::Delete { card_ids } if card_ids == vec![483])
        );

        let replace: CardCollectionCommand = serde_json::from_value(json!({
            "kind": "replaceCardId",
            "card": {
                "code": 200,
                "alias": 0,
                "setcode": [],
                "type": 0,
                "attack": 0,
                "defense": 0,
                "level": 0,
                "race": 0,
                "attribute": 0,
                "category": 0,
                "ot": 0,
                "name": "",
                "desc": "",
                "strings": [],
                "lscale": 0,
                "rscale": 0,
                "linkMarker": 0,
                "ruleCode": 0
            },
            "originalCardId": 100
        }))
        .expect("replace card id command should deserialize");
        assert!(matches!(
            replace,
            CardCollectionCommand::ReplaceCardId {
                card,
                original_card_id,
                remove_original,
                expected_target,
                copy_images,
                copy_scripts,
            }
                if card.code == 200
                    && original_card_id == 100
                    && remove_original
                    && expected_target.is_none()
                    && copy_images
                    && copy_scripts
        ));

        let snapshot = CardDto {
            code: 200,
            ..Default::default()
        };
        let replace: CardCollectionCommand = serde_json::from_value(json!({
            "kind": "replaceCardId", "card": snapshot, "originalCardId": 100,
            "expectedTarget": snapshot,
        }))
        .unwrap();
        assert!(
            matches!(replace, CardCollectionCommand::ReplaceCardId { expected_target: Some(card), .. }
            if card.code == 200)
        );
        let upsert: CardCollectionCommand = serde_json::from_value(json!({
            "kind": "upsert", "cards": [snapshot], "expectedCards": [snapshot, null],
        }))
        .unwrap();
        assert!(
            matches!(upsert, CardCollectionCommand::Upsert { expected_cards: Some(cards), .. }
            if cards.len() == 2 && cards[0].as_ref().unwrap().code == 200 && cards[1].is_none())
        );
    }
}
