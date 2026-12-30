use super::{Version, conflict, invalid};
use crate::{
    auth::require_owner,
    error::{AppError, Problem},
    state::AppState,
};
use axum::{
    Json,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use serde::Serialize;
use serde_json::{Value, json};
use sqlx::{FromRow, SqliteConnection};
use std::collections::HashSet;

#[derive(Serialize, FromRow)]
struct Dependency {
    key: String,
    title: String,
    revision: u32,
    trashed: bool,
}

fn confirmation(required: &[Dependency], provided: Option<&Value>, owner: bool) -> Option<Response> {
    if !required.is_empty() && !owner {
        return Some(StatusCode::FORBIDDEN.into_response());
    }
    if required.iter().any(|d| d.trashed) {
        return Some(
            Problem::new("resource_trashed", "Restore the referenced resource before publishing")
                .respond(StatusCode::CONFLICT),
        );
    }
    let offered = provided.filter(|p| !p.is_null()).cloned().unwrap_or_else(|| json!([]));
    let Ok(received) = serde_json::from_value::<Vec<Version>>(offered) else { return Some(invalid()) };
    if received.len() == required.len()
        && required.iter().all(|d| received.iter().any(|v| v.key == d.key && v.revision == d.revision))
    {
        return None;
    }
    if !received.is_empty() {
        return Some(conflict());
    }
    Some(
        (StatusCode::CONFLICT, Json(json!({"code":"resource_confirmation_required","resources":required})))
            .into_response(),
    )
}

// Stop traversal at published nodes. A private revision of a public dependency
// is never included in another item's confirmation. UNION also terminates cycles.
async fn dependencies(conn: &mut SqliteConnection, parents: &[String]) -> Result<Vec<Dependency>, AppError> {
    Ok(sqlx::query_as(
        "WITH RECURSIVE needed(key) AS (
        SELECT value FROM json_each(?1)
        UNION SELECT d.target FROM needed n JOIN resource_dependencies d ON d.source=n.key
          LEFT JOIN resource_sources s ON s.key=d.target WHERE s.status IS NOT 'published'
    ) SELECT n.key,coalesce(r.title,n.key) title,coalesce(r.revision,0) revision,
        r.status IS NULL OR r.status='trashed' AS trashed
        FROM needed n LEFT JOIN resource_catalog r ON r.key=n.key
        WHERE n.key NOT IN (SELECT value FROM json_each(?1)) ORDER BY n.key",
    )
    .bind(sqlx::types::Json(parents))
    .fetch_all(conn)
    .await?)
}

async fn approve(
    conn: &mut SqliteConnection,
    required: &[Dependency],
    provided: Option<&Value>,
    owner: bool,
) -> Result<Option<Response>, AppError> {
    if let Some(error) = confirmation(required, provided, owner) {
        return Ok(Some(error));
    }
    let mut library = Vec::new();
    for dep in required {
        if let Some(id) = dep.key.strip_prefix("image:") {
            sqlx::query("UPDATE resource_assets SET published=1,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?")
                .bind(id).execute(&mut *conn).await?;
        } else if let Some(id) = dep.key.strip_prefix("thought:") {
            sqlx::query(
                "UPDATE thoughts SET status='published',edited=1,updated_at=CURRENT_TIMESTAMP WHERE id=?",
            )
            .bind(id)
            .execute(&mut *conn)
            .await?;
        } else if let Some(id) = dep.key.strip_prefix("resource:") {
            library.push(id);
        } else if let Some(id) = dep.key.strip_prefix("document:") {
            sqlx::query("UPDATE posts SET status='published',publish_at=NULL,newsletter_pending=0,updated_at=CURRENT_TIMESTAMP WHERE id=?")
                .bind(id).execute(&mut *conn).await?;
        }
    }
    if !library.is_empty() {
        let mut data = super::write::library(conn).await?;
        for entry in &mut data.items {
            if library.contains(&entry.id.as_str()) {
                entry.published = true;
            }
        }
        super::write::store_library(conn, &mut data, &library).await?;
    }
    Ok(None)
}

pub(in crate::handlers) async fn check_dependencies(
    conn: &mut SqliteConnection,
    parents: &[String],
    provided: Option<&Value>,
    owner: bool,
    scheduled: bool,
) -> Result<Option<Response>, AppError> {
    let required = dependencies(conn, parents).await?;
    if scheduled && !required.is_empty() {
        return Ok(Some(
            Problem::new("resource_schedule_private", "Publish the linked resources before scheduling")
                .respond(StatusCode::CONFLICT),
        ));
    }
    approve(conn, &required, provided, owner).await
}

pub(in crate::handlers) async fn check_products(
    conn: &mut SqliteConnection,
    ids: &HashSet<u32>,
    provided: &Value,
) -> Result<Option<Response>, AppError> {
    let mut required: Vec<Dependency> = sqlx::query_as(
        "SELECT 'document:'||id key,title,content_revision revision,status='trashed' trashed FROM posts
        WHERE id IN (SELECT value FROM json_each(?)) AND status!='published' ORDER BY id",
    )
    .bind(sqlx::types::Json(ids))
    .fetch_all(&mut *conn)
    .await?;
    let parents: Vec<_> = required.iter().map(|d| d.key.clone()).collect();
    required.extend(dependencies(conn, &parents).await?);
    approve(conn, &required, Some(provided), true).await
}

/// The reverse proxy still serves bytes and handles Range requests. This endpoint
/// only authorizes canonical paths; auth failures and missing files look alike.
pub async fn authorize_upload(
    State(state): State<AppState>,
    Path(path): Path<String>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    let mut parts = path.split('/');
    let valid = matches!((parts.next(),parts.next(),parts.next(),parts.next()),(Some(y),Some(m),Some(file),None)
        if y.len()==4 && m.len()==2 && y.bytes().chain(m.bytes()).all(|c|c.is_ascii_digit())
        && !file.starts_with('.') && !file.is_empty() && file.bytes().all(|c|c.is_ascii_alphanumeric()||b"-_.".contains(&c)));
    if !valid {
        return Ok(StatusCode::NOT_FOUND.into_response());
    }
    let url = format!("/uploads/{path}");
    let visible:bool=sqlx::query_scalar("SELECT coalesce((SELECT published FROM resource_assets WHERE url=?1),
        EXISTS(SELECT 1 FROM posts p WHERE status='published' AND (
          instr(content,?1)>0
          OR (source_language IS NOT 'en' AND trim(title_en)<>'' AND instr(content_en,?1)>0)
          OR (source_language IS NOT 'ja' AND trim(title_ja)<>'' AND instr(content_ja,?1)>0)
          OR (source_language IS NOT 'ko' AND trim(title_ko)<>'' AND instr(content_ko,?1)>0)
          OR (source_language IS NOT 'zh-CN' AND trim(title_zh_cn)<>'' AND instr(content_zh_cn,?1)>0)
          OR (source_language IS NOT 'zh-TW' AND trim(title_zh_tw)<>'' AND instr(content_zh_tw,?1)>0)))
        OR EXISTS(SELECT 1 FROM page_content WHERE key IN ('about','log','setup','works') AND instr(value,?1)>0)
        OR EXISTS(SELECT 1 FROM site_settings WHERE key='branding' AND instr(value,?1)>0)
        OR EXISTS(SELECT 1 FROM thought_images i JOIN thoughts t ON t.id=i.thought_id WHERE i.url=?1 AND t.status='published'))")
        .bind(url).fetch_one(&state.pool).await?;
    Ok(if visible || require_owner(&headers, &state).await.is_ok() {
        StatusCode::NO_CONTENT
    } else {
        StatusCode::NOT_FOUND
    }
    .into_response())
}

/// Only local resource links are instructions to link content. Code examples,
/// arbitrary URLs, and pasted legacy text must not become publication grants.
pub(in crate::handlers) fn extract_links(body: &str) -> HashSet<String> {
    static LINKS: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        regex::Regex::new(r#"(?:\]\(\s*<?|href\s*=\s*['"])/api/resources/(document|thought|resource)/([a-zA-Z0-9_-]{1,64})(?:\)|>|['"]|\s)"#).expect("valid resource path")
    });
    let mut links = HashSet::new();
    let mut fence = None;
    for line in body.lines() {
        let trimmed = line.trim_start();
        if let Some(mark) = fence {
            if trimmed.starts_with(mark) {
                fence = None;
            }
        } else if trimmed.starts_with("~~~") || trimmed.starts_with("```") {
            fence = Some(&trimmed[..3]);
        } else if !line.starts_with("    ") {
            for part in line.split('`').step_by(2) {
                for found in LINKS.captures_iter(part) {
                    links.insert(format!("{}:{}", &found[1], &found[2]));
                }
            }
        }
    }
    links
}
