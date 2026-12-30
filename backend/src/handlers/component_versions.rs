//! Private component snapshots saved atomically with the manuscript.
use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::SqliteConnection;

use crate::error::{AppError, Problem};

#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ComponentVersion {
    pub number: u32,
    pub source: String,
    pub created_at: String,
    pub instruction: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ComponentHistory {
    pub id: String,
    pub block_index: u32,
    pub active: u32,
    pub versions: Vec<ComponentVersion>,
}

pub type ComponentVersionMap = BTreeMap<String, Vec<ComponentHistory>>;

pub(super) fn parse_input(value: Option<&Value>) -> Result<Option<ComponentVersionMap>, Problem> {
    let Some(value) = value else { return Ok(None) };
    let invalid = || Problem::new("component_versions_invalid", "Invalid component version history");
    if value.to_string().len() > 5 * 1024 * 1024 {
        return Err(invalid());
    }
    let map: ComponentVersionMap = serde_json::from_value(value.clone()).map_err(|_| invalid())?;
    for (language, histories) in &map {
        if !["zh-CN", "zh-TW", "en", "ja", "ko"].contains(&language.as_str()) || histories.len() > 1000 {
            return Err(invalid());
        }
        let mut ids = BTreeSet::new();
        let mut indexes = BTreeSet::new();
        for history in histories {
            if history.id.is_empty()
                || history.id.len() > 64
                || !history.id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
                || !ids.insert(&history.id)
                || !indexes.insert(history.block_index)
                || history.block_index > 100_000
                || history.versions.is_empty()
                || history.versions.len() > 1000
                || !history.versions.iter().any(|v| v.number == history.active)
            {
                return Err(invalid());
            }
            let mut last = 0;
            for version in &history.versions {
                if version.number <= last
                    || version.source.trim().is_empty()
                    || version.source.chars().count() > 12_000
                    || version.instruction.chars().count() > 2000
                    || chrono::DateTime::parse_from_rfc3339(&version.created_at).is_err()
                {
                    return Err(invalid());
                }
                last = version.number;
            }
        }
    }
    Ok(Some(map))
}

pub(super) async fn store(
    conn: &mut SqliteConnection,
    post_id: i64,
    versions: &ComponentVersionMap,
) -> Result<(), AppError> {
    let raw = serde_json::to_string(versions)
        .map_err(|_| AppError::from(anyhow::anyhow!("Could not encode component history")))?;
    sqlx::query("INSERT INTO post_component_versions(post_id,versions) VALUES(?,?) ON CONFLICT(post_id) DO UPDATE SET versions=excluded.versions")
        .bind(post_id).bind(raw).execute(conn).await?;
    Ok(())
}

pub(super) async fn load(pool: &mut SqliteConnection, post_id: i64) -> Result<ComponentVersionMap, AppError> {
    let raw: Option<String> =
        sqlx::query_scalar("SELECT versions FROM post_component_versions WHERE post_id=?")
            .bind(post_id)
            .fetch_optional(pool)
            .await?;
    raw.map_or_else(
        || Ok(ComponentVersionMap::new()),
        |raw| {
            serde_json::from_str(&raw)
                .map_err(|_| AppError::from(anyhow::anyhow!("Could not read component history")))
        },
    )
}
