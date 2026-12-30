//! Sections maintained from the personal site's Pages screen.
use std::{
    collections::HashSet,
    hash::{DefaultHasher, Hash, Hasher},
};

use super::{
    page_content::{AboutChapter, AboutContent, LogContent},
    site_config,
};
use crate::{
    auth::OwnerAuth,
    error::{AppError, JsonBody, Problem},
    state::AppState,
};
use axum::{
    Json,
    extract::State,
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use sqlx::{SqliteConnection, SqlitePool};

pub(super) async fn read<T: Default + DeserializeOwned>(pool: &SqlitePool, key: &str) -> Result<T, AppError> {
    let raw = sqlx::query_scalar::<_, String>("SELECT value FROM page_content WHERE key=?")
        .bind(key)
        .fetch_optional(pool)
        .await?;
    raw.as_deref()
        .map(serde_json::from_str)
        .transpose()
        .map(Option::unwrap_or_default)
        .map_err(|e| anyhow::Error::from(e).into())
}

pub(super) async fn save_revision<'c>(
    executor: impl sqlx::Executor<'c, Database = sqlx::Sqlite>,
    key: &str,
    expected: u32,
    data: &impl Serialize,
) -> Result<bool, AppError> {
    let raw = serde_json::to_string(data).map_err(anyhow::Error::from)?;
    let result = if expected == 0 {
        sqlx::query("INSERT INTO page_content(key,value) VALUES(?,?) ON CONFLICT(key) DO NOTHING")
            .bind(key)
            .bind(raw)
            .execute(executor)
            .await?
    } else {
        sqlx::query("UPDATE page_content SET value=?,updated_at=datetime('now') WHERE key=? AND json_extract(value,'$.revision')=?")
            .bind(raw).bind(key).bind(expected).execute(executor).await?
    };
    Ok(result.rows_affected() == 1)
}

pub(super) fn private<T: Serialize>(data: T) -> Response {
    ([(header::CACHE_CONTROL, "no-store")], Json(data)).into_response()
}
fn conflict() -> Response {
    Problem::new("profile_conflict", "Page changed. Reload the current version before saving.")
        .respond(StatusCode::CONFLICT)
}
fn invalid() -> Response {
    Problem::new("profile_invalid", "Check the titles, links and selected items.")
        .respond(StatusCode::BAD_REQUEST)
}

pub(super) async fn enabled(pool: &SqlitePool, key: &str) -> Result<bool, AppError> {
    Ok(!site_config::load_or_seed(pool).await?.disabled_pages.iter().any(|k| k == key))
}
pub(super) fn web_link(s: &str) -> bool {
    s.len() <= 2048
        && (s.starts_with("https://") || s.starts_with("http://"))
        && !s.chars().any(char::is_control)
        && reqwest::Url::parse(s)
            .is_ok_and(|u| u.host_str().is_some() && u.username().is_empty() && u.password().is_none())
}

#[derive(Debug, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct Profile {
    pub revision: String,
    #[serde(flatten)]
    pub about: AboutContent,
}

// Old installations can still have three independently written lists. Include their exact source
// documents in the revision, so a stale profile edit cannot discard a concurrent legacy write.
async fn profile(conn: &mut SqliteConnection, include_log: bool) -> Result<(Profile, LogContent), AppError> {
    let rows: Vec<(String, String)> =
        sqlx::query_as("SELECT key,value FROM page_content WHERE key IN ('about','log') ORDER BY key")
            .fetch_all(&mut *conn)
            .await?;
    let mut digest = DefaultHasher::new();
    rows.hash(&mut digest);
    include_log.hash(&mut digest);
    let mut about = AboutContent::default();
    let mut log = LogContent::default();
    for (key, raw) in rows {
        if key == "about" {
            about = serde_json::from_str(&raw).map_err(anyhow::Error::from)?;
        } else {
            log = serde_json::from_str(&raw).map_err(anyhow::Error::from)?;
        }
    }
    for job in std::mem::take(&mut about.jobs) {
        about.chapters.push(AboutChapter {
            year: job.period,
            title: job.title,
            line: job.role,
            ..Default::default()
        });
    }
    if include_log {
        for event in &log.milestones {
            about.chapters.push(AboutChapter {
                year: event.date.clone(),
                title: event.text.clone(),
                ..Default::default()
            });
        }
    }
    Ok((Profile { revision: format!("{:016x}", digest.finish()), about }, log))
}

#[utoipa::path(get,path="/api/pages/profile",tag="pages", responses((status=200,body=Profile)))]
pub async fn get_profile(State(state): State<AppState>) -> Result<Json<Profile>, AppError> {
    let include_log = enabled(&state.pool, "log").await?;
    let mut conn = state.pool.acquire().await?;
    Ok(Json(profile(&mut conn, include_log).await?.0))
}

#[utoipa::path(put,path="/api/admin/pages/profile",tag="pages",request_body=Profile,security(("bearer"=[])),responses((status=200,body=Profile),(status=409,description="Revision conflict")))]
pub async fn put_profile(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(body): JsonBody<Profile>,
) -> Result<Response, AppError> {
    if !body.about.jobs.is_empty() {
        return Ok(invalid());
    }
    if let Err(problem) = body.about.validate_with_limits(400, 40) {
        return Ok(problem.respond(StatusCode::BAD_REQUEST));
    }
    let include_log = enabled(&state.pool, "log").await?;
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let (old, mut log) = profile(&mut tx, include_log).await?;
    if old.revision != body.revision {
        return Ok(conflict());
    }
    let about = serde_json::to_string(&body.about).map_err(anyhow::Error::from)?;
    sqlx::query("INSERT INTO page_content(key,value) VALUES('about',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=datetime('now')")
        .bind(about).execute(&mut *tx).await?;
    if include_log && !log.milestones.is_empty() {
        log.milestones.clear();
        sqlx::query("UPDATE page_content SET value=?,updated_at=datetime('now') WHERE key='log'")
            .bind(serde_json::to_string(&log).map_err(anyhow::Error::from)?)
            .execute(&mut *tx)
            .await?;
    }
    let saved = profile(&mut tx, include_log).await?.0;
    tx.commit().await?;
    tokio::spawn(crate::revalidate::fire());
    Ok(private(saved))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum ResourceKind {
    Article,
    Book,
    Link,
    Resource,
}

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct LibraryItem {
    pub id: String,
    pub kind: ResourceKind,
    pub title: String,
    pub author: String,
    pub note: String,
    pub url: String,
    pub published: bool,
}
#[derive(Default, Serialize, Deserialize, specta::Type, utoipa::ToSchema)]
pub struct Library {
    pub revision: u32,
    pub items: Vec<LibraryItem>,
}

#[utoipa::path(get,path="/api/admin/pages/library",tag="pages",security(("bearer"=[])),responses((status=200,body=Library)))]
pub async fn edit_library(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    Ok(private(read::<Library>(&state.pool, "reading_library").await?))
}
#[utoipa::path(get,path="/api/pages/library",tag="pages",responses((status=200,body=Vec<LibraryItem>)))]
pub async fn library(State(state): State<AppState>) -> Result<Response, AppError> {
    if !enabled(&state.pool, "setup").await? {
        return Ok(StatusCode::NOT_FOUND.into_response());
    }
    let data: Library = read(&state.pool, "reading_library").await?;
    Ok(Json(data.items.into_iter().filter(|i| i.published).collect::<Vec<_>>()).into_response())
}
#[utoipa::path(put,path="/api/admin/pages/library",tag="pages",security(("bearer"=[])),request_body=Library,responses((status=200,body=Library),(status=409,description="Revision conflict")))]
pub async fn put_library(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(mut data): JsonBody<Library>,
) -> Result<Response, AppError> {
    let mut ids = HashSet::new();
    if data.items.len() > 500
        || !data.items.iter().all(|i| {
            !i.id.is_empty()
                && i.id.len() <= 64
                && ids.insert(&i.id)
                && !i.title.trim().is_empty()
                && i.title.chars().count() <= 180
                && i.author.chars().count() <= 180
                && i.note.chars().count() <= 1500
                && (web_link(&i.url) || (i.url.is_empty() && matches!(i.kind, ResourceKind::Book)))
        })
    {
        return Ok(invalid());
    }
    let rev = data.revision;
    let Some(next) = rev.checked_add(1) else { return Ok(conflict()) };
    data.revision = next;
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let protected: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM resource_edits WHERE key GLOB 'resource:*'
        UNION ALL SELECT 1 FROM resource_meta WHERE key GLOB 'resource:*' AND trashed_at IS NOT NULL)",
    )
    .fetch_one(&mut *tx)
    .await?;
    if protected {
        return Ok(conflict());
    }
    let old = super::resources::write::library(&mut tx).await?;
    if !save_revision(&mut *tx, "reading_library", rev, &data).await? {
        return Ok(conflict());
    }
    let changed: Vec<_> =
        data.items.iter().filter(|item| !old.items.contains(item)).map(|item| item.id.as_str()).collect();
    super::resources::write::stamp_bookmarks(&mut tx, &changed, next).await?;
    sqlx::query("DELETE FROM resource_meta WHERE key GLOB 'resource:*' AND NOT EXISTS(SELECT 1 FROM resource_sources r WHERE r.key=resource_meta.key)").execute(&mut *tx).await?;
    tx.commit().await?;
    tokio::spawn(crate::revalidate::fire());
    Ok(private(data))
}

#[derive(Clone, Copy, Hash, Eq, PartialEq, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum SelectionKind {
    Document,
    Thought,
}
#[derive(Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct Selection {
    pub kind: SelectionKind,
    pub id: u32,
}
#[derive(Default, Deserialize, Serialize, specta::Type, utoipa::ToSchema)]
pub struct Perspectives {
    pub revision: u32,
    pub items: Vec<Selection>,
}

#[utoipa::path(get,path="/api/admin/pages/perspectives",tag="pages",security(("bearer"=[])),responses((status=200,body=Perspectives)))]
pub async fn get_perspectives(
    State(state): State<AppState>,
    _owner: OwnerAuth,
) -> Result<Response, AppError> {
    Ok(private(read::<Perspectives>(&state.pool, "perspectives").await?))
}
#[utoipa::path(put,path="/api/admin/pages/perspectives",tag="pages",request_body=Perspectives,security(("bearer"=[])),responses((status=200,body=Perspectives),(status=409,description="Revision conflict")))]
pub async fn put_perspectives(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    JsonBody(mut data): JsonBody<Perspectives>,
) -> Result<Response, AppError> {
    let mut seen = HashSet::new();
    if data.items.len() > 100 || !data.items.iter().all(|i| i.id > 0 && seen.insert((i.kind, i.id))) {
        return Ok(invalid());
    }
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    let old: Option<String> = sqlx::query_scalar("SELECT value FROM page_content WHERE key='perspectives'")
        .fetch_optional(&mut *tx)
        .await?;
    let prior: Perspectives = old
        .as_deref()
        .map(serde_json::from_str)
        .transpose()
        .map_err(anyhow::Error::from)?
        .unwrap_or_default();
    if prior.revision != data.revision {
        return Ok(conflict());
    }
    let retained: HashSet<_> = prior.items.into_iter().map(|item| (item.kind, item.id)).collect();
    for item in &data.items {
        if retained.contains(&(item.kind, item.id)) {
            continue;
        }
        let sql = match item.kind {
            SelectionKind::Document => "SELECT EXISTS(SELECT 1 FROM posts WHERE id=? AND status='published')",
            SelectionKind::Thought => {
                "SELECT EXISTS(SELECT 1 FROM thoughts WHERE id=? AND status='published')"
            }
        };
        if !sqlx::query_scalar::<_, bool>(sql).bind(item.id).fetch_one(&mut *tx).await? {
            return Ok(invalid());
        }
    }
    let rev = data.revision;
    let Some(next) = rev.checked_add(1) else { return Ok(conflict()) };
    data.revision = next;
    if !save_revision(&mut *tx, "perspectives", rev, &data).await? {
        return Ok(conflict());
    }
    tx.commit().await?;
    Ok(private(data))
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct PerspectiveCandidate {
    pub kind: SelectionKind,
    pub id: u32,
    pub title: String,
}

#[utoipa::path(get,path="/api/admin/pages/perspectives/candidates",tag="pages",security(("bearer"=[])),responses((status=200,body=Vec<PerspectiveCandidate>)))]
pub async fn candidates(State(state): State<AppState>, _owner: OwnerAuth) -> Result<Response, AppError> {
    let rows:Vec<(bool,u32,String)>=sqlx::query_as(
        "SELECT doc,id,title FROM (SELECT 1 AS doc,id,title,created_at FROM posts WHERE status='published'
         UNION ALL SELECT 0,id,coalesce(nullif(substr(trim(content),1,100),''),
           CASE WHEN json_valid(ref_json) THEN json_extract(ref_json,'$.title') END,
           nullif(ref_url,''),'#' || id),created_at FROM thoughts WHERE status='published') ORDER BY created_at DESC,id DESC"
    ).fetch_all(&state.pool).await?;
    Ok(private(
        rows.into_iter()
            .map(|(doc, id, title)| PerspectiveCandidate {
                kind: if doc { SelectionKind::Document } else { SelectionKind::Thought },
                id,
                title,
            })
            .collect::<Vec<_>>(),
    ))
}
