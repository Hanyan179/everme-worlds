//! Read-only reporting over existing rows. Never create an audit event on a
//! read or expose a manuscript, message, comment body or visitor identifier.
use crate::{
    auth::AdminAuth,
    error::{AppError, Problem},
    state::AppState,
};
use axum::{
    Json,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in=Query)]
pub struct PeriodQuery {
    /// Current Beijing calendar days, including today. The previous window is the same length.
    days: Option<u32>,
}

#[derive(FromRow, Serialize, specta::Type, utoipa::ToSchema)]
pub struct DayCounts {
    day: String,
    documents: u32,
    thoughts: u32,
    comments: u32,
    reactions: u32,
}

#[derive(FromRow, Serialize, specta::Type, utoipa::ToSchema)]
pub struct DocumentReach {
    #[specta(type=specta_typescript::Number)]
    id: i64,
    title: String,
    #[specta(type=specta_typescript::Number)]
    views: i64,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct ContentReport {
    series: Vec<DayCounts>,
    previous: Vec<DayCounts>,
    /// Lifetime view count. Deliberately separate from the selected time range.
    popular: Vec<DocumentReach>,
}

fn invalid() -> Response {
    Problem::new("reportQuery", "Invalid reporting filter").respond(StatusCode::BAD_REQUEST)
}

#[utoipa::path(get,path="/api/admin/reports/content",tag="admin",security(("bearer"=[])),
    params(PeriodQuery),responses((status=200,body=ContentReport),(status=400),(status=401),(status=403)))]
pub async fn content(
    State(state): State<AppState>,
    auth: AdminAuth,
    Query(params): Query<PeriodQuery>,
) -> Result<Response, AppError> {
    let days = params.days.unwrap_or(30);
    if !matches!(days, 7 | 30 | 90) {
        return Ok(invalid());
    }
    let owner = auth.0.role == "OWNER";
    let now = Utc::now();
    let today = (now + Duration::hours(8)).date_naive();
    let first = today - Duration::days(i64::from(days) * 2 - 1);
    let mut tx = state.pool.begin().await?;
    let mut previous=sqlx::query_as::<_,DayCounts>(
        "WITH RECURSIVE dates(day) AS (
           SELECT ?1 UNION ALL SELECT date(day,'+1 day') FROM dates WHERE day<?2
         ), events(t,k) AS (
           SELECT unixepoch(p.created_at),1 FROM posts p WHERE p.status<>'trashed'
             AND (?3 OR NOT EXISTS(SELECT 1 FROM post_document_aliases a WHERE p.id=a.post_id OR p.id=a.working_copy_id))
           UNION ALL SELECT unixepoch(created_at),2 FROM thoughts WHERE status<>'trashed'
           UNION ALL SELECT unixepoch(created_at),3 FROM comments WHERE status<>'spam'
           UNION ALL SELECT unixepoch(created_at),4 FROM reaction_events
         ), counts AS (
           SELECT date(t,'unixepoch','+8 hours') AS day,
            COUNT(*) FILTER(WHERE k=1) AS documents, COUNT(*) FILTER(WHERE k=2) AS thoughts,
            COUNT(*) FILTER(WHERE k=3) AS comments, COUNT(*) FILTER(WHERE k=4) AS reactions
           FROM events WHERE t BETWEEN unixepoch(?1,'-8 hours') AND ?4 GROUP BY 1
         )
         SELECT d.day,coalesce(c.documents,0) AS documents,coalesce(c.thoughts,0) AS thoughts,
            coalesce(c.comments,0) AS comments,coalesce(c.reactions,0) AS reactions
         FROM dates d LEFT JOIN counts c ON c.day=d.day ORDER BY d.day"
    ).bind(first.to_string()).bind(today.to_string()).bind(owner).bind(now.timestamp()).fetch_all(&mut *tx).await?;
    let series = previous.split_off(days as usize);
    let popular=sqlx::query_as::<_,DocumentReach>(
        "SELECT id,title,view_count AS views FROM posts p WHERE status='published' AND view_count>0
        AND (? OR NOT EXISTS(SELECT 1 FROM post_document_aliases a WHERE p.id=a.post_id OR p.id=a.working_copy_id))
        ORDER BY view_count DESC,id DESC LIMIT 6"
    ).bind(owner).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(ContentReport { series, previous, popular }).into_response())
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in=Query)]
pub struct ActivityQuery {
    page: Option<u32>,
    /// Zero includes all retained dates.
    days: Option<u32>,
    kind: Option<String>,
    q: Option<String>,
    /// Optional Beijing date for drill-down from the chart.
    day: Option<String>,
}

#[derive(Serialize, FromRow, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ActivityEntry {
    key: String,
    kind: String,
    reference: String,
    title: String,
    status: String,
    #[specta(type=specta_typescript::Number)]
    occurred_at: i64,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ActivityPage {
    rows: Vec<ActivityEntry>,
    total: u32,
    page: u32,
    page_size: u32,
}

// Rows represent retained records at their original business dates and *current*
// state, not an inferred history of edits. Only owner-only arms use private sources.
// All optional filters are bound. Text search treats SQL wildcards literally.
macro_rules! activity_sql {
 ($suffix:literal) => { concat!("
WITH records(key,kind,reference,title,status,occurred_at) AS (
 SELECT 'document:'||p.id,'document',CAST(p.id AS TEXT),p.title,p.status,unixepoch(p.created_at)
 FROM posts p WHERE p.status<>'trashed' AND (?1 OR NOT EXISTS(SELECT 1 FROM post_document_aliases a
 WHERE p.id=a.post_id OR p.id=a.working_copy_id))
 UNION ALL SELECT 'thought:'||id,'thought',CAST(id AS TEXT),'',status,unixepoch(created_at) FROM thoughts WHERE status<>'trashed'
 UNION ALL SELECT 'comment:'||id,'comment',CAST(id AS TEXT),'',coalesce(status,'pending'),unixepoch(created_at)
 FROM comments WHERE status<>'spam'
 UNION ALL SELECT 'reaction:'||id,'reaction',CAST(id AS TEXT),kind,CASE WHEN delta<0 THEN 'removed' ELSE 'added' END,
 unixepoch(created_at) FROM reaction_events
 UNION ALL SELECT 'task:'||d.id,'task',d.event_id,s.name,d.outcome,d.received_at FROM task_deliveries d
 JOIN task_sources s ON s.id=d.source_id WHERE ?1
 UNION ALL SELECT 'daily:'||day||'/'||revision,'daily',day||'/'||revision,day,origin,received_at FROM daily_review_versions WHERE ?1
), filtered AS (
 SELECT * FROM records WHERE occurred_at BETWEEN ?2 AND ?3 AND (?4='' OR kind=?4)
 AND (?5='' OR instr(lower(title),lower(?5))>0 OR instr(lower(reference),lower(?5))>0
     OR instr(lower(key),lower(?5))>0)
) ",$suffix) };
}

#[utoipa::path(get,path="/api/admin/reports/activity",tag="admin",security(("bearer"=[])),
 params(ActivityQuery),responses((status=200,body=ActivityPage),(status=400),(status=401),(status=403)))]
pub async fn activity(
    State(state): State<AppState>,
    auth: AdminAuth,
    Query(params): Query<ActivityQuery>,
) -> Result<Response, AppError> {
    const PAGE_SIZE: u32 = 20;
    let owner = auth.0.role == "OWNER";
    let days = params.days.unwrap_or(0);
    let kind = params.kind.as_deref().unwrap_or("");
    let q = params.q.as_deref().unwrap_or("").trim();
    if !matches!(days, 0 | 7 | 30 | 90)
        || q.chars().count() > 100
        || q.chars().any(char::is_control)
        || !matches!(kind, "" | "document" | "thought" | "comment" | "reaction" | "task" | "daily")
    {
        return Ok(invalid());
    }
    if !owner && matches!(kind, "task" | "daily") {
        return Err(AppError::forbidden("ownerOnly", "Owner required"));
    }
    let now = Utc::now();
    let midnight = (now + Duration::hours(8)).date_naive();
    let (from, through) = if let Some(value) = params.day {
        let Ok(date) = chrono::NaiveDate::parse_from_str(&value, "%Y-%m-%d") else { return Ok(invalid()) };
        if date.to_string() != value || date > midnight || days != 0 {
            return Ok(invalid());
        }
        let start = (date.and_time(chrono::NaiveTime::MIN).and_utc() - Duration::hours(8)).timestamp();
        (start, (start + 86399).min(now.timestamp()))
    } else if days == 0 {
        (i64::MIN, now.timestamp())
    } else {
        (
            (midnight.and_time(chrono::NaiveTime::MIN).and_utc()
                - Duration::hours(8)
                - Duration::days(i64::from(days) - 1))
            .timestamp(),
            now.timestamp(),
        )
    };
    let mut tx = state.pool.begin().await?;
    let total = sqlx::query_scalar::<_, u32>(activity_sql!("SELECT count(*) FROM filtered"))
        .bind(owner)
        .bind(from)
        .bind(through)
        .bind(kind)
        .bind(q)
        .fetch_one(&mut *tx)
        .await?;
    let page = params.page.unwrap_or(1).clamp(1, total.div_ceil(PAGE_SIZE).max(1));
    let rows = sqlx::query_as::<_, ActivityEntry>(activity_sql!(
        "SELECT * FROM filtered ORDER BY occurred_at DESC, key DESC LIMIT ?6 OFFSET ?7"
    ))
    .bind(owner)
    .bind(from)
    .bind(through)
    .bind(kind)
    .bind(q)
    .bind(PAGE_SIZE)
    .bind((page - 1) * PAGE_SIZE)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(ActivityPage { rows, total, page, page_size: PAGE_SIZE }).into_response())
}
