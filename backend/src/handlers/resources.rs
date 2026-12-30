//! Owner catalogue. The existing content tables are the source for published reads.
mod drafts;
pub mod inventory;
mod publish;
mod receipt;
pub mod recordings;
pub mod studio;
pub(super) mod taxonomy;
pub mod uploads;
pub(super) use receipt::Creation;
pub mod write;
pub(super) use drafts::{begin_edit, finish_edit, pending, thought_view};
pub use publish::authorize_upload;
pub(super) use publish::extract_links;
pub(super) use publish::{check_dependencies, check_products};
pub use write::{Batch, Save, batch, save};

use super::{
    profile_pages::{LibraryItem, private},
    thoughts::ThoughtOut,
};
use crate::{
    auth::OwnerAuth,
    error::{AppError, Problem},
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqliteConnection, types::Json};

#[derive(Deserialize, utoipa::IntoParams)]
pub struct Filters {
    q: Option<String>,
    kind: Option<String>,
    media: Option<String>,
    status: Option<String>,
    category: Option<u32>,
    tag: Option<String>,
    /// JSON array of exact tag names. The legacy tag filter remains independent.
    tags: Option<String>,
    /// "all" by default, or "any".
    tag_mode: Option<String>,
    untagged: Option<bool>,
    page: Option<u32>,
    page_size: Option<u32>,
    scope: Option<String>,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema, FromRow)]
pub struct ResourceItem {
    key: String,
    kind: String,
    id: String,
    title: String,
    summary: String,
    url: String,
    status: String,
    revision: u32,
    updated_at: String,
    modified: bool,
    category: Option<String>,
    #[sqlx(json)]
    tags: Vec<String>,
    usages: u32,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct ResourcePage {
    items: Vec<ResourceItem>,
    total: u32,
    page: u32,
    page_size: u32,
}
#[derive(Serialize, specta::Type, utoipa::ToSchema, FromRow)]
pub struct Usage {
    source: String,
    label: String,
}

#[derive(Serialize, specta::Type, utoipa::ToSchema)]
pub struct ResourceDetail {
    item: ResourceItem,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    upload: Option<uploads::UploadReceipt>,
    used_by: Vec<Usage>,
    thought: Option<ThoughtOut>,
    entry: Option<LibraryItem>,
    #[serde(skip_serializing_if = "Option::is_none")]
    recording: Option<recordings::Recording>,
}

#[derive(Debug, Deserialize, Serialize, specta::Type, utoipa::ToSchema, PartialEq, Eq)]
pub struct Version {
    pub key: String,
    pub revision: u32,
}

fn invalid() -> Response {
    Problem::new("resource_invalid", "Invalid resource or operation").respond(StatusCode::BAD_REQUEST)
}
fn conflict() -> Response {
    Problem::new("resource_changed", "Resource changed. Refresh before saving.").respond(StatusCode::CONFLICT)
}

const COLUMNS: &str = "SELECT r.key,r.kind,r.id,r.title,r.summary,r.url,r.status,r.revision,r.updated_at,r.modified,r.category,r.tags,
 (SELECT count(DISTINCT u.source) FROM resource_usage u WHERE u.target=r.key) usages";
// Bookmarks in one delivery often share a timestamp. Their list revision is
// ordered by write, unlike the randomly generated key.
const RECENT: &str =
    "ORDER BY r.updated_at DESC,r.kind,CASE WHEN r.kind='resource' THEN r.revision END DESC,r.key";
// Picker labels and search match the version a reader will see. A working title
// must never be copied into a published link label or the selected image alt.
const PICKER: &str = "WITH picker AS (
 SELECT c.key,c.kind,c.id,c.status,c.revision,c.modified,c.updated_at,
        CASE WHEN c.modified THEN s.title ELSE c.title END title,
        CASE WHEN c.modified THEN s.summary ELSE c.summary END summary,
        CASE WHEN c.modified THEN s.url ELSE c.url END url,
        CASE WHEN c.modified THEN coalesce(s.searchable,'') ELSE c.searchable END searchable,
        CASE WHEN c.modified AND s.tags IS NOT NULL THEN s.category ELSE c.category END category,
        CASE WHEN c.modified THEN coalesce(s.tags,c.tags) ELSE c.tags END tags
 FROM resource_catalog c JOIN resource_sources s ON c.key=s.key
) ";
// A type is the record's storage shape. Media views can overlap and do not assign tags.
pub(super) fn media_filter(media: Option<&str>, personal: bool, alias: &str, field: &str) -> Option<String> {
    let media = media?;
    let (edited, card, verb, images, book) = if personal {
        (
            "LEFT JOIN resource_edits e ON e.key='thought:'||t.id",
            "CASE WHEN e.key IS NULL THEN t.ref_json ELSE e.body->>'$.ref_json' END",
            "CASE WHEN e.key IS NULL THEN t.verb ELSE e.body->>'$.verb' END",
            "CASE WHEN e.key IS NULL THEN EXISTS(SELECT 1 FROM thought_images i WHERE i.thought_id=t.id) ELSE json_array_length(e.body,'$.images')>0 END",
            "coalesce((SELECT body->>'$.kind' FROM resource_edits WHERE key='resource:'||(j.value->>'$.id')), j.value->>'$.kind')",
        )
    } else {
        (
            "",
            "t.ref_json",
            "t.verb",
            "EXISTS(SELECT 1 FROM thought_images i WHERE i.thought_id=t.id)",
            "j.value->>'$.kind'",
        )
    };
    let kind = format!("CASE WHEN json_valid({card}) THEN json_extract({card},'$.kind') END");
    let condition = match media {
        "music" => format!("({kind} IN ('track','playlist') OR {verb}='listened')"),
        "game" => format!("{verb}='played'"),
        "photo" => images.to_owned(),
        "book" => format!("{kind}='book'"),
        _ => return None,
    };
    // A deliberate topic tag includes a record even when its native type is different.
    let labels = match media {
        "music" => "'music','音乐','音樂','音楽','음악'",
        "game" => "'game','games','游戏','遊戲','ゲーム','게임'",
        "photo" => "'photo','photos','照片','相片','写真','사진'",
        "book" => "'book','books','书籍','書籍','本','도서'",
        _ => return None,
    };
    let extra = match media {
        "photo" => format!(" OR {alias}.kind='image'"),
        "book" => format!(
            " OR ({alias}.kind='resource' AND {alias}.id IN
          (SELECT j.value->>'$.id' FROM page_content b,json_each(b.value,'$.items') j
           WHERE b.key='reading_library' AND {book}='book'))"
        ),
        _ => String::new(),
    };
    Some(format!(
        " AND (({alias}.kind='thought' AND {alias}.id IN
      (SELECT CAST(t.id AS TEXT) FROM thoughts t {edited} WHERE {condition})){extra}
      OR EXISTS(SELECT 1 FROM json_each({field}) tag WHERE lower(tag.value) IN ({labels})))"
    ))
}

pub(super) fn tag_filter(tags: Option<&str>, mode: Option<&str>) -> Option<(Json<Vec<String>>, bool)> {
    let mut names: Vec<String> = serde_json::from_str(tags.unwrap_or("[]")).ok()?;
    if names.len() > 100 || names.iter().any(|s| s.trim().is_empty() || s.chars().count() > 200) {
        return None;
    }
    names.sort_unstable();
    names.dedup();
    Some((
        Json(names),
        match mode.unwrap_or("all") {
            "all" => false,
            "any" => true,
            _ => return None,
        },
    ))
}

// Each selected name must occur once, or at least one when matching any.
// All arguments are internal SQL expressions. User data is always bound.
pub(super) fn tag_predicate(field: &str, names: &str, any: &str) -> String {
    format!(
        " AND (json_array_length({names})=0 OR
        (SELECT count(*) FROM json_each({names}) wanted
         WHERE wanted.value IN (SELECT value FROM json_each({field})))
        >= CASE WHEN {any} THEN 1 ELSE json_array_length({names}) END)"
    )
}

const UNTAGGED: &str = " AND json_array_length(r.tags)=0";

// A primary category exists only if its name resolves in the maintained tree.
// Older clients also stored empty strings. Keep any legacy name on the row.
const FILTER:&str=" WHERE (?1='' OR r.kind=?1)
 AND (CASE ?2 WHEN '' THEN r.status!='trashed' WHEN 'modified' THEN r.modified AND r.status='published' ELSE r.status=?2 END)
 AND (?3 IS NULL OR (?3=0 AND NOT EXISTS(SELECT 1 FROM categories assigned WHERE assigned.name=r.category)) OR EXISTS(SELECT 1 FROM category_branch b JOIN categories c ON c.id=b.category_id WHERE c.name=r.category AND b.ancestor_id=?3))
 AND (?4='' OR EXISTS(SELECT 1 FROM json_each(r.tags) WHERE value=?4))
 AND (?5='' OR instr(lower(r.title||' '||r.summary||' '||r.searchable||' '||r.url||' '||r.tags),lower(?5))>0)
 AND (CASE ?6 WHEN 'product' THEN r.kind='document' AND r.status!='trashed'
 WHEN 'perspectives' THEN r.kind IN ('document','thought') AND r.status='published'
 WHEN 'links' THEN r.kind IN ('document','thought','resource') AND r.status!='trashed' WHEN 'images' THEN r.kind='image' AND r.status!='trashed' ELSE ?6='' END)";

#[utoipa::path(get,path="/api/admin/resources",tag="admin",params(Filters),security(("bearer"=[])),responses((status=200,body=ResourcePage)))]
pub async fn list(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Query(f): Query<Filters>,
) -> Result<Response, AppError> {
    let q = f.q.as_deref().unwrap_or_default().trim();
    if q.chars().count() > 200 {
        return Ok(invalid());
    }
    let kind = f.kind.as_deref().unwrap_or_default();
    let status = f.status.as_deref().unwrap_or_default();
    let Some((names, any)) = tag_filter(f.tags.as_deref(), f.tag_mode.as_deref()) else {
        return Ok(invalid());
    };
    let mut filter = tag_predicate("r.tags", "?7", "?8");
    if f.untagged == Some(true) {
        filter.push_str(UNTAGGED);
    }
    if f.media.is_some() {
        let Some(extra) = media_filter(
            f.media.as_deref(),
            f.scope.as_deref().unwrap_or_default().is_empty(),
            "r",
            "r.tags",
        ) else {
            return Ok(invalid());
        };
        filter.push_str(&extra);
    }
    let tag = f.tag.as_deref().unwrap_or_default();
    let scope = f.scope.as_deref().unwrap_or_default();
    let size = f.page_size.unwrap_or(20).clamp(1, 100);
    let mut tx = state.pool.begin().await?;
    let (prefix, table) = if scope.is_empty() { ("", "owner_resource_catalog") } else { (PICKER, "picker") };
    let count = format!("{prefix}SELECT count(*) FROM {table} r {FILTER}{filter}");
    let total: u32 = sqlx::query_scalar(sqlx::AssertSqlSafe(count.as_str()))
        .bind(kind)
        .bind(status)
        .bind(f.category)
        .bind(tag)
        .bind(q)
        .bind(scope)
        .bind(&names)
        .bind(any)
        .fetch_one(&mut *tx)
        .await?;
    let page = f.page.unwrap_or(1).clamp(1, total.div_ceil(size).max(1));
    let sql = format!("{prefix}{COLUMNS} FROM {table} r {FILTER}{filter} {RECENT} LIMIT ?9 OFFSET ?10");
    let mut items: Vec<ResourceItem> = sqlx::query_as(sqlx::AssertSqlSafe(sql.as_str()))
        .bind(kind)
        .bind(status)
        .bind(f.category)
        .bind(tag)
        .bind(q)
        .bind(scope)
        .bind(&names)
        .bind(any)
        .bind(size)
        .bind((page - 1) * size)
        .fetch_all(&mut *tx)
        .await?;
    if scope.is_empty() {
        studio::usage(&mut tx, &mut items).await?;
    }
    tx.commit().await?;
    let mut response = private(ResourcePage { items, total, page, page_size: size });
    response.headers_mut().insert("x-everme-maintenance", axum::http::HeaderValue::from_static("1"));
    Ok(response)
}

async fn item(conn: &mut SqliteConnection, key: &str) -> Result<Option<ResourceItem>, AppError> {
    let sql = format!("{COLUMNS} FROM owner_resource_catalog r WHERE r.key=?");
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(sql.as_str())).bind(key).fetch_optional(conn).await?)
}

#[utoipa::path(get,path="/api/admin/resources/{key}",tag="admin",params(("key"=String,Path)),security(("bearer"=[])),responses((status=200,body=ResourceDetail)))]
pub async fn detail(
    State(state): State<AppState>,
    _owner: OwnerAuth,
    Path(key): Path<String>,
) -> Result<Response, AppError> {
    let mut tx = state.pool.begin().await?;
    let Some(mut item) = item(&mut tx, &key).await? else { return Ok(StatusCode::NOT_FOUND.into_response()) };
    let mut used_by:Vec<Usage>=sqlx::query_as("SELECT source,coalesce(max(label),source) label FROM resource_usage WHERE target=? GROUP BY source ORDER BY source")
        .bind(&key).fetch_all(&mut *tx).await?;
    used_by.extend(studio::usage(&mut tx, std::slice::from_mut(&mut item)).await?);
    let mut thought = None;
    let mut entry = None;
    if item.kind == "thought" {
        thought = Some(thought_view(&mut tx, &item.id).await?);
    } else if item.kind == "resource" {
        let Json(value)=sqlx::query_scalar::<_,Json<LibraryItem>>("SELECT coalesce((SELECT body FROM resource_edits WHERE key=?),j.value) FROM page_content p,json_each(p.value,'$.items') j WHERE p.key='reading_library' AND j.value->>'$.id'=?")
            .bind(&key).bind(&item.id).fetch_one(&mut *tx).await?;
        entry = Some(value);
    }
    let recording =
        if item.kind == "recording" { Some(recordings::read(&mut tx, &item.id).await?) } else { None };
    let upload = uploads::for_item(&mut tx, &item).await?;
    tx.commit().await?;
    Ok(private(ResourceDetail { item, upload, used_by, thought, entry, recording }))
}

#[utoipa::path(get,path="/api/resources/{kind}/{id}",tag="pages",params(("kind"=String,Path),("id"=String,Path)),responses((status=307,description="Current published destination"),(status=404,description="Unavailable")))]
pub async fn resolve(
    State(state): State<AppState>,
    Path((kind, id)): Path<(String, String)>,
) -> Result<Response, AppError> {
    let unavailable = || StatusCode::NOT_FOUND.into_response();
    let section = match kind.as_str() {
        "document" => "notes",
        "thought" => "moments",
        "resource" => "setup",
        _ => return Ok(unavailable()),
    };
    if !super::profile_pages::enabled(&state.pool, section).await? {
        return Ok(unavailable());
    }
    let Some(url) = sqlx::query_scalar::<_, String>(
        "SELECT url FROM resource_sources WHERE key=? AND status='published'",
    )
    .bind(format!("{kind}:{id}"))
    .fetch_optional(&state.pool)
    .await?
    else {
        return Ok(unavailable());
    };
    let path = if kind == "resource" {
        if !id.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b)) {
            return Ok(unavailable());
        }
        format!("/library#resource-{id}")
    } else if let Some(slug) = url.strip_prefix("/blog/") {
        format!("/blog/{}", crate::util::encode_uri_component(slug))
    } else {
        url
    };
    Ok(axum::response::Redirect::temporary(&path).into_response())
}
