use super::{THOUGHT_SCOPE, THOUGHT_SELECT, ThoughtOut, ThoughtRow};
use crate::{
    error::{AppError, Problem},
    state::AppState,
};
use axum::{
    Json,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub struct FeedQuery {
    limit: Option<u32>,
    cursor: Option<String>,
    category: Option<String>,
    tag: Option<String>,
    month: Option<String>,
    include_months: Option<bool>,
}

#[derive(Serialize, sqlx::FromRow, specta::Type, utoipa::ToSchema)]
pub struct ThoughtMonth {
    /// The site's publication calendar (UTC+08:00).
    month: String,
    #[specta(type = specta_typescript::Number)]
    count: i64,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct ThoughtFeed {
    thoughts: Vec<ThoughtOut>,
    next_cursor: Option<String>,
    /// Visible months for the active taxonomy, only on request and on the first page.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    months: Option<Vec<ThoughtMonth>>,
}

#[utoipa::path(get, path = "/api/thoughts/feed", tag = "thoughts",
    params(("cursor" = Option<String>, Query), ("limit" = Option<u32>, Query),
           ("category" = Option<String>, Query), ("tag" = Option<String>, Query),
           ("month" = Option<String>, Query), ("include_months" = Option<bool>, Query)),
    responses((status = 200, body = ThoughtFeed), (status = 400, description = "Invalid month or cursor")))]
pub async fn feed(State(state): State<AppState>, Query(q): Query<FeedQuery>) -> Result<Response, AppError> {
    const MONTH: &str = "coalesce(strftime('%Y-%m', t.created_at, '+8 hours'), '')";
    let limit = q.limit.unwrap_or(12).clamp(1, 24);
    if q.month.as_ref().is_some_and(|month| {
        month.len() != 7 || chrono::NaiveDate::parse_from_str(&format!("{month}-01"), "%Y-%m-%d").is_err()
    }) {
        return Ok(Problem::new("thought_month_invalid", "Expected YYYY-MM").respond(StatusCode::BAD_REQUEST));
    }
    let boundary = q.cursor.as_deref().and_then(|s| s.rsplit_once('|')).and_then(|(date, id)| {
        let id = id.parse::<i64>().ok()?;
        (date.len() <= 64 && !date.is_empty() && !date.chars().any(char::is_control) && id > 0)
            .then_some((date, id))
    });
    if q.cursor.is_some() && boundary.is_none() {
        return Ok(
            Problem::new("thought_cursor_invalid", "Invalid update cursor").respond(StatusCode::BAD_REQUEST)
        );
    }
    let mut tx = state.pool.begin().await?;
    let months = if q.include_months == Some(true) && boundary.is_none() {
        let sql = format!(
            "SELECT {MONTH} AS month, COUNT(*) AS count {THOUGHT_SCOPE} GROUP BY month ORDER BY month DESC"
        );
        Some(
            sqlx::query_as::<_, ThoughtMonth>(sqlx::AssertSqlSafe(sql.as_str()))
                .bind(false)
                .bind(None::<&str>)
                .bind(&q.category)
                .bind(&q.tag)
                .fetch_all(&mut *tx)
                .await?,
        )
    } else {
        None
    };

    // A strict cursor keeps a new publication from shifting older entries into or out of the next page.
    let mut sql = format!("SELECT {THOUGHT_SELECT} {THOUGHT_SCOPE} AND (?5 IS NULL OR {MONTH}=?5)");
    if boundary.is_some() {
        sql.push_str(" AND (t.created_at,t.id)<(?7,?8)");
    }
    sql.push_str(" ORDER BY t.created_at DESC,t.id DESC LIMIT ?6");
    let mut query = sqlx::query_as::<_, ThoughtRow>(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(false)
        .bind(None::<&str>)
        .bind(q.category)
        .bind(q.tag)
        .bind(q.month)
        .bind(limit + 1);
    if let Some((date, id)) = boundary {
        query = query.bind(date).bind(id);
    }
    let mut rows = query.fetch_all(&mut *tx).await?;
    tx.commit().await?;
    let more = rows.len() > limit as usize;
    rows.truncate(limit as usize);
    let next_cursor = rows.last().filter(|_| more).map(|r| format!("{}|{}", r.created_at, r.id));
    Ok(Json(ThoughtFeed { thoughts: rows.into_iter().map(Into::into).collect(), next_cursor, months })
        .into_response())
}
