//! Owner-only inbox for signed-off daily prose. The existing document importer
//! retains its original private drafts. These separate inbox rows never enter
//! the publishable resource view, search indexes, feeds or AI context.
mod parse;

use crate::{
    auth::OwnerAuth,
    error::{AppError, PathParam, Problem},
    state::AppState,
};
use axum::{
    Json,
    extract::{Query, State, rejection::JsonRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use chrono::{FixedOffset, Timelike, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqliteConnection};

#[derive(Default, Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum DailyDevice {
    Reported,
    Missing,
    NoActivity,
    #[default]
    Unknown,
}

#[derive(Default, Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct DailyCoverage {
    status: DailyDevice,
    through: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct DailyNote {
    author: Option<String>,
    text: String,
}

#[derive(Default, Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DailyContent {
    body: String,
    no_activity: bool,
    macbook: DailyCoverage,
    mac_studio: DailyCoverage,
    gaps: Vec<String>,
    note: Option<DailyNote>,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DailySubmission {
    text: String,
    /// Omit for owner paste. An import must match the installation's pinned conversation.
    #[serde(default)]
    #[specta(optional)]
    source: Option<String>,
    #[serde(default)]
    #[specta(optional)]
    expected_revision: Option<u32>,
    /// Explicit owner adjustments at paste time. The parsed source is
    /// retained as the preceding revision in the same transaction.
    #[serde(default)]
    #[specta(optional)]
    reviewed: Option<DailyContent>,
}

#[derive(Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DailyCorrection {
    expected_revision: u32,
    content: DailyContent,
}

#[derive(Debug, Clone, Copy, Serialize, sqlx::Type, PartialEq, Eq, specta::Type, utoipa::ToSchema)]
#[sqlx(type_name = "TEXT", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum DailyOrigin {
    Paste,
    Import,
    Owner,
}

#[derive(Debug, Serialize, FromRow, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DailyStamp {
    day: String,
    revision: u32,
    source_version: u32,
    origin: DailyOrigin,
    #[specta(type=specta_typescript::Number)]
    received_at: i64,
}

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DailyLegacy {
    day: String,
    #[specta(type=specta_typescript::Number)]
    post_id: i64,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DailyIndex {
    today: String,
    past_cutoff: bool,
    source: Option<String>,
    days: Vec<DailyStamp>,
    legacy: Vec<DailyLegacy>,
}

#[derive(FromRow)]
struct Stored {
    #[sqlx(flatten)]
    stamp: DailyStamp,
    source_id: Option<String>,
    source_digest: Vec<u8>,
    #[sqlx(json)]
    content: DailyContent,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DailyReview {
    stamp: DailyStamp,
    source: Option<String>,
    content: DailyContent,
    history: Vec<DailyStamp>,
}

#[derive(Serialize, PartialEq, Eq, Clone, Copy, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum DailyAction {
    Create,
    Reuse,
    Revise,
    Older,
    SameVersion,
    Edited,
    SourceChanged,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DailyPreview {
    day: String,
    source_version: u32,
    content: DailyContent,
    action: DailyAction,
    expected_revision: u32,
    current_version: Option<u32>,
    source: Option<String>,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in=Query)]
pub struct DailyQuery {
    revision: Option<u32>,
}

fn url(id: &str) -> Option<String> {
    let valid = id.len() == 36
        && id
            .bytes()
            .enumerate()
            .all(|(i, c)| if matches!(i, 8 | 13 | 18 | 23) { c == b'-' } else { c.is_ascii_hexdigit() });
    valid.then(|| format!("https://chatgpt.com/c/{id}"))
}

fn configured_source() -> Option<String> {
    std::env::var("EVERME_DAILY_CONVERSATION_ID").ok().filter(|id| url(id).is_some())
}

fn clock() -> (String, bool) {
    let now = Utc::now().with_timezone(&FixedOffset::east_opt(8 * 3600).expect("Beijing offset"));
    (now.date_naive().to_string(), (now.hour(), now.minute()) >= (23, 30))
}

fn invalid(code: &'static str) -> Response {
    Problem::new(code, "Review not accepted. Check the formal header, source and plain text.")
        .respond(StatusCode::BAD_REQUEST)
}

fn conflict(code: &'static str) -> Response {
    Problem::new(code, "Existing review preserved. Reload and compare the versions.")
        .respond(StatusCode::CONFLICT)
}

async fn read(
    conn: &mut SqliteConnection,
    day: &str,
    revision: Option<u32>,
) -> Result<Option<Stored>, sqlx::Error> {
    sqlx::query_as("SELECT * FROM daily_review_versions WHERE day=?1 AND (?2 IS NULL OR revision=?2) ORDER BY revision DESC LIMIT 1")
        .bind(day).bind(revision).fetch_optional(conn).await
}

async fn detail(conn: &mut SqliteConnection, row: Stored) -> Result<DailyReview, sqlx::Error> {
    let history=sqlx::query_as::<_,DailyStamp>(
        "SELECT day,revision,source_version,origin,received_at FROM daily_review_versions WHERE day=? ORDER BY revision DESC"
    ).bind(&row.stamp.day).fetch_all(conn).await?;
    Ok(DailyReview {
        stamp: row.stamp,
        source: row.source_id.as_deref().and_then(url),
        content: row.content,
        history,
    })
}

#[utoipa::path(get,path="/api/admin/daily-reviews",tag="admin",security(("bearer"=[])),
    responses((status=200,body=DailyIndex),(status=401),(status=403)))]
pub async fn index(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Json<DailyIndex>, AppError> {
    let days = sqlx::query_as::<_, DailyStamp>(
        "SELECT day,revision,source_version,origin,received_at FROM daily_review_versions d
         WHERE revision=(SELECT MAX(v.revision) FROM daily_review_versions v WHERE v.day=d.day)
         ORDER BY day DESC",
    )
    .fetch_all(&state.pool)
    .await?;
    // No old document is promoted or copied. Show only its date and editor link.
    let mut legacy = sqlx::query_as::<_, DailyLegacy>(
        "SELECT substr(title,-10) AS day,id AS post_id FROM posts
         WHERE status='draft' AND title GLOB 'AI 使用回顾｜????-??-??' ORDER BY title DESC,id DESC",
    )
    .fetch_all(&state.pool)
    .await?;
    legacy.retain(|r| parse::valid_day(&r.day));
    let (today, past_cutoff) = clock();
    Ok(Json(DailyIndex {
        today,
        past_cutoff,
        days,
        legacy,
        source: configured_source().as_deref().and_then(url),
    }))
}

#[utoipa::path(get,path="/api/admin/daily-reviews/{day}",tag="admin",security(("bearer"=[])),
    params(("day"=String, Path), DailyQuery),responses((status=200,body=DailyReview),(status=401),(status=403),(status=404)))]
pub async fn get(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    PathParam(day): PathParam<String>,
    Query(q): Query<DailyQuery>,
) -> Result<Json<DailyReview>, AppError> {
    let mut tx = state.pool.begin().await?;
    let row = read(&mut tx, &day, q.revision)
        .await?
        .ok_or_else(|| AppError::not_found("reviewMissing", "Review unavailable"))?;
    let review = detail(&mut tx, row).await?;
    tx.commit().await?;
    Ok(Json(review))
}

fn action(current: Option<&Stored>, incoming: &parse::Parsed, source: Option<&str>) -> DailyAction {
    let Some(previous) = current else { return DailyAction::Create };
    if previous.source_id.as_deref() != source {
        return DailyAction::SourceChanged;
    }
    if incoming.version < previous.stamp.source_version {
        return DailyAction::Older;
    }
    if previous.stamp.origin == DailyOrigin::Owner {
        return DailyAction::Edited;
    }
    if incoming.version > previous.stamp.source_version {
        return DailyAction::Revise;
    }
    if previous.source_digest == incoming.hash { DailyAction::Reuse } else { DailyAction::SameVersion }
}

struct Input {
    parsed: parse::Parsed,
    source: Option<String>,
    origin: DailyOrigin,
    expected: Option<u32>,
    reviewed: Option<DailyContent>,
}

fn prepare(input: DailySubmission) -> Result<Input, &'static str> {
    let source = configured_source();
    let origin = if let Some(given) = input.source {
        if source.as_deref().and_then(url).as_deref() != Some(given.as_str()) {
            return Err("wrongSource");
        }
        DailyOrigin::Import
    } else {
        DailyOrigin::Paste
    };
    if let Some(reviewed) = &input.reviewed {
        if origin != DailyOrigin::Paste {
            return Err("invalid");
        }
        parse::validate(reviewed)?;
    }
    let parsed = parse::formal(&input.text)?;
    if parsed.day > clock().0 {
        return Err("futureDate");
    }
    Ok(Input { parsed, source, origin, expected: input.expected_revision, reviewed: input.reviewed })
}

#[utoipa::path(post,path="/api/admin/daily-reviews/preview",tag="admin",security(("bearer"=[])),
    request_body=DailySubmission,responses((status=200,body=DailyPreview),(status=400),(status=401),(status=403)))]
pub async fn preview(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    body: Result<Json<DailySubmission>, JsonRejection>,
) -> Result<Response, AppError> {
    let Ok(Json(body)) = body else { return Ok(invalid("invalid")) };
    let input = match prepare(body) {
        Ok(v) => v,
        Err(code) => return Ok(invalid(code)),
    };
    let mut conn = state.pool.acquire().await?;
    let current = read(&mut conn, &input.parsed.day, None).await?;
    let choice = action(current.as_ref(), &input.parsed, input.source.as_deref());
    let parsed = input.parsed;
    Ok(Json(DailyPreview {
        day: parsed.day,
        source_version: parsed.version,
        content: parsed.content,
        action: choice,
        expected_revision: current.as_ref().map_or(0, |s| s.stamp.revision),
        current_version: current.map(|s| s.stamp.source_version),
        source: input.source.as_deref().and_then(url),
    })
    .into_response())
}

async fn append(conn: &mut SqliteConnection, row: &Stored) -> Result<Stored, sqlx::Error> {
    sqlx::query_as(
        "INSERT INTO daily_review_versions(day,revision,source_version,origin,source_id,source_digest,content)
         VALUES(?,?,?,?,?,?,?) RETURNING *"
    ).bind(&row.stamp.day).bind(row.stamp.revision).bind(row.stamp.source_version)
        .bind(row.stamp.origin).bind(&row.source_id).bind(&row.source_digest)
        .bind(sqlx::types::Json(&row.content)).fetch_one(conn).await
}

#[utoipa::path(post,path="/api/admin/daily-reviews/import",tag="admin",security(("bearer"=[])),
    request_body=DailySubmission,responses((status=200,body=DailyReview),(status=400),(status=401),(status=403),(status=409)))]
pub async fn import(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    body: Result<Json<DailySubmission>, JsonRejection>,
) -> Result<Response, AppError> {
    let Ok(Json(body)) = body else { return Ok(invalid("invalid")) };
    let input = match prepare(body) {
        Ok(v) => v,
        Err(code) => return Ok(invalid(code)),
    };
    let Some(expected) = input.expected else { return Ok(invalid("previewFirst")) };
    let parsed = input.parsed;
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let current = read(&mut tx, &parsed.day, None).await?;
    let choice = action(current.as_ref(), &parsed, input.source.as_deref());
    if let Some(existing) = current.as_ref()
        && choice == DailyAction::Edited
        && existing.stamp.source_version == parsed.version
        && existing.source_digest == parsed.hash
        && input.reviewed.as_ref() == Some(&existing.content)
    {
        return Ok(Json(detail(&mut tx, current.expect("checked existing review")).await?).into_response());
    }
    let row = match choice {
        DailyAction::Older => return Ok(conflict("older")),
        DailyAction::Edited => return Ok(conflict("edited")),
        DailyAction::SameVersion => return Ok(conflict("sameVersion")),
        DailyAction::SourceChanged => return Ok(conflict("sourceChanged")),
        DailyAction::Reuse => {
            if input.reviewed.is_some() {
                return Ok(conflict("stale"));
            }
            current.expect("reuse requires an existing review")
        }
        DailyAction::Create | DailyAction::Revise => {
            if current.as_ref().map_or(0, |s| s.stamp.revision) != expected {
                return Ok(conflict("stale"));
            }
            let Some(revision) = expected.checked_add(1) else { return Ok(conflict("stale")) };
            let row = Stored {
                stamp: DailyStamp {
                    day: parsed.day,
                    revision,
                    source_version: parsed.version,
                    origin: input.origin,
                    received_at: 0,
                },
                source_id: input.source,
                source_digest: parsed.hash,
                content: parsed.content,
            };
            let mut saved = append(&mut tx, &row).await?;
            if let Some(reviewed) = input.reviewed
                && reviewed != saved.content
            {
                let Some(revision) = saved.stamp.revision.checked_add(1) else {
                    return Ok(conflict("stale"));
                };
                saved.stamp.revision = revision;
                saved.stamp.origin = DailyOrigin::Owner;
                saved.content = reviewed;
                saved = append(&mut tx, &saved).await?;
            }
            saved
        }
    };
    let review = detail(&mut tx, row).await?;
    tx.commit().await?;
    Ok(Json(review).into_response())
}

#[utoipa::path(put,path="/api/admin/daily-reviews/{day}",tag="admin",security(("bearer"=[])),
    params(("day"=String, Path)),request_body=DailyCorrection,
    responses((status=200,body=DailyReview),(status=400),(status=401),(status=403),(status=404),(status=409)))]
pub async fn correct(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    PathParam(day): PathParam<String>,
    body: Result<Json<DailyCorrection>, JsonRejection>,
) -> Result<Response, AppError> {
    let Ok(Json(input)) = body else { return Ok(invalid("invalid")) };
    if let Err(code) = parse::validate(&input.content) {
        return Ok(invalid(code));
    }
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let Some(mut row) = read(&mut tx, &day, None).await? else {
        return Err(AppError::not_found("reviewMissing", "Review unavailable"));
    };
    if row.stamp.revision != input.expected_revision {
        return Ok(conflict("stale"));
    }
    if row.content != input.content {
        let Some(revision) = row.stamp.revision.checked_add(1) else { return Ok(conflict("stale")) };
        row.stamp.revision = revision;
        row.stamp.origin = DailyOrigin::Owner;
        row.content = input.content;
        row = append(&mut tx, &row).await?;
    }
    let review = detail(&mut tx, row).await?;
    tx.commit().await?;
    Ok(Json(review).into_response())
}
