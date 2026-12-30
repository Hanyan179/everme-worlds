//! An authenticated, write-only channel for results. No commands, callbacks,
//! tool calls, rich text rendering or automatic forwarding to the AI service.
use axum::{
    Json,
    body::Bytes,
    extract::{
        Query, State,
        rejection::{BytesRejection, JsonRejection},
    },
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use base64::{
    Engine,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use ring::{digest, signature};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::{
    auth::OwnerAuth,
    error::{AppError, PathParam, Problem},
    state::AppState,
    util::is_unique_violation,
};

const PAGE_SIZE: u32 = 20;
const MAX_SKEW_SECONDS: u64 = 300;

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct PairTaskSource {
    name: String,
    pairing_code: String,
    #[serde(default)]
    include_success: bool,
}

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TaskSource {
    id: String,
    name: String,
    include_success: bool,
    revision: u32,
    #[specta(type = specta_typescript::Number)]
    created_at: i64,
    #[specta(type = Option<specta_typescript::Number>)]
    revoked_at: Option<i64>,
    #[specta(type = Option<specta_typescript::Number>)]
    last_received_at: Option<i64>,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct UpdateTaskSource {
    revision: u32,
    include_success: bool,
    revoke: bool,
}

#[derive(Serialize, Deserialize, sqlx::Type, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
#[sqlx(type_name = "TEXT", rename_all = "lowercase")]
pub enum TaskOutcome {
    Success,
    Attention,
    Failure,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct TaskResult {
    outcome: TaskOutcome,
    title: String,
    message: String,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TaskReceipt {
    event_id: String,
    #[specta(type = specta_typescript::Number)]
    received_at: i64,
    duplicate: bool,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
pub struct InboxQuery {
    page: Option<u32>,
    unread: Option<bool>,
    /// Metadata only, including filtered successes. Never includes submitted text.
    receipts: Option<bool>,
    /// Only the counters are needed by the workspace header.
    counts_only: Option<bool>,
    /// Look up one delivery from the activity log, always metadata-only.
    receipt_id: Option<i64>,
}

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TaskMessage {
    #[specta(type = specta_typescript::Number)]
    id: i64,
    source_id: String,
    source_name: String,
    event_id: String,
    outcome: TaskOutcome,
    has_content: bool,
    title: Option<String>,
    message: Option<String>,
    #[specta(type = specta_typescript::Number)]
    received_at: i64,
    read: bool,
    revision: u32,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TaskInbox {
    total: u32,
    unread: u32,
    page: u32,
    page_size: u32,
    messages: Vec<TaskMessage>,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct TaskReadState {
    read: bool,
    revision: u32,
}

fn invalid() -> Response {
    Problem::new("taskInvalid", "Invalid task data or pairing code").respond(StatusCode::BAD_REQUEST)
}

fn conflict() -> Response {
    Problem::new("taskConflict", "Item changed or no longer available. Refresh before retrying.")
        .respond(StatusCode::CONFLICT)
}

fn denied() -> Response {
    Problem::new("taskUnauthorized", "Invalid delivery").respond(StatusCode::UNAUTHORIZED)
}

fn identifier(value: &str, min: usize, max: usize) -> bool {
    (min..=max).contains(&value.len())
        && value.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
}

fn plain(value: &str, max: usize, multiline: bool) -> bool {
    !value.trim().is_empty() && value.chars().count() <= max && !value.chars().any(|c| {
        (c.is_control() && !(multiline && c == '\n')) ||
        matches!(c,'\u{061c}'|'\u{200b}'..='\u{200f}'|'\u{2028}'..='\u{202e}'|'\u{2066}'..='\u{2069}'|'\u{feff}')
    })
}

fn pairing(code: &str) -> Option<(&str, Vec<u8>)> {
    let (endpoint, public) = code.trim().split_once(".whpk_")?;
    if !identifier(endpoint.strip_prefix("ep_")?, 22, 64) || public.len() != 44 {
        return None;
    }
    let key = STANDARD.decode(public).ok()?;
    (key.len() == 32).then_some((endpoint, key))
}

#[utoipa::path(get, path = "/api/admin/task-sources", tag = "admin", security(("bearer" = [])),
    responses((status = 200, body = Vec<TaskSource>), (status = 401), (status = 403)))]
pub async fn sources(
    State(state): State<AppState>,
    _owner: OwnerAuth,
) -> Result<Json<Vec<TaskSource>>, AppError> {
    let rows = sqlx::query_as::<_, TaskSource>(
        "SELECT id,name,include_success,revision,created_at,revoked_at,
            (SELECT MAX(received_at) FROM task_deliveries WHERE source_id=s.id) AS last_received_at
         FROM task_sources s ORDER BY revoked_at IS NOT NULL,created_at DESC,id",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(rows))
}

#[utoipa::path(post, path = "/api/admin/task-sources", tag = "admin", security(("bearer" = [])),
    request_body = PairTaskSource, responses((status = 201, body = TaskSource), (status = 400), (status = 401), (status = 403), (status = 409)))]
pub async fn pair(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    body: Result<Json<PairTaskSource>, JsonRejection>,
) -> Result<Response, AppError> {
    let Ok(Json(input)) = body else { return Ok(invalid()) };
    let Some((endpoint, key)) = pairing(&input.pairing_code) else { return Ok(invalid()) };
    if !plain(&input.name, 48, false) {
        return Ok(invalid());
    }
    let id = URL_SAFE_NO_PAD.encode(digest::digest(&digest::SHA256, &key));
    let created = sqlx::query_as::<_, TaskSource>(
        "INSERT INTO task_sources(id,endpoint_id,public_key,name,include_success) VALUES(?,?,?,?,?)
         RETURNING id,name,include_success,revision,created_at,revoked_at,NULL AS last_received_at",
    )
    .bind(id)
    .bind(endpoint)
    .bind(key)
    .bind(input.name.trim())
    .bind(input.include_success)
    .fetch_one(&state.pool)
    .await;
    match created {
        Ok(row) => Ok((StatusCode::CREATED, Json(row)).into_response()),
        Err(e) if is_unique_violation(&e) => {
            Ok(Problem::new("taskAlreadyPaired", "Name or pairing code already used")
                .respond(StatusCode::CONFLICT))
        }
        Err(e) => Err(e.into()),
    }
}

#[utoipa::path(put, path = "/api/admin/task-sources/{id}", tag = "admin", security(("bearer" = [])),
    params(("id" = String, Path)), request_body = UpdateTaskSource,
    responses((status = 204), (status = 400), (status = 401), (status = 403), (status = 409)))]
pub async fn update_source(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    PathParam(id): PathParam<String>,
    body: Result<Json<UpdateTaskSource>, JsonRejection>,
) -> Result<Response, AppError> {
    let Ok(Json(input)) = body else { return Ok(invalid()) };
    let updated = sqlx::query(
        "UPDATE task_sources SET include_success=?,revoked_at=CASE WHEN ? THEN unixepoch() END,revision=revision+1
         WHERE id=? AND revision=? AND revoked_at IS NULL"
    ).bind(input.include_success).bind(input.revoke).bind(id).bind(input.revision).execute(&state.pool).await?;
    Ok(if updated.rows_affected() == 1 { StatusCode::NO_CONTENT.into_response() } else { conflict() })
}

#[utoipa::path(get, path = "/api/admin/inbox", tag = "admin", security(("bearer" = [])),
    params(InboxQuery), responses((status = 200, body = TaskInbox), (status = 401), (status = 403)))]
pub async fn inbox(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Query(query): Query<InboxQuery>,
) -> Result<Json<TaskInbox>, AppError> {
    let mut tx = state.pool.begin().await?;
    let (receipts, all, unread) = sqlx::query_as::<_, (u32, u32, u32)>(
        "SELECT COUNT(*) FILTER(WHERE ?1 IS NULL OR id=?1),COUNT(title),COUNT(title) FILTER(WHERE read_at IS NULL) FROM task_deliveries",
    )
    .bind(query.receipt_id)
    .fetch_one(&mut *tx)
    .await?;
    let only_unread = query.receipt_id.is_none() && query.unread.unwrap_or_default();
    let metadata = query.receipt_id.is_some() || query.receipts.unwrap_or_default();
    let total = if only_unread {
        unread
    } else if metadata {
        receipts
    } else {
        all
    };
    let page = query.page.unwrap_or(1).clamp(1, total.div_ceil(PAGE_SIZE).max(1));
    if query.counts_only.unwrap_or_default() {
        tx.commit().await?;
        return Ok(Json(TaskInbox { total, unread, page, page_size: PAGE_SIZE, messages: vec![] }));
    }
    let messages = sqlx::query_as::<_, TaskMessage>(
        "SELECT d.id,d.source_id,s.name AS source_name,d.event_id,d.outcome,d.title IS NOT NULL AS has_content,
                CASE WHEN NOT ? THEN d.title END AS title, CASE WHEN NOT ? THEN d.message END AS message,
                d.received_at,d.read_at IS NOT NULL AS read,d.revision
         FROM task_deliveries d JOIN task_sources s ON s.id=d.source_id
         WHERE (? OR d.title IS NOT NULL) AND (NOT ? OR (d.read_at IS NULL AND d.title IS NOT NULL))
           AND (? IS NULL OR d.id=?)
         ORDER BY d.id DESC LIMIT ? OFFSET ?",
    )
    .bind(metadata).bind(metadata).bind(metadata).bind(only_unread)
    .bind(query.receipt_id).bind(query.receipt_id)
    .bind(PAGE_SIZE)
    .bind((page - 1) * PAGE_SIZE)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(TaskInbox { total, unread, page, page_size: PAGE_SIZE, messages }))
}

#[utoipa::path(get, path = "/api/admin/inbox/{id}", tag = "admin", security(("bearer" = [])),
    params(("id" = i64, Path)), responses((status = 200,body=TaskMessage), (status = 401), (status = 403), (status = 404)))]
pub async fn message(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    PathParam(id): PathParam<i64>,
) -> Result<Json<TaskMessage>, AppError> {
    let row = sqlx::query_as::<_, TaskMessage>(
        "SELECT d.id,d.source_id,s.name AS source_name,d.event_id,d.outcome,1 AS has_content,
                d.title,d.message,d.received_at,d.read_at IS NOT NULL AS read,d.revision
         FROM task_deliveries d JOIN task_sources s ON s.id=d.source_id
         WHERE d.id=? AND d.title IS NOT NULL",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::not_found("taskNotFound", "Message not available"))?;
    Ok(Json(row))
}

#[utoipa::path(put, path = "/api/admin/inbox/{id}", tag = "admin", security(("bearer" = [])),
    params(("id" = i64, Path)), request_body = TaskReadState,
    responses((status = 204), (status = 400), (status = 401), (status = 403), (status = 409)))]
pub async fn mark(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    PathParam(id): PathParam<i64>,
    body: Result<Json<TaskReadState>, JsonRejection>,
) -> Result<Response, AppError> {
    let Ok(Json(input)) = body else { return Ok(invalid()) };
    let updated = sqlx::query(
        "UPDATE task_deliveries SET read_at=CASE WHEN ? THEN unixepoch() END,revision=revision+1
         WHERE id=? AND revision=? AND title IS NOT NULL",
    )
    .bind(input.read)
    .bind(id)
    .bind(input.revision)
    .execute(&state.pool)
    .await?;
    Ok(if updated.rows_affected() == 1 { StatusCode::NO_CONTENT.into_response() } else { conflict() })
}

fn one<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    let mut values = headers.get_all(name).iter();
    let first = values.next()?.to_str().ok()?;
    values.next().is_none().then_some(first)
}

struct Envelope<'a> {
    event: &'a str,
    timestamp: &'a str,
    signature: Vec<u8>,
}

impl<'a> Envelope<'a> {
    fn parse(headers: &'a HeaderMap, now: i64) -> Option<Self> {
        let event = one(headers, "webhook-id")?;
        let timestamp = one(headers, "webhook-timestamp")?;
        let encoded = one(headers, "webhook-signature")?.strip_prefix("v2a,")?;
        if !identifier(event, 1, 96)
            || encoded.len() != 88
            || timestamp.len() != 10
            || !timestamp.bytes().all(|c| c.is_ascii_digit())
            || now.abs_diff(timestamp.parse().ok()?) > MAX_SKEW_SECONDS
        {
            return None;
        }
        Some(Self { event, timestamp, signature: STANDARD.decode(encoded).ok()? })
    }

    // Standard Webhooks v2a. The endpoint is pinned during pairing. Never take
    // it from a header or reserialize the JSON before verifying its signature.
    fn authentic(&self, endpoint: &str, key: &[u8], body: &[u8]) -> bool {
        let mut hash = digest::Context::new(&digest::SHA256);
        hash.update(format!("{endpoint}.{}.{}.", self.event, self.timestamp).as_bytes());
        hash.update(body);
        signature::UnparsedPublicKey::new(&signature::ED25519, key)
            .verify(hash.finish().as_ref(), &self.signature)
            .is_ok()
    }
}

#[utoipa::path(post, path = "/api/integrations/harness/{key_id}", tag = "integrations",
    params(("key_id" = String, Path), ("webhook-id" = String, Header),
           ("webhook-timestamp" = String, Header), ("webhook-signature" = String, Header)),
    request_body = TaskResult, responses((status = 200, body = TaskReceipt), (status = 400), (status = 401),
    (status = 409), (status = 413), (status = 415), (status = 429)))]
pub async fn receive(
    State(state): State<AppState>,
    PathParam(id): PathParam<String>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<Response, AppError> {
    let Ok(body) = body else {
        return Ok(Problem::new("taskBodyLimit", "Invalid or oversized delivery")
            .respond(StatusCode::PAYLOAD_TOO_LARGE));
    };
    if !one(&headers, "content-type").is_some_and(|v| {
        v.split(';').next().is_some_and(|kind| kind.trim().eq_ignore_ascii_case("application/json"))
    }) {
        return Ok(Problem::new("taskMedia", "Expected JSON").respond(StatusCode::UNSUPPORTED_MEDIA_TYPE));
    }
    let now = chrono::Utc::now().timestamp();
    let Some(envelope) = Envelope::parse(&headers, now).filter(|_| identifier(&id, 43, 43)) else {
        return Ok(denied());
    };
    let Some((endpoint, key)) = sqlx::query_as::<_, (String, Vec<u8>)>(
        "SELECT endpoint_id,public_key FROM task_sources WHERE id=? AND revoked_at IS NULL",
    )
    .bind(&id)
    .fetch_optional(&state.pool)
    .await?
    else {
        return Ok(denied());
    };
    if !envelope.authentic(&endpoint, &key, &body) {
        return Ok(denied());
    }
    let Ok(input) = serde_json::from_slice::<TaskResult>(&body) else { return Ok(invalid()) };
    if !plain(&input.title, 100, false) || !plain(&input.message, 2000, true) {
        return Ok(invalid());
    }
    let hash = digest::digest(&digest::SHA256, &body);
    // Serialize against concurrent revocation, preference changes and retries.
    // Invalid signatures above never take a database write lock.
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let Some(allow_success) = sqlx::query_scalar::<_, bool>(
        "SELECT include_success FROM task_sources WHERE id=? AND revoked_at IS NULL",
    )
    .bind(&id)
    .fetch_optional(&mut *tx)
    .await?
    else {
        return Ok(denied());
    };
    if let Some((previous, received_at)) = sqlx::query_as::<_, (Vec<u8>, i64)>(
        "SELECT digest,received_at FROM task_deliveries WHERE source_id=? AND event_id=?",
    )
    .bind(&id)
    .bind(envelope.event)
    .fetch_optional(&mut *tx)
    .await?
    {
        return Ok(if previous == hash.as_ref() {
            Json(TaskReceipt { event_id: envelope.event.to_owned(), received_at, duplicate: true })
                .into_response()
        } else {
            Problem::new("taskIdReuse", "Event ID already used with different content")
                .respond(StatusCode::CONFLICT)
        });
    }
    let (minute,day) = sqlx::query_as::<_,(u32,u32)>(
        "SELECT COUNT(*) FILTER(WHERE received_at>?),COUNT(*) FROM task_deliveries WHERE source_id=? AND received_at>?"
    ).bind(now-60).bind(&id).bind(now-86400).fetch_one(&mut *tx).await?;
    if minute >= 30 || day >= 200 {
        return Ok(
            Problem::new("taskRateLimit", "Too many deliveries").respond(StatusCode::TOO_MANY_REQUESTS)
        );
    }
    let visible = allow_success || !matches!(input.outcome, TaskOutcome::Success);
    let received_at = sqlx::query_scalar::<_,i64>(
        "INSERT INTO task_deliveries(source_id,event_id,digest,outcome,title,message) VALUES(?,?,?,?,?,?) RETURNING received_at",
    )
    .bind(id)
    .bind(envelope.event)
    .bind(hash.as_ref())
    .bind(input.outcome)
    .bind(visible.then_some(input.title))
    .bind(visible.then_some(input.message))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(TaskReceipt { event_id: envelope.event.to_owned(), received_at, duplicate: false })
        .into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_standard_webhooks_v2a_example() {
        // Public interoperability fixture from standard-webhooks/spec, v2a.
        let (endpoint, key) =
            pairing("ep_2fVZdC8Kx9TR4ZoCqHWt3NnLgRb.whpk_uWKK13PfwqyOgrqT0OrWKcS2uVD7e89+oUKnkoPjx7w=")
                .unwrap();
        let envelope = Envelope {
            event: "msg_2KWPBgLlAfxdpx2AI54pPJ85f4W",
            timestamp: "1674087231",
            signature: STANDARD.decode("kG9XaxZjAEpKB8KeQQb5G1Xp73YH5Rf5gxoWe7cg1kYMiyspdtZXe9w+dAwKeOurAwxfqmlOG/QR4m9s37DzAg==").unwrap(),
        };
        let body=br#"{"type":"contact.created","timestamp":"2022-11-03T20:26:10.344522Z","data":{"id":"1f81eb52-5198-4599-803e-771906343485"}}"#;
        assert!(envelope.authentic(endpoint, &key, body));
        assert!(!envelope.authentic("another_endpoint", &key, body));
    }
}
