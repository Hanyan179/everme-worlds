use std::collections::HashSet;

use axum::{
    Json,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use super::{THOUGHT_SELECT, ThoughtOut, ThoughtRow, ThoughtStatus};
use crate::{
    auth::AdminAuth,
    error::{AppError, JsonBody, Problem},
    state::AppState,
};

const MAX_BATCH: usize = 1000;

#[derive(Deserialize)]
pub struct PageQuery {
    status: ThoughtStatus,
    page: Option<u32>,
    page_size: Option<u32>,
}

#[derive(FromRow)]
struct ReviewRow {
    #[sqlx(flatten)]
    thought: ThoughtRow,
    review_revision: i64,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct AdminThoughtListItem {
    #[serde(flatten)]
    thought: ThoughtOut,
    #[specta(type = specta_typescript::Number)]
    revision: i64,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct AdminThoughtPage {
    #[specta(type = specta_typescript::Number)]
    total: i64,
    #[specta(type = specta_typescript::Number)]
    page: i64,
    page_size: u32,
    thoughts: Vec<AdminThoughtListItem>,
}

#[utoipa::path(get, path = "/api/admin/thoughts/page", tag = "admin", security(("bearer" = [])),
    params(("status" = String, Query), ("page" = Option<u32>, Query), ("page_size" = Option<u32>, Query)),
    responses((status = 200, body = AdminThoughtPage), (status = 401, description = "Unauthorized")))]
pub async fn page(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Query(q): Query<PageQuery>,
) -> Result<Json<AdminThoughtPage>, AppError> {
    let page_size = q.page_size.unwrap_or(20).clamp(1, 100);
    let size = i64::from(page_size);
    let status = q.status.as_str();
    let mut tx = state.pool.begin().await?;
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM thoughts t WHERE status=? AND NOT EXISTS(SELECT 1 FROM resource_meta m WHERE m.key='thought:'||t.id AND m.trashed_at IS NOT NULL)")
        .bind(status)
        .fetch_one(&mut *tx)
        .await?;
    let last_page = 1 + (total - 1).max(0) / size;
    let page = i64::from(q.page.unwrap_or(1)).clamp(1, last_page);
    let sql = format!(
        "SELECT {THOUGHT_SELECT}, t.review_revision FROM thoughts t
        WHERE t.status=? AND NOT EXISTS(SELECT 1 FROM resource_meta m WHERE m.key='thought:'||t.id AND m.trashed_at IS NOT NULL) ORDER BY t.created_at DESC, t.id DESC LIMIT ? OFFSET ?"
    );
    let rows = sqlx::query_as::<_, ReviewRow>(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(status)
        .bind(size)
        .bind((page - 1) * size)
        .fetch_all(&mut *tx)
        .await?;
    let pending_ids: HashSet<String> =
        sqlx::query_scalar("SELECT substr(key,9) FROM resource_edits WHERE key GLOB 'thought:*'")
            .fetch_all(&mut *tx)
            .await?
            .into_iter()
            .collect();
    let mut thoughts = Vec::with_capacity(rows.len());
    for row in rows {
        let id = row.thought.id.to_string();
        let thought = if pending_ids.contains(&id) {
            crate::handlers::resources::thought_view(&mut tx, &id).await?
        } else {
            row.thought.into_admin()
        };
        thoughts.push(AdminThoughtListItem { thought, revision: row.review_revision });
    }
    tx.commit().await?;
    Ok(Json(AdminThoughtPage { total, page, page_size, thoughts }))
}

#[derive(Deserialize)]
pub struct LinkedRecordsQuery {
    keys: String,
}

#[utoipa::path(get, path = "/api/admin/thoughts/linked-records", tag = "admin", security(("bearer" = [])),
    params(("keys" = String, Query, description = "JSON array of up to 40 recent media keys")),
    responses((status = 200, body = Vec<String>), (status = 400, description = "Invalid media keys")))]
pub async fn linked_records(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Query(q): Query<LinkedRecordsQuery>,
) -> Result<Response, AppError> {
    let Ok(keys) = serde_json::from_str::<Vec<String>>(&q.keys) else {
        return Ok(
            Problem::new("invalid_record_keys", "Invalid record keys").respond(StatusCode::BAD_REQUEST)
        );
    };
    if keys.len() > 40 || keys.iter().any(|key| key.is_empty() || key.len() > 256) {
        return Ok(
            Problem::new("invalid_record_keys", "Invalid record keys").respond(StatusCode::BAD_REQUEST)
        );
    }
    let used: Vec<String> = sqlx::query_scalar("SELECT DISTINCT json_extract(ref_json,'$.key') FROM thoughts
        WHERE ref_type='media' AND json_valid(ref_json) AND json_extract(ref_json,'$.key') IN (SELECT value FROM json_each(?))")
        .bind(sqlx::types::Json(keys)).fetch_all(&state.pool).await?;
    Ok(Json(used).into_response())
}

#[derive(Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ThoughtSelection {
    #[specta(type = specta_typescript::Number)]
    id: i64,
    #[specta(type = specta_typescript::Number)]
    revision: i64,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct PublishThoughtBatch {
    #[specta(optional)]
    confirmed_resources: Option<Vec<crate::handlers::resources::Version>>,
    items: Vec<ThoughtSelection>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct ThoughtPublishResult {
    #[specta(type = specta_typescript::Number)]
    published: u64,
    #[specta(type = specta_typescript::Number)]
    already_published: u64,
}

#[utoipa::path(post, path = "/api/admin/thoughts/batch-publish", tag = "admin", security(("bearer" = [])),
    request_body = PublishThoughtBatch, responses((status = 200, body = ThoughtPublishResult),
    (status = 400, description = "Select 1 to 1000 distinct records"), (status = 401, description = "Unauthorized"),
    (status = 409, description = "A selected draft changed or was deleted; nothing was published")))]
pub async fn batch_publish(
    State(state): State<AppState>,
    auth: AdminAuth,
    JsonBody(body): JsonBody<PublishThoughtBatch>,
) -> Result<Response, AppError> {
    let count = body.items.len();
    let mut seen = HashSet::new();
    if !(1..=MAX_BATCH).contains(&count)
        || body.items.iter().any(|x| x.id < 1 || x.revision < 1 || !seen.insert(x.id))
    {
        return Ok(Problem::new("invalid_thought_selection", "Select 1 to 1000 distinct reviewed updates")
            .respond(StatusCode::BAD_REQUEST));
    }

    let selected = sqlx::types::Json(&body.items);
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let changed: Vec<i64> = sqlx::query_scalar(
        "SELECT j.value->>'$.id' FROM json_each(?) AS j
        LEFT JOIN thoughts t ON t.id=j.value->>'$.id'
        WHERE t.id IS NULL OR EXISTS(SELECT 1 FROM resource_meta m WHERE m.key='thought:'||t.id AND m.trashed_at IS NOT NULL) OR (t.status='draft' AND t.review_revision != j.value->>'$.revision')",
    )
    .bind(selected)
    .fetch_all(&mut *tx)
    .await?;
    if !changed.is_empty() {
        tx.rollback().await?;
        return Ok((
            StatusCode::CONFLICT,
            Json(serde_json::json!({"code":"thought_selection_changed","conflicting_ids":changed})),
        )
            .into_response());
    }
    let parents = body.items.iter().map(|v| format!("thought:{}", v.id)).collect::<Vec<_>>();
    if let Some(error) = crate::handlers::resources::check_dependencies(
        &mut tx,
        &parents,
        Some(&serde_json::json!(body.confirmed_resources)),
        auth.0.role == "OWNER",
        false,
    )
    .await?
    {
        return Ok(error);
    }
    let published = sqlx::query(
        "UPDATE thoughts SET status='published', edited=1, updated_at=CURRENT_TIMESTAMP
        WHERE id IN (SELECT value->>'$.id' FROM json_each(?)) AND status='draft'",
    )
    .bind(selected)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    tx.commit().await?;
    Ok(Json(ThoughtPublishResult { published, already_published: count as u64 - published }).into_response())
}
